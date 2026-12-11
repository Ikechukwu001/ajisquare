import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { siteConfig } from "@/lib/config/site";

/*
  Bank transfer "gateway". The customer pays into your bank account, and you confirm it in the admin.
  It returns the same shapes as paystack.js / bachs.js, so payments.js does not change.
*/

export async function initializeTransaction({ amountKobo, reference, callbackUrl, metadata }) {
  const origin = new URL(callbackUrl).origin;
  const holdMinutes = Number(siteConfig.bankTransfer?.holdMinutes) > 0 ? Number(siteConfig.bankTransfer.holdMinutes) : 30;
  const now = Date.now();
  await adminDb().collection("gateway_sessions").doc(reference).set({
    gateway: "manual",
    reference,
    amountKobo,
    metadata: metadata || {},
    status: "awaiting",
    createdAt: Timestamp.fromMillis(now),
    expiresAt: Timestamp.fromMillis(now + holdMinutes * 60 * 1000),
  });
  // The customer is sent to the timed payment page with the bank details for this payment
  return { authorization_url: `${origin}/pay/${encodeURIComponent(reference)}` };
}

export async function verifyTransaction(reference) {
  const snap = await adminDb().collection("gateway_sessions").doc(reference).get();
  if (!snap.exists || snap.data().gateway !== "manual") {
    const err = new Error("No bank transfer is recorded for this reference.");
    err.status = 404;
    throw err;
  }
  const saved = snap.data();
  return {
    status: saved.status === "confirmed" ? "success" : "pending",
    reference,
    amount: saved.status === "confirmed" ? saved.amountKobo : null,
    currency: "NGN",
    channel: "bank_transfer",
    metadata: saved.metadata || {},
  };
}
