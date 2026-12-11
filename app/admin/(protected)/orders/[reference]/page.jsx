import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ChevronLeft, MessageCircle, Phone } from "lucide-react";
import Container from "@/components/ui/Container";
import StatusBadge from "@/components/admin/StatusBadge";
import OrderActions from "@/components/admin/OrderActions";
import TransferConfirm from "@/components/admin/TransferConfirm";
import { listOpenTransfers } from "@/lib/server/transfers";
import { requireAdmin } from "@/lib/server/adminAuth";
import { getOrderByReference } from "@/lib/server/orders";
import { formatNaira } from "@/lib/utils/format";
import { amountPaidOf, balanceDueOf, isPartPlan } from "@/lib/utils/orderPayment";
import { DELIVERY_FEE_LABELS, FULFILLMENT_LABELS, PAYMENT_LABELS, feeTone, fulfillmentTone, paymentTone } from "@/lib/utils/orderStatus";
import { whatsappLink } from "@/lib/utils/whatsapp";

export const metadata = { title: "Order", robots: { index: false, follow: false } };

function formatWhen(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
}

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted">{label}</dt>
      <dd className="mt-1 whitespace-pre-line break-words text-sm">{children}</dd>
    </div>
  );
}

const pillClass = "inline-flex items-center gap-1.5 border border-border bg-white px-3 py-2 text-sm hover:border-foreground";

