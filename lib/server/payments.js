import "server-only";
import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { initializeTransaction, verifyTransaction } from "@/lib/server/paystack";
import { siteConfig } from "@/lib/config/site";
import { getOffer, poolField } from "@/lib/utils/product";

const ORDER_REFERENCE = /^FH-[A-Z0-9]{5}-[A-Z0-9]{5}$/;
// Every payment attempt gets its own reference. P = items, S = shipping.
const PAYMENT_REFERENCE = /^(FH-[A-Z0-9]{5}-[A-Z0-9]{5})-([PS])[A-Z0-9]{6}$/;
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

// purpose: "items" (the products) or "shipping" (the shipping fee, after the items are paid)
export async function startPayment(orderReference, purpose = "items") {
  if (!ORDER_REFERENCE.test(orderReference || "")) throw new PaymentError("Order not found.", 404);
  if (!["items", "shipping"].includes(purpose)) throw new PaymentError("Invalid request.", 400);

  const db = adminDb();
  const snap = await db.collection("orders").doc(orderReference).get();
  if (!snap.exists) throw new PaymentError("Order not found.", 404);

  const order = snap.data();
  if (order.fulfillmentStatus === "cancelled") throw new PaymentError("This order was cancelled.", 409);

  let amountNaira;
  if (purpose === "items") {
    if (order.paymentStatus === "success") throw new PaymentError("This order has already been paid for.", 409);
    await assertItemsStillAvailable(db, order.items);
    amountNaira = Number(order.subtotal);
  } else {
    if (order.paymentStatus !== "success") {
      throw new PaymentError("Please pay for your items first. Shipping is paid after that.", 409);
    }
    if (order.deliveryFeeStatus === "paid") throw new PaymentError("Shipping has already been paid for.", 409);
    if (order.deliveryFeeStatus !== "awaiting_payment") {
      throw new PaymentError("There's no shipping fee to pay yet. We'll contact you once it's confirmed.", 409);
    }
    amountNaira = Number(order.deliveryFee);
  }

  // The amount comes from the saved order, never from the browser
  const amountKobo = Math.round(amountNaira * 100);
  if (!Number.isInteger(amountKobo) || amountKobo <= 0) {
    throw new PaymentError("This can't be paid online. Please contact us.", 400);
  }

  const paymentReference = `${orderReference}-${purpose === "items" ? "P" : "S"}${randomPart(6)}`;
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
    console.error("Paystack initialize failed:", err.message);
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

// Safe to call many times for the same payment (return page, webhook, retries):
// each payment is applied only once.
export async function verifyAndApplyPayment(paymentReference) {
  const match = PAYMENT_REFERENCE.exec(paymentReference || "");
  if (!match) throw new PaymentError("Payment not found.", 404);
  const orderReference = match[1];
  const purpose = match[2] === "S" ? "shipping" : "items";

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
    console.error("Paystack verify failed:", err.message);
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
      if (!orderSnap.exists) throw new PaymentError("Order not found.", 404);
      const order = orderSnap.data();
      const now = Timestamp.now();

      const claimed = transaction.metadata?.orderReference;
      const wrongOrder = claimed && claimed !== orderReference;
      const paidNaira = Number(transaction.amount) / 100;

      /* ----- shipping payment ----- */
      if (purpose === "shipping") {
        if (order.deliveryFeeStatus === "paid") return "success"; // already processed

        const expectedKobo = Math.round(Number(order.deliveryFee) * 100);
        if (wrongOrder || order.deliveryFeeStatus !== "awaiting_payment" || !amountMatches(transaction, expectedKobo)) {
          console.error("Shipping payment needs review", { paymentReference, expectedKobo, got: transaction.amount });
          flagForReview(
            t,
            orderRef,
            attemptRef,
            `A shipping payment of ₦${paidNaira} was received (${paymentReference}) but it does not match the current shipping fee (₦${expectedKobo / 100}). Check it in Paystack.`,
            now
          );
          return "review";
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

      /* ----- items payment ----- */
      if (order.paymentStatus === "success") return "success"; // already processed

      const expectedKobo = Math.round(Number(order.subtotal) * 100);
      if (wrongOrder || !amountMatches(transaction, expectedKobo)) {
        console.error("Payment needs review", { paymentReference, expectedKobo, got: transaction.amount });
        flagForReview(
          t,
          orderRef,
          attemptRef,
          `A payment of ₦${paidNaira} was received (${paymentReference}) but it does not match this order's total (₦${expectedKobo / 100}). Check it in Paystack.`,
          now
        );
        return "review";
      }

      // Paid after the owner cancelled the order: record the money, don't touch stock, flag for a refund
      if (order.fulfillmentStatus === "cancelled") {
        t.update(orderRef, {
          paymentStatus: "success",
          paidAt: now,
          paystackReference: paymentReference,
          paymentChannel: transaction.channel || null,
          ...paymentDetails(transaction),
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

      // Take what was bought out of the right quantity: stock for in-stock items, the pre-order limit
      // for pre-order items (when a limit is set). Pre-orders with no limit change nothing.
      const needs = new Map(); // productId -> { stock?: n, preorderQty?: n }
      for (const item of order.items || []) {
        const field = poolField(typeOf(item));
        const entry = needs.get(item.productId) || {};
        entry[field] = (entry[field] || 0) + item.quantity;
        needs.set(item.productId, entry);
      }

      // All reads first, then all writes
      const productRefs = [...needs.keys()].map((id) => db.collection("products").doc(id));
      const productSnaps = productRefs.length ? await t.getAll(...productRefs) : [];

      const shortfalls = [];
      const productWrites = [];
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

        if (data && Object.keys(update).length) productWrites.push([ps.ref, update]);
      });

      for (const [ref, update] of productWrites) t.update(ref, { ...update, updatedAt: now });

      t.update(orderRef, {
        paymentStatus: "success",
        paidAt: now,
        paystackReference: paymentReference,
        paymentChannel: transaction.channel || null,
        ...paymentDetails(transaction),
        stockDeducted: true,
        ...(shortfalls.length
          ? {
              stockShortfall: shortfalls,
              needsAttention: true,
              attentionNotes: FieldValue.arrayUnion(
                `Quantity ran short when this payment came in: ${shortfalls
                  .map((s) => `${s.name} ${s.option} (needed ${s.needed}, had ${s.available})`)
                  .join(", ")}. Check what you can supply and contact the customer.`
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

      // Never downgrade an order that is already paid (for example by a later attempt).
      // A failed shipping attempt leaves the order's payment status alone.
      if (purpose === "items" && orderSnap.exists && orderSnap.data().paymentStatus !== "success") {
        t.update(orderRef, { paymentStatus: outcome, updatedAt: now });
      }
      t.update(attemptRef, { status: outcome, updatedAt: now });
    });
    return { status: outcome, orderReference, purpose };
  }

  // Still being processed
  return { status: "pending", orderReference, purpose };
}