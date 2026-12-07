import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { getOrderByReference } from "@/lib/server/orders";
import { getBulkRequest } from "@/lib/server/bulkRequests";
import { ownerEmails, sendEmail } from "@/lib/server/email";
import {
  customerBalanceEmail,
  customerBulkReceivedEmail,
  customerDepositEmail,
  customerPaidEmail,
  ownerBalanceEmail,
  ownerBulkRequestEmail,
  ownerDepositEmail,
  ownerPaidEmail,
} from "@/lib/server/emailTemplates";

// One set of emails per kind of items payment. "items" keeps the original flag names,
// so orders that were already emailed before part payment existed are not emailed again.
const PAYMENT_EMAILS = {
  // Everything paid in one go
  items: {
    statuses: ["success"],
    customerFlag: "paidCustomer",
    ownerFlag: "paidOwner",
    customerKey: "order-paid-customer",
    ownerKey: "order-paid-owner",
    customerMail: customerPaidEmail,
    ownerMail: ownerPaidEmail,
  },
  // The deposit on a part-payment order
  deposit: {
    statuses: ["partial", "success"],
    customerFlag: "depositCustomer",
    ownerFlag: "depositOwner",
    customerKey: "order-deposit-customer",
    ownerKey: "order-deposit-owner",
    customerMail: customerDepositEmail,
    ownerMail: ownerDepositEmail,
  },
  // The balance that completes a part-payment order
  balance: {
    statuses: ["success"],
    customerFlag: "balanceCustomer",
    ownerFlag: "balanceOwner",
    customerKey: "order-balance-customer",
    ownerKey: "order-balance-owner",
    customerMail: customerBalanceEmail,
    ownerMail: ownerBalanceEmail,
  },
};

// Sent once per payment: flags on the order and a Resend idempotency key stop duplicates,
// even when the return page and the webhook both report the same payment.
// purpose: "items" (paid in full at once), "deposit", or "balance"
export async function notifyOrderPaid(reference, purpose = "items") {
  try {
    const plan = PAYMENT_EMAILS[purpose];
    if (!plan) return;

    const order = await getOrderByReference(reference);
    if (!order || !plan.statuses.includes(order.paymentStatus)) return;

    const sent = order.notifications || {};
    const updates = {};

    if (!sent[plan.customerFlag] && order.customer?.email) {
      const mail = plan.customerMail(order);
      const result = await sendEmail({
        to: order.customer.email,
        ...mail,
        idempotencyKey: `${plan.customerKey}-${reference}`,
      });
      if (result.ok) updates[`notifications.${plan.customerFlag}`] = true;
    }

    const owners = ownerEmails();
    if (!sent[plan.ownerFlag] && owners.length) {
      const mail = plan.ownerMail(order);
      const result = await sendEmail({ to: owners, ...mail, idempotencyKey: `${plan.ownerKey}-${reference}` });
      if (result.ok) updates[`notifications.${plan.ownerFlag}`] = true;
    }

    if (Object.keys(updates).length) {
      await adminDb().collection("orders").doc(reference).update(updates);
    }
  } catch (err) {
    console.error("notifyOrderPaid failed:", err.message);
  }
}

export async function notifyBulkRequest(reference) {
  try {
    const data = await getBulkRequest(reference);
    if (!data) return;

    if (data.customer?.email) {
      await sendEmail({
        to: data.customer.email,
        ...customerBulkReceivedEmail(data),
        idempotencyKey: `bulk-customer-${reference}`,
      });
    }

    const owners = ownerEmails();
    if (owners.length) {
      await sendEmail({ to: owners, ...ownerBulkRequestEmail(data), idempotencyKey: `bulk-owner-${reference}` });
    }
  } catch (err) {
    console.error("notifyBulkRequest failed:", err.message);
  }
}