export default async function AdminOrderPage({ params }) {
  await requireAdmin();
  const { reference } = await params;
  const order = await getOrderByReference(reference);
  if (!order) notFound();

  const { customer = {}, items = [] } = order;
  const transfers = (await listOpenTransfers(order.reference)).map((t) => ({
    paymentReference: t.paymentReference,
    purposeLabel: t.purposeLabel,
    amountLabel: formatNaira(t.amountKobo / 100),
    createdLabel: formatWhen(t.createdAt),
    reportedLabel: t.reportedAt ? formatWhen(t.reportedAt) : "",
    expiresLabel: t.expiresAt ? formatWhen(t.expiresAt) : "",
    senderName: t.senderName,
  }));
  const paymentStatus = order.paymentStatus || "pending";
  const fulfillmentStatus = order.fulfillmentStatus || "pending";
  const feeStatus = order.deliveryFeeStatus || "to_be_confirmed";
  const partPlan = isPartPlan(order) && Number(order.depositTotal) > 0;
  const amountPaid = amountPaidOf(order);
  const balanceDue = balanceDueOf(order);

  // OrderActions gets the order with the paid-so-far amount worked out
  const actionOrder = { ...order, amountPaid, paymentStatus, fulfillmentStatus };

  const chatLink = customer.phone
    ? whatsappLink(customer.phone, `Hello ${customer.fullName}, this is about your order ${order.reference}.`)
    : null;

  return (
    <Container className="max-w-5xl py-10">
      <Link href="/admin/orders" className="inline-flex items-center gap-1 text-sm text-muted hover:text-accent">
        <ChevronLeft size={16} /> All orders
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl">Order {order.reference}</h1>
          <p className="mt-1 text-sm text-muted">Placed {formatWhen(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone={paymentTone(paymentStatus)}>{PAYMENT_LABELS[paymentStatus] || paymentStatus}</StatusBadge>
          <StatusBadge tone={fulfillmentTone(fulfillmentStatus)}>{FULFILLMENT_LABELS[fulfillmentStatus]}</StatusBadge>
          <StatusBadge tone={feeTone(feeStatus)}>Waybill: {DELIVERY_FEE_LABELS[feeStatus] || feeStatus}</StatusBadge>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <section>
            <h2 className="font-serif text-xl">Items</h2>
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {items.map((item, i) => {
                const src = item.image || "/products/placeholder.svg";
                return (
                  <li key={`${item.productId}-${i}`} className="flex gap-4 py-4">
                    <div className="relative h-20 w-16 shrink-0 overflow-hidden bg-border/40">
                      <Image src={src} alt={item.name} fill sizes="64px" unoptimized={src.endsWith(".svg")} className="object-cover" />
                    </div>
                    <div className="flex min-w-0 flex-1 justify-between gap-3">
                      <div>
                        <p className="font-medium">{item.name}</p>
                        {(item.size || item.color) && (
                          <p className="text-sm text-muted">
                            {[item.size && `Size: ${item.size}`, item.color && `Color: ${item.color}`].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        {item.availabilityType === "preorder" && <p className="text-xs text-accent">Pre-order</p>}
                        <p className="text-sm text-muted">
                          {formatNaira(item.price)} × {item.quantity}
                        </p>
                      </div>
                      <p className="shrink-0 font-medium">{formatNaira(item.lineTotal)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-xl">Payment</h2>
            <dl className="mt-3 space-y-2 border-b border-border pb-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Items total</dt>
                <dd className="font-medium">{formatNaira(order.subtotal)}</dd>
              </div>
              {partPlan && (
                <div className="flex justify-between">
                  <dt className="text-muted">Plan</dt>
                  <dd>Part payment (deposit {formatNaira(order.depositTotal)})</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">Paid so far</dt>
                <dd className="font-medium">{formatNaira(amountPaid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Balance due</dt>
                <dd className="font-medium">{formatNaira(balanceDue)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Waybill fee</dt>
                <dd>
                  {order.deliveryFee != null ? formatNaira(order.deliveryFee) : "Not set"} ({DELIVERY_FEE_LABELS[feeStatus] || feeStatus})
                </dd>
              </div>
            </dl>

            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              {order.depositPaystackReference && (
                <Detail label="Deposit payment">
                  {formatNaira(order.depositTotal)} on {formatWhen(order.depositPaidAt)}
                  {"\n"}Gateway ref: {order.depositPaystackReference}
                </Detail>
              )}
              {order.balancePaystackReference && (
                <Detail label="Balance payment">
                  {formatWhen(order.balancePaidAt)}
                  {"\n"}Gateway ref: {order.balancePaystackReference}
                </Detail>
              )}
              {order.paystackReference && (
                <Detail label={partPlan ? "Full payment" : "Items payment"}>
                  {formatWhen(order.fullyPaidAt || order.paidAt)}
                  {"\n"}Gateway ref: {order.paystackReference}
                  {order.paymentChannel ? `\nChannel: ${order.paymentChannel}` : ""}
                </Detail>
              )}
              {order.shippingPaystackReference && (
                <Detail label="Waybill fee payment">
                  {formatWhen(order.deliveryFeePaidAt)}
                  {"\n"}Gateway ref: {order.shippingPaystackReference}
                </Detail>
              )}
            </dl>
          </section>

          <section className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="font-serif text-xl">Customer</h2>
              <p className="mt-2 text-sm">{customer.fullName}</p>
              {customer.email && <p className="text-sm text-muted">{customer.email}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {customer.phone && (
                  <a href={`tel:${customer.phone}`} className={pillClass}>
                    <Phone size={14} /> {customer.phone}
                  </a>
                )}
                {chatLink && (
                  <a href={chatLink} target="_blank" rel="noopener noreferrer" className={pillClass}>
                    <MessageCircle size={14} /> WhatsApp
                  </a>
                )}
              </div>
            </div>
            <div>
              <h2 className="font-serif text-xl">Delivery address</h2>
              <p className="mt-2 text-sm">{customer.address}</p>
              <p className="text-sm text-muted">
                {customer.city}, {customer.state}
              </p>
              {customer.notes && <p className="mt-2 text-sm text-muted">Note: {customer.notes}</p>}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <TransferConfirm orderReference={order.reference} transfers={transfers} />
          <OrderActions order={actionOrder} />
        </aside>
      </div>
    </Container>
  );
}
