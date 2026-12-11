"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Copy, Loader2, Lock, ShieldCheck } from "lucide-react";
import { formatNaira } from "@/lib/utils/format";

function CopyButton({ value, label }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      /* the value is visible, they can copy it by hand */
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="inline-flex items-center gap-1.5 border border-border bg-white px-3 py-1.5 text-xs uppercase tracking-wider hover:border-foreground"
    >
      {done ? <Check size={14} className="text-green-700" /> : <Copy size={14} />}
      {done ? "Copied" : "Copy"}
    </button>
  );
}

function Row({ label, value, big = false, copy = true, highlight = false }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5 ${highlight ? "bg-amber-50" : ""}`}>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-[0.18em] text-muted">{label}</p>
        <p className={`mt-1 break-all font-serif ${big ? "text-2xl tracking-wider sm:text-3xl" : "text-lg sm:text-xl"}`}>{value}</p>
      </div>
      {copy && <CopyButton value={String(value).replace(/[₦,]/g, "")} label={label} />}
    </div>
  );
}

export default function TransferPayment({
  orderReference,
  paymentReference,
  purposeLabel,
  amountKobo,
  expiresAt,
  serverNow,
  brand,
  whatsapp,
  bank,
}) {
  const router = useRouter();
  // Use the server's clock so a wrong clock on the phone can't shorten or lengthen the time
  const offset = useRef(serverNow - Date.now());
  const [left, setLeft] = useState(() => Math.max(0, expiresAt - serverNow));
  const [phase, setPhase] = useState("paying"); // paying | confirm | sending | expired
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const finished = useRef(false);

  const expire = useCallback(async () => {
    if (finished.current) return;
    finished.current = true;
    setPhase("expired");
    try {
      await fetch("/api/payments/transfer-expired", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentReference }),
      });
    } catch {
      /* the server closes it the next time the order is opened */
    }
    setTimeout(() => router.replace(`/order/${orderReference}`), 2500);
  }, [paymentReference, orderReference, router]);

  useEffect(() => {
    if (phase === "sending" || phase === "expired") return undefined;
    const tick = () => {
      const remaining = Math.max(0, expiresAt - (Date.now() + offset.current));
      setLeft(remaining);
      if (remaining <= 0) expire();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt, expire, phase]);

  const mins = String(Math.floor(left / 60000)).padStart(2, "0");
  const secs = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");
  const urgent = left <= 5 * 60 * 1000;
  const amountText = formatNaira(amountKobo / 100);
  const hasBank = Boolean(bank.accountNumber);

  async function iHavePaid() {
    setError("");
    setPhase("sending");
    finished.current = true; // the timer no longer applies once they report paying
    // Open WhatsApp straight from the click so the browser allows it, then fill it in after the report is saved
    const popup = window.open("about:blank", "_blank");
    try {
      const res = await fetch("/api/payments/transfer-reported", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: orderReference, paymentReference, senderName: name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");

      const text =
        `Hello ${brand}, I have made a bank transfer.\n\n` +
        `Order code: ${orderReference}\n` +
        `Amount: ${amountText}\n` +
        `For: ${purposeLabel}\n` +
        `Narration used: ${paymentReference}\n` +
        (name.trim() ? `Account name I paid from: ${name.trim()}\n` : "") +
        `\nMy payment receipt is attached.`;
      if (popup && whatsapp) popup.location.href = `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`;
      else if (popup) popup.close();
      router.replace(`/order/${orderReference}`);
    } catch (err) {
      if (popup) popup.close();
      finished.current = false;
      setError(err.message);
      setPhase("confirm");
    }
  }

  if (phase === "expired") {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-6 text-center">
        <Clock size={44} className="text-accent" />
        <h1 className="mt-5 font-serif text-3xl">Time is up</h1>
        <p className="mt-3 text-muted">
          We didn't receive a payment report in time, so this order has been cancelled. Taking you back now. You can
          place the order again whenever you're ready.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <div className="flex items-center justify-between text-xs uppercase tracking-[0.2em] text-muted">
        <span className="inline-flex items-center gap-2"><Lock size={14} /> {brand} secure payment</span>
        <span>Order {orderReference}</span>
      </div>

      {/* Timer */}
      <section
        aria-live="off"
        className={`mt-5 flex items-center justify-between gap-4 border p-5 ${
          urgent ? "border-red-300 bg-red-50 text-red-900" : "border-gold bg-white"
        }`}
      >
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em]">Time left to pay</p>
          <p className="mt-1 text-sm">
            {urgent ? "Hurry, this order will be cancelled when the time runs out." : "Please complete your transfer before the time runs out."}
          </p>
        </div>
        <p className="font-serif text-4xl tabular-nums tracking-wider sm:text-5xl" role="timer">
          {mins}:{secs}
        </p>
      </section>

      <h1 className="mt-8 font-serif text-3xl sm:text-4xl">Pay {amountText}</h1>
      <p className="mt-2 text-muted">{purposeLabel}. Transfer the exact amount to the account below.</p>

      {/* Account details */}
      <section className="mt-6 divide-y divide-border border border-border bg-white">
        <Row label="Amount to transfer" value={amountText} big />
        {hasBank ? (
          <>
            <Row label="Bank" value={bank.bankName} copy={false} />
            <Row label="Account number" value={bank.accountNumber} big />
            <Row label="Account name" value={bank.accountName} copy={false} />
          </>
        ) : (
          <div className="px-5 py-4 text-sm text-muted">
            Our account details are being set up. Please message us on WhatsApp and we'll send them to you.
          </div>
        )}
        <Row label="Description / narration (very important)" value={paymentReference} copy highlight />
      </section>

      <p className="mt-3 border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Put the description exactly as shown above</strong> in the "narration", "remark" or "description" box of
        your banking app. This is how we match your payment to your order.
      </p>

      {/* Steps */}
      <ol className="mt-8 space-y-4">
        {[
          ["Open your banking app", `Choose "Transfer" and enter the account number above.`],
          ["Enter the exact amount and the description", `Amount ${amountText}. Description ${paymentReference}.`],
          ["Send the money, then come back here", `Press "I have paid" below. Keep your receipt, you'll send it to us on WhatsApp.`],
        ].map(([title, text], i) => (
          <li key={title} className="flex gap-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-foreground text-sm text-white">{i + 1}</span>
            <div>
              <p className="font-medium">{title}</p>
              <p className="text-sm text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>

      {/* I have paid */}
      <section className="mt-10 border-t border-border pt-8">
        {phase === "paying" && (
          <button
            type="button"
            onClick={() => setPhase("confirm")}
            className="w-full bg-foreground px-8 py-5 text-sm uppercase tracking-[0.18em] text-white hover:bg-accent"
          >
            I have paid
          </button>
        )}

        {(phase === "confirm" || phase === "sending") && (
          <div className="border border-foreground bg-white p-5">
            <p className="font-serif text-xl">Have you sent {amountText}?</p>
            <p className="mt-2 text-sm text-muted">
              Only continue once the money has left your account. We'll open WhatsApp so you can send your receipt to
              our customer care.
            </p>
            <label htmlFor="senderName" className="mt-4 block text-xs uppercase tracking-wider text-muted">
              Name on the account you paid from (optional)
            </label>
            <input
              id="senderName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              disabled={phase === "sending"}
              className="mt-1 w-full border border-border bg-white px-3 py-3 text-sm outline-none focus:border-foreground"
            />
            {error && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={iHavePaid}
                disabled={phase === "sending"}
                className="flex items-center justify-center gap-2 bg-foreground px-8 py-4 text-sm uppercase tracking-wider text-white hover:bg-accent disabled:opacity-60"
              >
                {phase === "sending" ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                {phase === "sending" ? "Sending..." : "Yes, I have paid"}
              </button>
              <button
                type="button"
                onClick={() => setPhase("paying")}
                disabled={phase === "sending"}
                className="border border-border px-8 py-4 text-sm uppercase tracking-wider hover:border-foreground disabled:opacity-60"
              >
                Not yet
              </button>
            </div>
          </div>
        )}
      </section>

      <p className="mt-8 text-center text-xs text-muted">
        Need help? Message our customer care on WhatsApp with your order code {orderReference}.
      </p>
    </main>
  );
}
