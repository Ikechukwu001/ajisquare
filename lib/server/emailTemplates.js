import "server-only";
import { siteConfig } from "@/lib/config/site";
import { getSiteUrl } from "@/lib/config/siteUrl";
import { formatNaira, formatUsd } from "@/lib/utils/format";
import { balanceDueOf } from "@/lib/utils/orderPayment";

const NAVY = "#0b1f3a";
const GOLD = "#c8a45d";

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const firstName = (full) => esc(String(full || "").trim().split(/\s+/)[0] || "there");

function contactLine() {
  const { contact } = siteConfig;
  const parts = [];
  if (contact.email) parts.push(esc(contact.email));
  for (const line of contact.lines) parts.push(esc(line.phone));
  return parts.join(" · ");
}

function layout(heading, content) {
  return `<!doctype html><html><body style="margin:0;background:#fbf8f2;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf8f2;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e6dfd0;">
<tr><td style="background:${NAVY};padding:20px 24px;color:${GOLD};font-size:20px;letter-spacing:4px;font-weight:bold;">${esc(siteConfig.name)}</td></tr>
<tr><td style="padding:28px 24px;font-size:15px;line-height:1.6;"><h1 style="margin:0 0 16px;font-size:22px;color:${NAVY};">${esc(heading)}</h1>${content}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e6dfd0;font-size:12px;color:#6b7280;">${esc(siteConfig.name)} · ${esc(siteConfig.tagline)}<br/>${contactLine()}</td></tr>
</table></td></tr></table></body></html>`;
}

function button(href, label) {
  return `<p style="margin:24px 0 0;"><a href="${esc(href)}" style="background:${NAVY};color:#ffffff;text-decoration:none;padding:12px 24px;font-size:13px;letter-spacing:1px;text-transform:uppercase;display:inline-block;">${esc(label)}</a></p>`;
}

