import "server-only";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { ValidationError } from "@/lib/server/adminCatalog";
import { FULFILLMENT_STATUSES } from "@/lib/utils/orderStatus";
import { poolField } from "@/lib/utils/product";
import { amountPaidOf } from "@/lib/utils/orderPayment";

const REFERENCE_PATTERN = /^FH-[A-Z0-9]{5}-[A-Z0-9]{5}$/;
const MAX_DELIVERY_FEE = 10000000;

// Sourcing can start once the deposit is in. Anything that sends the goods on needs the items paid in full.
const DEPOSIT_OK_STATUSES = ["processing"];
const FULLY_PAID_ONLY_STATUSES = ["ready_for_delivery", "shipped", "delivered"];

function orderRef(reference) {
  if (!REFERENCE_PATTERN.test(reference || "")) throw new ValidationError("Order not found.", {}, 404);
  return adminDb().collection("orders").doc(reference);
}

function formatWhen(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  });
}

function toWholeNumber(value) {
  if (typeof value === "number") return Number.isInteger(value) && value >= 0 ? value : null;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

// Newest first. Returns slim rows for the list page.
export async function listOrders(limit = 200) {
  const snap = await adminDb().collection("orders").orderBy("createdAt", "desc").limit(limit).get();

  return snap.docs.map((doc) => {
    const o = doc.data();
    const createdAt = o.createdAt?.toMillis?.() ?? null;
    return {
      reference: o.reference || doc.id,
      createdLabel: formatWhen(createdAt),
      customerName: o.customer?.fullName || "",
      phone: o.customer?.phone || "",
      city: o.customer?.city || "",
      state: o.customer?.state || "",
      itemCount: (o.items || []).reduce((sum, i) => sum + (i.quantity || 0), 0),
      subtotal: o.subtotal || 0,
      paymentPlan: o.paymentPlan || "full",
      amountPaid: amountPaidOf(o),
      deliveryFee: o.deliveryFee ?? null,
      deliveryFeeStatus: o.deliveryFeeStatus || "to_be_confirmed",
      paymentStatus: o.paymentStatus || "pending",
      fulfillmentStatus: o.fulfillmentStatus || "pending",
      needsAttention: Boolean(o.needsAttention),
    };
  });
}

export async function updateFulfillmentStatus(reference, status) {
  if (!FULFILLMENT_STATUSES.includes(status)) throw new ValidationError("Choose a valid status.");

  const ref = orderRef(reference);
  const db = adminDb();

  await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) throw new ValidationError("Order not found.", {}, 404);

    const order = snap.data();
    const current = order.fulfillmentStatus || "pending";
    if (current === status) return;

    const fullyPaid = order.paymentStatus === "success";
    // At least the deposit is in
    const paid = fullyPaid || order.paymentStatus === "partial";

    if (FULLY_PAID_ONLY_STATUSES.includes(status) && !fullyPaid) {
      throw new ValidationError(
        paid
          ? "Only the deposit has been paid so far. The customer must pay the balance before the order can be moved to this status."
          : "This order hasn't been paid for yet, so it can't be moved to this status. Confirm the payment first.",
        {},
        409
      );
    }
    if (DEPOSIT_OK_STATUSES.includes(status) && !paid) {
      throw new ValidationError(
        "This order hasn't been paid for yet, so it can't be moved to this status. Confirm the payment first.",
        {},
        409
      );
    }

    if (current === "cancelled" && paid) {
      throw new ValidationError(
        "This paid order was cancelled and can't be reopened. Ask the customer to place a new order.",
        {},
        409
      );
    }

    const now = Timestamp.now();
    const update = { fulfillmentStatus: status, updatedAt: now };
    const productWrites = [];

    if (status === "cancelled") {
      // Give the quantities back once, if they were taken when the order was paid
      if (order.stockDeducted && !order.stockRestored) {
        const needs = new Map(); // productId -> { stock?: n, preorderQty?: n }
        for (const item of order.items || []) {
          const field = poolField(item.availabilityType === "preorder" ? "preorder" : "stock");
          const entry = needs.get(item.productId) || {};
          entry[field] = (entry[field] || 0) + item.quantity;
          needs.set(item.productId, entry);
        }

        // All reads first, then all writes
        const productRefs = [...needs.keys()].map((id) => db.collection("products").doc(id));
        const productSnaps = productRefs.length ? await t.getAll(...productRefs) : [];
        productSnaps.forEach((ps, i) => {
          if (!ps.exists) return;
          const data = ps.data();
          const restore = {};
          for (const [field, amount] of Object.entries(needs.get(productRefs[i].id))) {
            // A pre-order with no limit has nothing to give back
            if (field === "preorderQty" && data.preorderQty == null) continue;
            restore[field] = (Number(data[field]) || 0) + amount;
          }
          if (Object.keys(restore).length) productWrites.push([ps.ref, restore]);
        });
        update.stockRestored = true;
      }

      if (paid) {
        update.needsAttention = true;
        update.attentionNotes = FieldValue.arrayUnion(
          fullyPaid
            ? "A paid order was cancelled. Refund the customer from the Paystack dashboard."
            : `An order with a deposit was cancelled. ₦${amountPaidOf(order)} has been paid so far. Refund the customer from the Paystack dashboard, or keep the deposit if your policy says so.`
        );
      }
    }

    for (const [productRef, restore] of productWrites) t.update(productRef, { ...restore, updatedAt: now });
    t.update(ref, update);
  });
}

