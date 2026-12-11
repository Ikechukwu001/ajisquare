"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import StatusBadge from "@/components/admin/StatusBadge";
import { formatNaira } from "@/lib/utils/format";
import {
  DELIVERY_FEE_LABELS,
  FULFILLMENT_LABELS,
  FULFILLMENT_STATUSES,
  feeTone,
} from "@/lib/utils/orderStatus";

// Same rules the server enforces: sourcing can start once the deposit is in,
// anything that sends the goods on needs the items paid in full
const DEPOSIT_OK_STATUSES = ["processing"];
const FULLY_PAID_ONLY_STATUSES = ["ready_for_delivery", "shipped", "delivered"];

async function patchOrder(reference, body) {
  const res = await fetch(`/api/admin/orders/${reference}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const firstFieldError = data.fieldErrors && Object.values(data.fieldErrors)[0];
    throw new Error(data.error || firstFieldError || "Something went wrong.");
  }
}

const inputClass =
  "w-full border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-foreground";
const primaryButton =
  "bg-foreground px-5 py-2.5 text-sm uppercase tracking-wider text-white hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50";

function AttentionPanel({ order }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!order.needsAttention) return null;

  async function resolve() {
    setBusy(true);
    setError("");
    try {
      await patchOrder(order.reference, { type: "attention" });
      router.refresh();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <section className="border border-red-300 bg-red-50 p-5">
      <h2 className="font-serif text-xl text-red-800">Needs attention</h2>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-red-800">
        {(order.attentionNotes || []).map((note) => (
          <li key={note}>{note}</li>
        ))}
        {(order.attentionNotes || []).length === 0 && <li>This order was flagged for review.</li>}
      </ul>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <button
        type="button"
        onClick={resolve}
        disabled={busy}
        className="mt-4 border border-red-700 px-5 py-2 text-sm text-red-800 hover:bg-red-700 hover:text-white disabled:opacity-50"
      >
        {busy ? "Saving..." : "Mark as handled"}
      </button>
    </section>
  );
}

function FulfillmentPanel({ order }) {
  const router = useRouter();
  const current = order.fulfillmentStatus || "pending";
  const [status, setStatus] = useState(current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fullyPaid = order.paymentStatus === "success";
  const paid = fullyPaid || order.paymentStatus === "partial"; // at least the deposit is in
  const needsFullPayment = !fullyPaid && FULLY_PAID_ONLY_STATUSES.includes(status);
  const needsAnyPayment = !paid && DEPOSIT_OK_STATUSES.includes(status);
  const blocked = needsFullPayment || needsAnyPayment;

  async function save() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await patchOrder(order.reference, { type: "fulfillment", status });
      setMessage("Status updated.");
      router.refresh();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <section className="border border-border bg-white p-5">
      <h2 className="font-serif text-xl">Delivery status</h2>

      <label htmlFor="fulfillment" className="mt-4 mb-1.5 block text-sm font-medium">Update status</label>
      <select
        id="fulfillment"
        value={status}
        onChange={(e) => { setStatus(e.target.value); setMessage(""); setError(""); }}
        className={inputClass}
      >
        {FULFILLMENT_STATUSES.map((value) => (
          <option key={value} value={value}>{FULFILLMENT_LABELS[value]}</option>
        ))}
      </select>

      {blocked && (
        <p role="note" className="mt-3 border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
          {paid
            ? "Only the deposit has been paid. The customer must pay the balance before the order can be moved to this status."
            : "This order hasn't been paid for, so it can't be moved to this status yet."}
        </p>
      )}

      {status === "cancelled" && current !== "cancelled" && paid && (
        <p role="note" className="mt-3 border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
          {order.stockDeducted
            ? "Cancelling returns the items to stock. "
            : ""}
          This site doesn't send refunds: refund the customer from your payment gateway's dashboard or your bank
          {fullyPaid ? "" : ` (${formatNaira(order.amountPaid)} has been paid so far)`}. An order that has been paid
          for, even just the deposit, can't be reopened once it is cancelled.
        </p>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="mt-3 text-sm text-green-700">{message}</p>}

      <button type="button" onClick={save} disabled={busy || blocked || status === current} className={`mt-4 ${primaryButton}`}>
        {busy ? "Saving..." : "Save status"}
      </button>
    </section>
  );
}

function ShippingFeePanel({ order }) {
  const router = useRouter();
  const status = order.deliveryFeeStatus || "to_be_confirmed";
  const [amount, setAmount] = useState(order.deliveryFee != null ? String(order.deliveryFee) : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function run(body, success) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await patchOrder(order.reference, { type: "delivery_fee", ...body });
      setMessage(success);
      router.refresh();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <section className="border border-border bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-xl">Waybill fee</h2>
        <StatusBadge tone={feeTone(status)}>{DELIVERY_FEE_LABELS[status] || status}</StatusBadge>
      </div>

      {order.paymentStatus === "partial" && (
        <p role="note" className="mt-4 border border-blue-300 bg-blue-50 p-3 text-sm text-blue-900">
          Locked: the customer has only paid a deposit ({formatNaira(order.amountPaid)} of {formatNaira(order.subtotal)}).
          The waybill fee can't be collected until they pay the balance of{" "}
          {formatNaira(Math.max(0, order.subtotal - order.amountPaid))}.
        </p>
      )}
      {status === "awaiting_payment" && (
        <p role="note" className="mt-4 border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>{formatNaira(order.deliveryFee)}</strong> waybill fee still to collect from the customer.
          {order.paymentStatus === "success"
            ? " They can pay it online from their order page."
            : " They can pay it online once their items are paid in full."}
        </p>
      )}
      {status === "paid" && (
        <p className="mt-4 text-sm text-green-700">Waybill fee of {formatNaira(order.deliveryFee)} has been collected.</p>
      )}
      {status === "waived" && <p className="mt-4 text-sm text-muted">No waybill fee for this order.</p>}
      {status === "to_be_confirmed" && (
        <p className="mt-4 text-sm text-muted">
          When the order arrives in Nigeria, contact the customer, agree the waybill fee for their location, then
          record it here. They'll be able to pay it online.
        </p>
      )}

      {status !== "paid" && (
        <div className="mt-4">
          <label htmlFor="deliveryFee" className="mb-1.5 block text-sm font-medium">Waybill fee (₦)</label>
          <input
            id="deliveryFee"
            type="text"
            inputMode="numeric"
            placeholder="e.g. 3500"
            value={amount}
            onChange={(e) => { setAmount(e.target.value); setMessage(""); setError(""); }}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-muted">Enter 0 if there is no waybill fee.</p>
          <button
            type="button"
            disabled={busy || amount.trim() === ""}
            onClick={() => run({ action: "set", amount }, "Waybill fee saved.")}
            className={`mt-3 ${primaryButton}`}
          >
            {busy ? "Saving..." : "Save waybill fee"}
          </button>
        </div>
      )}

      {status === "awaiting_payment" && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-xs text-muted">Collected it another way (cash or a direct transfer)?</p>
          <button
            type="button"
            disabled={busy || order.paymentStatus !== "success"}
            onClick={() => run({ action: "mark_paid" }, "Waybill fee marked as paid.")}
            className="mt-2 border border-foreground px-5 py-2.5 text-sm uppercase tracking-wider hover:bg-foreground hover:text-white disabled:opacity-50"
          >
            Mark fee as paid
          </button>
        </div>
      )}

      {status === "paid" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run({ action: "undo_paid" }, "Waybill fee set back to awaiting payment.")}
          className="mt-4 text-sm text-muted underline hover:text-accent disabled:opacity-50"
        >
          Undo "paid"
        </button>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="mt-3 text-sm text-green-700">{message}</p>}
    </section>
  );
}

export default function OrderActions({ order }) {
  return (
    <div className="space-y-6">
      <AttentionPanel order={order} />
      <FulfillmentPanel order={order} />
      <ShippingFeePanel order={order} />
    </div>
  );
}