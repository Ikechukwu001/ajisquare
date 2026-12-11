import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { ValidationError } from "@/lib/server/adminCatalog";
import { verifyAndApplyPayment, PaymentError } from "@/lib/server/payments";
import { notifyOrderPaid } from "@/lib/server/notifications";
import { FieldValue } from "firebase-admin/firestore";
import { ownerEmails, sendEmail } from "@/lib/server/email";
import { getSiteUrl } from "@/lib/config/siteUrl";
import { formatNaira } from "@/lib/utils/format";

const ORDER_REFERENCE = /^FH-[A-Z0-9]{5}-[A-Z0-9]{5}$/;
const PAYMENT_REFERENCE = /^(FH-[A-Z0-9]{5}-[A-Z0-9]{5})-([PDBS])[A-Za-z0-9]{6}$/;
const PURPOSE_LABEL = { P: "Items (full payment)", D: "Deposit", B: "Balance", S: "Waybill fee" };

async function transferFor(paymentReference) {
  const match = PAYMENT_REFERENCE.exec(paymentReference || "");
  if (!match) return null;
  const db = adminDb();
  const [session, attempt] = await Promise.all([
    db.collection("gateway_sessions").doc(paymentReference).get(),
    db.collection("payment_attempts").doc(paymentReference).get(),
  ]);
  if (!session.exists || session.data().gateway !== "manual" || !attempt.exists) return null;
  return {
    paymentReference,
    orderReference: match[1],
    purposeLabel: PURPOSE_LABEL[match[2]],
    firstPayment: match[2] === "P" || match[2] === "D",
    amountKobo: session.data().amountKobo,
    status: session.data().status,
    reportedAt: session.data().reportedAt?.toMillis?.() ?? 0,
    senderName: session.data().senderName || "",
    expiresAt: session.data().expiresAt?.toMillis?.() ?? 0,
    attemptStatus: attempt.data().status,
    createdAt: attempt.data().createdAt?.toMillis?.() ?? 0,
  };
}

// The time to pay ran out before the customer said they had paid: close the transfer, and cancel the order
// if nothing at all had been paid on it yet. Safe to call as often as you like.
async function applyExpiry(t) {
  if (!t || t.status !== "awaiting" || t.reportedAt || !t.expiresAt || t.expiresAt > Date.now()) return t;
  const db = adminDb();
  const now = Timestamp.now();
  await db.collection("gateway_sessions").doc(t.paymentReference).update({ status: "expired", expiredAt: now });
  await db.collection("payment_attempts").doc(t.paymentReference).update({ status: "abandoned" }).catch(() => {});

  // Only a first payment (deposit or full) that never arrived cancels the order
  const firstPayment = /-[PD][A-Za-z0-9]{6}$/.test(t.paymentReference);
  if (firstPayment) {
    const attempts = await db.collection("payment_attempts").where("orderReference", "==", t.orderReference).get();
    const others = await Promise.all(
      attempts.docs.filter((d) => d.id !== t.paymentReference).map((d) => transferFor(d.id))
    );
    const stillOpen = others.some((o) => o && o.status === "awaiting" && (o.reportedAt || o.expiresAt > Date.now()));
    const orderRef = db.collection("orders").doc(t.orderReference);
    if (!stillOpen) {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(orderRef);
        if (!snap.exists) return;
        const o = snap.data();
        if ((o.paymentStatus || "pending") !== "pending" || (o.fulfillmentStatus || "pending") !== "pending") return;
        if (o.transferReportedAt) return;
        tx.update(orderRef, {
          fulfillmentStatus: "cancelled",
          paymentStatus: "abandoned",
          cancelledReason: "payment_window_expired",
          cancelledAt: now,
          updatedAt: now,
        });
      });
    }
  }
  return { ...t, status: "expired" };
}

// For the customer's order page: the amount and reference to pay (only while it is still waiting)
export async function getOpenTransfer(orderReference, paymentReference) {
  const t = await applyExpiry(await transferFor(paymentReference));
  if (!t || t.orderReference !== orderReference || t.status !== "awaiting") return null;
  return t;
}

// For the payment page: the transfer in whatever state it is in (awaiting, expired, confirmed...)
export async function getTransferForPayment(paymentReference) {
  return applyExpiry(await transferFor(paymentReference));
}

// Called by the payment page when its timer reaches zero
export async function expireTransferIfDue(paymentReference) {
  const t = await applyExpiry(await transferFor(paymentReference));
  return { status: t?.status || "unknown", orderReference: t?.orderReference || "" };
}

// For the admin: every transfer on this order that has not been confirmed yet
export async function listOpenTransfers(orderReference) {
  if (!ORDER_REFERENCE.test(orderReference || "")) return [];
  const snap = await adminDb().collection("payment_attempts").where("orderReference", "==", orderReference).get();
  const found = await Promise.all(snap.docs.map(async (d) => applyExpiry(await transferFor(d.id))));
  return found
    .filter((t) => t && t.status === "awaiting")
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 8);
}