function itemsTable(items = []) {
  const rows = items
    .map((i) => {
      const options = [i.size && `Size: ${i.size}`, i.color && `Color: ${i.color}`].filter(Boolean).join(" · ");
      return `<tr>
<td style="padding:8px 0;border-bottom:1px solid #eee;">${esc(i.name)}${options ? `<br/><span style="color:#6b7280;font-size:13px;">${esc(options)}</span>` : ""}${i.availabilityType === "preorder" ? `<br/><span style="color:#9a7433;font-size:12px;">Pre-order</span>` : ""}</td>
<td style="padding:8px 8px;border-bottom:1px solid #eee;text-align:center;">${esc(i.quantity)}</td>
<td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">${esc(formatNaira(i.lineTotal))}</td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:14px;">
<tr><th align="left" style="padding-bottom:6px;color:#6b7280;font-weight:normal;">Item</th><th style="padding-bottom:6px;color:#6b7280;font-weight:normal;">Qty</th><th align="right" style="padding-bottom:6px;color:#6b7280;font-weight:normal;">Total</th></tr>${rows}</table>`;
}

function addressBlock(customer = {}) {
  return `${esc(customer.fullName)}<br/>${esc(customer.address)}<br/>${esc(customer.city)}, ${esc(customer.state)}<br/>${esc(customer.phone)}`;
}

/* ---------- orders ---------- */

export function customerPaidEmail(order) {
  const url = `${getSiteUrl()}/order/${order.reference}`;
  return {
    subject: `Payment received for order ${order.reference}`,
    html: layout(
      "Payment received",
      `<p>Hello ${firstName(order.customer?.fullName)},</p>
<p>Thank you. We've received your payment of <strong>${esc(formatNaira(order.subtotal))}</strong> for order <strong>${esc(order.reference)}</strong>.</p>
${itemsTable(order.items)}
<p><strong>Shipping</strong> is included in the price of your items. When your order arrives in Nigeria, we'll contact you on ${esc(order.customer?.phone)} to confirm your <strong>waybill fee</strong>, which you can pay from your order page.</p>
<p style="margin-top:16px;"><strong>Delivering to</strong><br/>${addressBlock(order.customer)}</p>
${button(url, "View your order")}`
    ),
  };
}

export function ownerPaidEmail(order) {
  const url = `${getSiteUrl()}/admin/orders/${order.reference}`;
  const warning = order.needsAttention
    ? `<p style="background:#fef2f2;border:1px solid #fca5a5;padding:12px;color:#991b1b;"><strong>Needs attention:</strong><br/>${(order.attentionNotes || []).map(esc).join("<br/>")}</p>`
    : "";
  return {
    subject: `New paid order ${order.reference} (${formatNaira(order.subtotal)})`,
    html: layout(
      "New paid order",
      `${warning}
<p><strong>${esc(order.reference)}</strong> has been paid: <strong>${esc(formatNaira(order.subtotal))}</strong>${order.paymentChannel ? ` by ${esc(order.paymentChannel)}` : ""}.</p>
${itemsTable(order.items)}
<p><strong>Customer</strong><br/>${addressBlock(order.customer)}<br/>${esc(order.customer?.email || "")}</p>
${order.customer?.notes ? `<p><strong>Delivery note:</strong> ${esc(order.customer.notes)}</p>` : ""}
<p>Next: source the order. When it arrives in Nigeria, confirm the waybill fee with the customer and record it on the order.</p>
${button(url, "Open order in admin")}`
    ),
  };
}

// A deposit has been paid. The rest of the items total is still to pay.
export function customerDepositEmail(order) {
  const url = `${getSiteUrl()}/order/${order.reference}`;
  const deposit = order.depositTotal ?? order.amountPaid;
  return {
    subject: `Deposit received for order ${order.reference}`,
    html: layout(
      "Deposit received",
      `<p>Hello ${firstName(order.customer?.fullName)},</p>
<p>Thank you. We've received your deposit of <strong>${esc(formatNaira(deposit))}</strong> for order <strong>${esc(order.reference)}</strong>, so your items are now reserved.</p>
${itemsTable(order.items)}
<p><strong>Items total:</strong> ${esc(formatNaira(order.subtotal))}<br/><strong>Deposit paid:</strong> ${esc(formatNaira(deposit))}<br/><strong>Balance still to pay:</strong> ${esc(formatNaira(balanceDueOf(order)))}</p>
<p>You can pay the balance in one payment from your order page. Your <strong>waybill fee</strong> can only be paid after the balance on your items is paid in full.</p>
<p style="margin-top:16px;"><strong>Delivering to</strong><br/>${addressBlock(order.customer)}</p>
${button(url, "Pay your balance")}`
    ),
  };
}

export function ownerDepositEmail(order) {
  const url = `${getSiteUrl()}/admin/orders/${order.reference}`;
  const deposit = order.depositTotal ?? order.amountPaid;
  const warning = order.needsAttention
    ? `<p style="background:#fef2f2;border:1px solid #fca5a5;padding:12px;color:#991b1b;"><strong>Needs attention:</strong><br/>${(order.attentionNotes || []).map(esc).join("<br/>")}</p>`
    : "";
  return {
    subject: `New order with deposit ${order.reference} (${formatNaira(deposit)} of ${formatNaira(order.subtotal)})`,
    html: layout(
      "New order with a deposit",
      `${warning}
<p><strong>${esc(order.reference)}</strong>: a deposit of <strong>${esc(formatNaira(deposit))}</strong> has been paid${order.depositPaymentChannel ? ` by ${esc(order.depositPaymentChannel)}` : ""}. The balance of <strong>${esc(formatNaira(balanceDueOf(order)))}</strong> is still to be paid by the customer.</p>
${itemsTable(order.items)}
<p><strong>Customer</strong><br/>${addressBlock(order.customer)}<br/>${esc(order.customer?.email || "")}</p>
${order.customer?.notes ? `<p><strong>Delivery note:</strong> ${esc(order.customer.notes)}</p>` : ""}
<p>You can start sourcing. The waybill fee can't be charged until the customer has paid the balance.</p>
${button(url, "Open order in admin")}`
    ),
  };
}

// The balance has been paid, so the order is now paid in full
export function customerBalanceEmail(order) {
  const url = `${getSiteUrl()}/order/${order.reference}`;
  return {
    subject: `Balance received for order ${order.reference}`,
    html: layout(
      "Balance received",
      `<p>Hello ${firstName(order.customer?.fullName)},</p>
<p>Thank you. We've received the balance for order <strong>${esc(order.reference)}</strong>, so it is now <strong>paid in full</strong> (${esc(formatNaira(order.subtotal))}).</p>
<p><strong>Shipping</strong> is included in the price of your items. When your order arrives in Nigeria, we'll contact you on ${esc(order.customer?.phone)} to confirm your <strong>waybill fee</strong>, which you can pay from your order page.</p>
${button(url, "View your order")}`
    ),
  };
}

export function ownerBalanceEmail(order) {
  const url = `${getSiteUrl()}/admin/orders/${order.reference}`;
  const warning = order.needsAttention
    ? `<p style="background:#fef2f2;border:1px solid #fca5a5;padding:12px;color:#991b1b;"><strong>Needs attention:</strong><br/>${(order.attentionNotes || []).map(esc).join("<br/>")}</p>`
    : "";
  return {
    subject: `Order ${order.reference} is now paid in full (${formatNaira(order.subtotal)})`,
    html: layout(
      "Balance paid",
      `${warning}
<p>The customer has paid the balance on <strong>${esc(order.reference)}</strong>${order.balancePaymentChannel ? ` by ${esc(order.balancePaymentChannel)}` : ""}. The order is now paid in full: <strong>${esc(formatNaira(order.subtotal))}</strong>.</p>
<p>The waybill fee can now be charged once the order arrives in Nigeria.</p>
${button(url, "Open order in admin")}`
    ),
  };
}

/* ---------- bulk requests ---------- */

export function customerBulkReceivedEmail(data) {
  const url = `${getSiteUrl()}/bulk-procurement/request/${data.reference}`;
  return {
    subject: `We received your bulk procurement request ${data.reference}`,
    html: layout(
      "Request received",
      `<p>Hello ${firstName(data.customer?.fullName)},</p>
<p>Thank you. We've received your bulk procurement request <strong>${esc(data.reference)}</strong> and will review it and send you an individual quotation.</p>
<p>You can follow the status of your request here:</p>${button(url, "View your request")}`
    ),
  };
}

export function ownerBulkRequestEmail(data) {
  const url = `${getSiteUrl()}/admin/bulk-requests/${data.reference}`;
  const r = data.request || {};
  const budget =
    r.estimatedBudget == null ? "Not given" : r.currency === "USD" ? formatUsd(r.estimatedBudget) : formatNaira(r.estimatedBudget);
  return {
    subject: `New bulk procurement request ${data.reference}`,
    html: layout(
      "New bulk procurement request",
      `<p><strong>${esc(data.customer?.fullName)}</strong> (${esc(data.customer?.businessName)}) sent a request.</p>
<p>Phone: ${esc(data.customer?.phone)}<br/>Email: ${esc(data.customer?.email)}</p>
<p><strong>Quantity:</strong> ${esc(r.quantity)}<br/><strong>Budget:</strong> ${esc(budget)}<br/><strong>Delivery:</strong> ${esc(r.deliveryLocation)}</p>
<p><strong>What they need</strong><br/>${esc(r.productDescription).replace(/\n/g, "<br/>")}</p>
${r.referenceImageUrl ? `<p><strong>Reference image:</strong> <a href="${esc(r.referenceImageUrl)}">${esc(r.referenceImageUrl)}</a></p>` : ""}
${button(url, "Open request in admin")}`
    ),
  };
}