// actions: "set" (record or change the waybill fee), "mark_paid", "undo_paid"
export async function updateDeliveryFee(reference, { action, amount } = {}) {
  const ref = orderRef(reference);

  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ValidationError("Order not found.", {}, 404);

    const status = snap.data().deliveryFeeStatus || "to_be_confirmed";
    const itemsFullyPaid = snap.data().paymentStatus === "success";
    const now = Timestamp.now();

    if (action === "set") {
      if (status === "paid") {
        throw new ValidationError("This waybill fee is already marked as paid. Undo that first to change it.", {}, 409);
      }
      const fee = toWholeNumber(amount);
      if (fee === null || fee > MAX_DELIVERY_FEE) {
        throw new ValidationError(
          "Enter the waybill fee as a whole number of naira (0 if there is none).",
          { amount: "Enter a whole number of naira." }
        );
      }
      tx.update(ref, {
        deliveryFee: fee,
        deliveryFeeStatus: fee === 0 ? "waived" : "awaiting_payment",
        deliveryFeeUpdatedAt: now,
        updatedAt: now,
      });
    } else if (action === "mark_paid") {
      if (status !== "awaiting_payment") {
        throw new ValidationError("There is no outstanding waybill fee to mark as paid.", {}, 409);
      }
      // Locked until the customer has paid everything for the items
      if (!itemsFullyPaid) {
        throw new ValidationError(
          "The waybill fee can't be collected until the customer has paid the balance on their items in full.",
          {},
          409
        );
      }
      tx.update(ref, { deliveryFeeStatus: "paid", deliveryFeePaidAt: now, updatedAt: now });
    } else if (action === "undo_paid") {
      if (status !== "paid") {
        throw new ValidationError("This waybill fee is not marked as paid.", {}, 409);
      }
      tx.update(ref, {
        deliveryFeeStatus: "awaiting_payment",
        deliveryFeePaidAt: FieldValue.delete(),
        updatedAt: now,
      });
    } else {
      throw new ValidationError("Unknown action.");
    }
  });
}

// The owner has dealt with whatever the warning was about
export async function clearOrderAttention(reference) {
  const ref = orderRef(reference);
  try {
    await ref.update({
      needsAttention: false,
      attentionResolvedAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  } catch (err) {
    if (err?.code === 5) throw new ValidationError("Order not found.", {}, 404);
    throw err;
  }
}