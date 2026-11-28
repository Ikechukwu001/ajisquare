import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { getOrderByReference } from "@/lib/server/orders";
import { getBulkRequest } from "@/lib/server/bulkRequests";
import { ownerEmails, sendEmail } from "@/lib/server/email";
import {
  customerBulkReceivedEmail,
  customerPaidEmail,
  ownerBulkRequestEmail,
  ownerPaidEmail,
} from "@/lib/server/emailTemplates";

// Sent once per order: flags on the order and a Resend idempotency key stop duplicates,
// even when the return page and the webhook both report the same payment.
export async function notifyOrderPaid(reference) {
  try {
    const order = await getOrderByReference(reference);
    if (!order || order.paymentStatus !== "success") return;

    const sent = order.notifications || {};
    const updates = {};

    if (!sent.paidCustomer && order.customer?.email) {
      const mail = customerPaidEmail(order);
      const result = await sendEmail({
        to: order.customer.email,
        ...mail,
        idempotencyKey: `order-paid-customer-${reference}`,
      });
      if (result.ok) updates["notifications.paidCustomer"] = true;
    }

    const owners = ownerEmails();
    if (!sent.paidOwner && owners.length) {
      const mail = ownerPaidEmail(order);
      const result = await sendEmail({ to: owners, ...mail, idempotencyKey: `order-paid-owner-${reference}` });
      if (result.ok) updates["notifications.paidOwner"] = true;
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