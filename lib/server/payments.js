import "server-only";
import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { initializeTransaction, verifyTransaction, gatewayLabel } from "@/lib/server/gateway";
import { siteConfig } from "@/lib/config/site";
import { getOffer, poolField } from "@/lib/utils/product";
import { amountPaidOf, balanceDueOf } from "@/lib/utils/orderPayment";

const ORDER_REFERENCE = /^FH-[A-Z0-9]{5}-[A-Z0-9]{5}$/;
// Every payment attempt gets its own reference. P = all items at once, D = deposit,
// B = balance after a deposit, S = waybill fee.
const PAYMENT_REFERENCE = /^(FH-[A-Z0-9]{5}-[A-Z0-9]{5})-([PDBS])[A-Z0-9]{6}$/;
const CODE_OF = { items: "P", deposit: "D", balance: "B", shipping: "S" };
const PURPOSE_OF = { P: "items", D: "deposit", B: "balance", S: "shipping" };
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export class PaymentError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function paymentErrorResponse(err) {
  if (err instanceof PaymentError) {
    return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
  }
  console.error("Payment error:", err);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

function randomPart(length) {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

const typeOf = (item) => (item.availabilityType === "preorder" ? "preorder" : "stock");

// Does what Paystack collected correspond to what the order costs?
// Paystack adds its fee on top when the dashboard is set so the customer pays the fee,
// so "amount" can be the price plus the fee. We accept either setup, but never less than the price.
function amountMatches(transaction, expectedKobo) {
  if (transaction.currency !== "NGN") return false;

  const paid = Number(transaction.amount);
  if (paid === expectedKobo) return true;

  const requested = Number(transaction.requested_amount);
  if (Number.isFinite(requested) && requested === expectedKobo && paid >= expectedKobo) return true;

  const fees = Number(transaction.fees);
  if (Number.isFinite(fees) && fees > 0 && paid - fees === expectedKobo) return true;

  return false;
}

// Extra details worth keeping on the order for reconciliation
function paymentDetails(transaction) {
  const fees = Number(transaction.fees);
  return {
    amountPaidKobo: Number(transaction.amount) || null,
    ...(Number.isFinite(fees) ? { paystackFeesKobo: fees } : {}),
  };
}

// Re-checks that everything in the order can still be bought, option by option
async function assertItemsStillAvailable(db, items = []) {
  const ids = [...new Set(items.map((i) => i.productId))];
  if (ids.length === 0) throw new PaymentError("This order has no items.", 400);

  const snaps = await db.getAll(...ids.map((id) => db.collection("products").doc(id)));
  const products = new Map(snaps.filter((s) => s.exists).map((s) => [s.id, s.data()]));

  const totals = new Map(); // productId|type -> quantity
  for (const item of items) {
    const key = `${item.productId}|${typeOf(item)}`;
    totals.set(key, (totals.get(key) || 0) + item.quantity);
  }

  const issues = new Set();
  for (const [key, quantity] of totals) {
    const [id, type] = key.split("|");
    const product = products.get(id);
    if (!product || !product.available) {
      issues.add("An item in this order is no longer available.");
      continue;
    }

    const offer = getOffer(product, type);
    if (!offer.enabled) {
      issues.add(`${product.name} is no longer available ${type === "preorder" ? "for pre-order" : "in stock"}.`);
      continue;
    }
    if (offer.quantity == null) continue; // no limit

    if (offer.quantity <= 0) {
      issues.add(type === "preorder" ? `Pre-orders for ${product.name} are now full.` : `${product.name} is now out of stock.`);
    } else if (quantity > offer.quantity) {
      issues.add(`Only ${offer.quantity} of ${product.name} left.`);
    }
  }

  if (issues.size > 0) {
    throw new PaymentError(
      "Some items in this order are no longer available, so we can't take payment for it. Please contact us.",
      409,
      { issues: [...issues] }
    );
  }
}

/* ---------- start a payment ---------- */

// purpose:
//   "items"    pay for everything at once
//   "deposit"  pay the deposit (orders placed with part payment)
//   "balance"  pay what is left after the deposit
//   "shipping" pay the waybill fee (only once the items are paid in full)
export async function startPayment(orderReference, purpose = "items") {
  if (!ORDER_REFERENCE.test(orderReference || "")) throw new PaymentError("Order not found.", 404);
  if (!Object.hasOwn(CODE_OF, purpose)) throw new PaymentError("Invalid request.", 400);

  const db = adminDb();
  const snap = await db.collection("orders").doc(orderReference).get();
  if (!snap.exists) throw new PaymentError("Order not found.", 404);

  const order = snap.data();
  if (order.fulfillmentStatus === "cancelled") throw new PaymentError("This order was cancelled.", 409);

  const status = order.paymentStatus || "pending";

  let amountNaira;
  if (purpose === "items") {
    if (status === "success") throw new PaymentError("This order has already been paid for.", 409);
    if (status === "partial") {
      throw new PaymentError("You've already paid the deposit for this order. Pay the balance instead.", 409);
    }
    await assertItemsStillAvailable(db, order.items);
    amountNaira = Number(order.subtotal);
  } else if (purpose === "deposit") {
    if (order.paymentPlan !== "part" || !(Number(order.depositTotal) > 0)) {
      throw new PaymentError("Part payment isn't available for this order. Please pay in full.", 409);
    }
    if (status === "success") throw new PaymentError("This order has already been paid for.", 409);
    if (status === "partial") throw new PaymentError("The deposit for this order has already been paid.", 409);
    await assertItemsStillAvailable(db, order.items);
    amountNaira = Number(order.depositTotal);
  } else if (purpose === "balance") {
    if (status === "success") throw new PaymentError("This order has already been paid for in full.", 409);
    if (status !== "partial") {
      throw new PaymentError("Please pay the deposit first. The balance is paid after that.", 409);
    }
    // The items were reserved when the deposit came in, so availability isn't checked again
    amountNaira = balanceDueOf(order);
  } else {
    // The waybill fee is locked until the items are paid for in full
    if (status === "partial") {
      throw new PaymentError(
        "Please pay the remaining balance on your items first. The waybill fee is paid after that.",
        409
      );
    }
    if (status !== "success") {
      throw new PaymentError("Please pay for your items first. The waybill fee is paid after that.", 409);
    }
    if (order.deliveryFeeStatus === "paid") throw new PaymentError("The waybill fee has already been paid.", 409);
    if (order.deliveryFeeStatus !== "awaiting_payment") {
      throw new PaymentError("There's no waybill fee to pay yet. We'll contact you once your order arrives in Nigeria.", 409);
    }
    amountNaira = Number(order.deliveryFee);
  }

  // The amount comes from the saved order, never from the browser
  const amountKobo = Math.round(amountNaira * 100);
  if (!Number.isInteger(amountKobo) || amountKobo <= 0) {
    throw new PaymentError("This can't be paid online. Please contact us.", 400);
  }

  const paymentReference = `${orderReference}-${CODE_OF[purpose]}${randomPart(6)}`;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  // Orders placed before checkout asked for an email fall back to the business email (test orders only)
  const email = order.customer?.email || siteConfig.contact.email;

  let transaction;
  try {
    transaction = await initializeTransaction({
      email,
      amountKobo,
      reference: paymentReference,
      callbackUrl: `${siteUrl}/payment/callback`,
      metadata: { orderReference, purpose, customerName: order.customer?.fullName || "" },
    });
  } catch (err) {
    console.error(`${gatewayLabel} initialize failed:`, err.message);
    throw new PaymentError("We couldn't start the payment. Please try again in a moment.", 502);
  }

  await db.collection("payment_attempts").doc(paymentReference).set({
    paymentReference,
    orderReference,
    purpose,
    amountKobo,
    status: "initiated",
    createdAt: Timestamp.now(),
  });

  return { authorizationUrl: transaction.authorization_url };
}

/* ---------- verify a payment and apply it ---------- */

function mapStatus(status) {
  if (status === "success") return "success";
  if (status === "failed" || status === "reversed") return "failed";
  if (status === "abandoned") return "abandoned";
  return "pending"; // ongoing, queued, pending
}

// Marks an order for the owner's attention and the payment attempt for review
function flagForReview(t, orderRef, attemptRef, note, now) {
  t.update(orderRef, {
    needsAttention: true,
    attentionNotes: FieldValue.arrayUnion(note),
    updatedAt: now,
  });
  t.update(attemptRef, { status: "review", updatedAt: now });
}

// Works out what has to come out of each product's quantity for this order (reads only).
// Stock for in-stock items, the pre-order limit for pre-order items (when a limit is set).
// Pre-orders with no limit change nothing. Call it before any writes in the transaction.
async function planQuantityChanges(db, t, items = []) {
  const needs = new Map(); // productId -> { stock?: n, preorderQty?: n }
  for (const item of items) {
    const field = poolField(typeOf(item));
    const entry = needs.get(item.productId) || {};
    entry[field] = (entry[field] || 0) + item.quantity;
    needs.set(item.productId, entry);
  }

  const productRefs = [...needs.keys()].map((id) => db.collection("products").doc(id));
  const productSnaps = productRefs.length ? await t.getAll(...productRefs) : [];

  const shortfalls = [];
  const writes = [];
  productSnaps.forEach((ps, i) => {
    const productId = productRefs[i].id;
    const data = ps.exists ? ps.data() : null;
    const update = {};

    for (const [field, needed] of Object.entries(needs.get(productId))) {
      const current = data ? (data[field] == null ? null : Number(data[field]) || 0) : 0;
      if (current === null) continue; // no limit set
      if (current < needed) {
        // Money is already taken, so the order is still marked paid. The count stays at 0 and the order is flagged.
        shortfalls.push({
          productId,
          name: data ? data.name : productId,
          option: field === "preorderQty" ? "pre-order" : "in stock",
          needed,
          available: current,
        });
      }
      update[field] = Math.max(0, current - needed);
    }

    if (data && Object.keys(update).length) writes.push([ps.ref, update]);
  });

  return { writes, shortfalls };
}

const shortfallFields = (shortfalls) =>
  shortfalls.length
    ? {
        stockShortfall: shortfalls,
        needsAttention: true,
        attentionNotes: FieldValue.arrayUnion(
          `Quantity ran short when this payment came in: ${shortfalls
            .map((s) => `${s.name} ${s.option} (needed ${s.needed}, had ${s.available})`)
            .join(", ")}. Check what you can supply and contact the customer.`
        ),
      }
    : {};

// Safe to call many times for the same payment (return page, webhook, retries):
// each payment is applied only once.
export async function verifyAndApplyPayment(paymentReference) {
  const match = PAYMENT_REFERENCE.exec(paymentReference || "");
  if (!match) throw new PaymentError("Payment not found.", 404);
  const orderReference = match[1];
  const purpose = PURPOSE_OF[match[2]];

  const db = adminDb();
  const attemptRef = db.collection("payment_attempts").doc(paymentReference);

  // Only payments this site started are accepted
  const attemptSnap = await attemptRef.get();
  if (!attemptSnap.exists) throw new PaymentError("Payment not found.", 404);

  // Ask Paystack directly. The customer returning to the site proves nothing.
  let transaction;
  try {
    transaction = await verifyTransaction(paymentReference);
  } catch (err) {
    console.error(`${gatewayLabel} verify failed:`, err.message);
    throw new PaymentError("We couldn't confirm this payment yet. Please check again shortly.", 502);
  }

  const outcome = mapStatus(transaction.status);
  const orderRef = db.collection("orders").doc(orderReference);

  if (outcome === "success") {
    if (transaction.reference !== paymentReference) {
      throw new PaymentError("Payment details do not match.", 409);
    }

    const result = await db.runTransaction(async (t) => {
      const orderSnap = await t.get(orderRef);
      const attemptNow = await t.get(attemptRef);
      if (!orderSnap.exists) throw new PaymentError("Order not found.", 404);

      // This exact payment was already applied (return page and webhook both report it)
      if (attemptNow.exists && attemptNow.data().status === "success") return "success";

      const order = orderSnap.data();
      const now = Timestamp.now();
      const status = order.paymentStatus || "pending";
      const cancelled = order.fulfillmentStatus === "cancelled";

      const claimed = transaction.metadata?.orderReference;
      const wrongOrder = claimed && claimed !== orderReference;
      const paidNaira = Number(transaction.amount) / 100;

      const review = (note) => {
        console.error("Payment needs review", { paymentReference, purpose, got: transaction.amount, note });
        flagForReview(t, orderRef, attemptRef, note, now);
        return "review";
      };
      // Money arrived for something that was already paid, or that can't be paid in this state
      const duplicate = (what) =>
        review(
          `A payment of ₦${paidNaira} (${paymentReference}) was received for ${what}. Check it in Paystack and refund it if it is a duplicate.`
        );
      const mismatch = (label, expectedKobo) =>
        review(
          `A ${label} payment of ₦${paidNaira} was received (${paymentReference}) but it does not match what this order expects (₦${expectedKobo / 100}). Check it in Paystack.`
        );

      /* ----- waybill fee payment ----- */
      if (purpose === "shipping") {
        if (order.deliveryFeeStatus === "paid") return duplicate("a waybill fee that was already paid");

        // The waybill fee is locked until the items are paid in full
        if (status !== "success") {
          return review(
            `A waybill fee payment of ₦${paidNaira} (${paymentReference}) arrived before the items were paid in full. Check it in Paystack.`
          );
        }

        const expectedKobo = Math.round(Number(order.deliveryFee) * 100);
        if (wrongOrder || order.deliveryFeeStatus !== "awaiting_payment" || !amountMatches(transaction, expectedKobo)) {
          return mismatch("waybill fee", expectedKobo);
        }

        t.update(orderRef, {
          deliveryFeeStatus: "paid",
          deliveryFeePaidAt: now,
          shippingPaystackReference: paymentReference,
          shippingPaymentChannel: transaction.channel || null,
          shippingPaymentDetails: paymentDetails(transaction),
          updatedAt: now,
        });
        t.update(attemptRef, { status: "success", paidAt: now });
        return "success";
      }

      /* ----- balance payment (after a deposit) ----- */
      if (purpose === "balance") {
        if (status === "success") return duplicate("a balance that was already paid");
        if (status !== "partial") {
          return review(
            `A balance payment of ₦${paidNaira} (${paymentReference}) arrived before the deposit was paid. Check it in Paystack.`
          );
        }

        const dueNaira = balanceDueOf(order);
        const expectedKobo = Math.round(dueNaira * 100);
        if (wrongOrder || !amountMatches(transaction, expectedKobo)) return mismatch("balance", expectedKobo);

        const update = {
          paymentStatus: "success",
          amountPaid: amountPaidOf(order) + dueNaira,
          fullyPaidAt: now,
          balancePaidAt: now,
          balancePaystackReference: paymentReference,
          balancePaymentChannel: transaction.channel || null,
          balancePaymentDetails: paymentDetails(transaction),
          updatedAt: now,
        };
        // Paid after the owner cancelled the order: record the money and flag it for a refund
        if (cancelled) {
          update.needsAttention = true;
          update.attentionNotes = FieldValue.arrayUnion(
            "The balance was paid after this order was cancelled. Refund the customer from the Paystack dashboard."
          );
        }
        t.update(orderRef, update);
        t.update(attemptRef, { status: "success", paidAt: now });
        return "success";
      }

      /* ----- deposit or full payment for the items ----- */
      if (status === "success") return duplicate("an order that was already paid in full");
      if (status === "partial" && purpose === "deposit") return duplicate("a deposit that was already paid");

      // A customer who paid the deposit and then ALSO paid everything in full: the order is complete,
      // but they have paid the deposit twice, so the owner is told to refund it.
      const alreadyPaid = status === "partial" ? amountPaidOf(order) : 0;

      let expectedNaira;
      if (purpose === "deposit") {
        if (order.paymentPlan !== "part" || !(Number(order.depositTotal) > 0)) {
          return review(
            `A deposit payment of ₦${paidNaira} (${paymentReference}) was received but this order isn't a part-payment order. Check it in Paystack.`
          );
        }
        expectedNaira = Number(order.depositTotal);
      } else {
        expectedNaira = Number(order.subtotal);
      }

      const expectedKobo = Math.round(expectedNaira * 100);
      if (wrongOrder || !amountMatches(transaction, expectedKobo)) {
        return mismatch(purpose === "deposit" ? "deposit" : "order", expectedKobo);
      }

      const isDeposit = purpose === "deposit";
      const paidFields = isDeposit
        ? {
            paymentStatus: "partial",
            amountPaid: expectedNaira,
            depositPaidAt: now,
            depositPaystackReference: paymentReference,
            depositPaymentChannel: transaction.channel || null,
            depositPaymentDetails: paymentDetails(transaction),
          }
        : {
            paymentStatus: "success",
            amountPaid: alreadyPaid + expectedNaira,
            fullyPaidAt: now,
            paystackReference: paymentReference,
            paymentChannel: transaction.channel || null,
            ...paymentDetails(transaction),
          };

      // Paid after the owner cancelled the order: record the money, don't touch stock, flag for a refund
      if (cancelled) {
        t.update(orderRef, {
          ...paidFields,
          paidAt: order.paidAt || now,
          stockDeducted: false,
          needsAttention: true,
          attentionNotes: FieldValue.arrayUnion(
            "Payment was received after this order was cancelled. Refund the customer from the Paystack dashboard."
          ),
          updatedAt: now,
        });
        t.update(attemptRef, { status: "success", paidAt: now });
        return "success";
      }

      // The first payment on an order takes the bought quantities out of stock or the pre-order limit.
      // A deposit counts, so the customer's pieces are held from the moment the deposit is paid.
      let writes = [];
      let shortfalls = [];
      const alreadyDeducted = status === "partial" && order.stockDeducted === true;
      if (!alreadyDeducted) {
        ({ writes, shortfalls } = await planQuantityChanges(db, t, order.items || []));
      }

      for (const [ref, update] of writes) t.update(ref, { ...update, updatedAt: now });

      t.update(orderRef, {
        ...paidFields,
        paidAt: order.paidAt || now,
        stockDeducted: true,
        ...shortfallFields(shortfalls),
        ...(alreadyPaid > 0
          ? {
              needsAttention: true,
              attentionNotes: FieldValue.arrayUnion(
                `The customer paid the ₦${alreadyPaid} deposit and then paid the full amount as well, so they overpaid by ₦${alreadyPaid}. Refund it from the Paystack dashboard.`
              ),
            }
          : {}),
        updatedAt: now,
      });
      t.update(attemptRef, { status: "success", paidAt: now });
      return "success";
    });

    return { status: result, orderReference, purpose };
  }

  if (outcome === "failed" || outcome === "abandoned") {
    await db.runTransaction(async (t) => {
      const orderSnap = await t.get(orderRef);
      const now = Timestamp.now();

      // Never downgrade an order that is already paid or part-paid (for example by a later attempt).
      // A failed balance or waybill attempt leaves the order's payment status alone.
      const current = orderSnap.exists ? orderSnap.data().paymentStatus : null;
      if ((purpose === "items" || purpose === "deposit") && orderSnap.exists && current !== "success" && current !== "partial") {
        t.update(orderRef, { paymentStatus: outcome, updatedAt: now });
      }
      t.update(attemptRef, { status: outcome, updatedAt: now });
    });
    return { status: outcome, orderReference, purpose };
  }

  // Still being processed
  return { status: "pending", orderReference, purpose };
}