// The owner has seen the money in the bank. This runs the same rules as a card payment:
// the amount must match what the order expects, and nothing is applied twice.
export async function confirmBankTransfer(orderReference, paymentReference) {
  const t = await transferFor(paymentReference);
  if (!t || t.orderReference !== orderReference) throw new ValidationError("Transfer not found.", {}, 404);

  if (t.status === "expired") {
    throw new ValidationError(
      "This payment window ran out before the customer reported paying, so it was closed. Ask the customer to start a new payment.",
      {},
      409
    );
  }
  if (t.status === "awaiting") {
    await adminDb().collection("gateway_sessions").doc(paymentReference).update({
      status: "confirmed",
      confirmedAt: Timestamp.now(),
    });
  }

  try {
    const result = await verifyAndApplyPayment(paymentReference);
    if (result.status === "success") {
      // The money is confirmed, so the "awaiting verification" notice is no longer true
      await adminDb().collection("orders").doc(orderReference).update({
        transferReportedAt: FieldValue.delete(),
        transferReportedKobo: FieldValue.delete(),
        transferReportedFor: FieldValue.delete(),
      });
    }
    if (result.status === "success" && result.purpose !== "shipping") {
      await notifyOrderPaid(result.orderReference, result.purpose);
    }
    if (result.status !== "success") {
      throw new ValidationError(
        "The amount or the order state didn't match, so the payment was flagged for review. Check the order's attention notes.",
        {},
        409
      );
    }
    return result;
  } catch (err) {
    if (err instanceof PaymentError) throw new ValidationError(err.message, {}, err.status || 400);
    throw err;
  }
}

// The newest transfer on this order that is still waiting (used to show the customer where things stand)
export async function getLatestOpenTransfer(orderReference) {
  return (await listOpenTransfers(orderReference))[0] || null;
}

// The customer says they have paid. Nothing is applied: the owner still has to confirm the money.
export async function reportTransferPaid(orderReference, paymentReference, senderName = "") {
  const t = await getOpenTransfer(orderReference, paymentReference);
  if (!t) throw new ValidationError("This payment is no longer waiting.", {}, 409);
  if (t.reportedAt) return t; // already reported

  const name = String(senderName || "").trim().slice(0, 80);
  const db = adminDb();
  const now = Timestamp.now();
  await db.collection("gateway_sessions").doc(paymentReference).update({ reportedAt: now, senderName: name });
  await db.collection("orders").doc(orderReference).update({
    needsAttention: true,
    transferReportedAt: now,
    transferReportedKobo: t.amountKobo,
    transferReportedFor: t.purposeLabel,
    attentionNotes: FieldValue.arrayUnion(
      `The customer says they paid ${formatNaira(t.amountKobo / 100)} by bank transfer (${t.purposeLabel.toLowerCase()}, ${paymentReference})${name ? `, from "${name}"` : ""}. Check your bank, then press "Confirm money received".`
    ),
    updatedAt: now,
  });

  try {
    const owners = ownerEmails();
    if (owners.length) {
      const link = `${getSiteUrl()}/admin/orders/${orderReference}`;
      await sendEmail({
        to: owners,
        subject: `Bank transfer reported: ${formatNaira(t.amountKobo / 100)} for order ${orderReference}`,
        html: `<p>A customer says they have paid <strong>${formatNaira(t.amountKobo / 100)}</strong> (${t.purposeLabel}) for order <strong>${orderReference}</strong>${name ? ` from the account name <strong>${name.replace(/[<>&"]/g, "")}</strong>` : ""}.</p><p>Check your bank app, then open the order and press "Confirm money received".</p><p><a href="${link}">Open the order</a></p>`,
        idempotencyKey: `transfer-reported-${paymentReference}`,
      });
    }
  } catch (err) {
    console.error("Transfer reported email failed:", err.message);
  }
  return { ...t, reportedAt: now.toMillis() };
}

// The owner checked the bank and the money is not there: put the order back to "unpaid" so the customer can try again
export async function rejectBankTransfer(orderReference, paymentReference) {
  const t = await transferFor(paymentReference);
  if (!t || t.orderReference !== orderReference) throw new ValidationError("Transfer not found.", {}, 404);
  if (t.status !== "awaiting") throw new ValidationError("This transfer is no longer waiting.", {}, 409);
  const db = adminDb();
  const now = Timestamp.now();
  await db.collection("gateway_sessions").doc(paymentReference).update({ status: "rejected", rejectedAt: now });
  await db.collection("payment_attempts").doc(paymentReference).update({ status: "abandoned" }).catch(() => {});
  await db.collection("orders").doc(orderReference).update({
    transferReportedAt: FieldValue.delete(),
    transferReportedKobo: FieldValue.delete(),
    transferReportedFor: FieldValue.delete(),
    transferRejectedAt: now,
    updatedAt: now,
  });
}
