"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function TransferConfirm({ orderReference, transfers }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  if (!transfers.length) return null;

  async function act(type, paymentReference, question) {
    if (!window.confirm(question)) return;
    setBusy(paymentReference);
    setError("");
    try {
      const res = await fetch(`/api/admin/orders/${orderReference}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, paymentReference }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong.");
      router.refresh();
    } catch (err) {
      setError(err.message);
    }
    setBusy("");
  }

  return (
    <section className="border border-gold bg-white p-5">
      <h2 className="font-serif text-xl">Bank transfers waiting</h2>
      <p className="mt-1 text-xs text-muted">
        Check your bank app. Press Confirm only when the money is in. The customer's narration shows the reference.
      </p>
      <ul className="mt-3 space-y-3">
        {transfers.map((t) => (
          <li key={t.paymentReference} className="border border-border p-3 text-sm">
            <p className="font-medium">
              {t.purposeLabel}: {t.amountLabel}
            </p>
            <p className="break-all text-xs text-muted">{t.paymentReference}</p>
            <p className="text-xs text-muted">Started {t.createdLabel}</p>
            {!t.reportedLabel && t.expiresLabel ? (
              <p className="text-xs text-muted">Customer is still on the payment page. Closes at {t.expiresLabel}.</p>
            ) : null}
            {t.reportedLabel ? (
              <p className="mt-1 border border-blue-300 bg-blue-50 px-2 py-1 text-xs text-blue-900">
                Customer says they paid ({t.reportedLabel}){t.senderName ? ` from "${t.senderName}"` : ""}. Awaiting your verification.
              </p>
            ) : null}
            <button
              type="button"
              disabled={busy === t.paymentReference}
              onClick={() => act("confirm_transfer", t.paymentReference, "Confirm that this exact amount is in your bank account?")}
              className="mt-2 bg-foreground px-4 py-2 text-xs uppercase tracking-wider text-white hover:bg-accent disabled:opacity-50"
            >
              {busy === t.paymentReference ? "Please wait..." : "Confirm money received"}
            </button>
            {t.reportedLabel ? (
              <button
                type="button"
                disabled={busy === t.paymentReference}
                onClick={() =>
                  act(
                    "reject_transfer",
                    t.paymentReference,
                    "Money not found? The customer's page goes back to unpaid so they can try again."
                  )
                }
                className="ml-2 mt-2 border border-border px-4 py-2 text-xs uppercase tracking-wider hover:border-foreground disabled:opacity-50"
              >
                I didn't receive it
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
