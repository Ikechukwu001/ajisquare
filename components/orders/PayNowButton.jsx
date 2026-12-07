"use client";

import { useState } from "react";
import { Loader2, Lock } from "lucide-react";

const BUTTON_TEXT = {
  items: (total) => `Pay ${total} now`,
  deposit: (total) => `Pay deposit ${total}`,
  balance: (total) => `Pay balance ${total}`,
  shipping: (total) => `Pay waybill fee ${total}`,
};

// purpose: "items" (pay for everything at once), "deposit" (pay the deposit), "balance" (pay what is left
// after the deposit) or "shipping" (pay the waybill fee)
// outline: a quieter look for a second, alternative payment button
export default function PayNowButton({ reference, totalLabel, purpose = "items", outline = false, label, showNote = true }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [issues, setIssues] = useState([]);

  async function handlePay() {
    if (loading) return;
    setLoading(true);
    setError("");
    setIssues([]);

    try {
      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, purpose }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.authorizationUrl) {
        window.location.assign(data.authorizationUrl);
        return; // keep the button disabled while redirecting
      }

      setError(data.error || "We couldn't start the payment. Please try again.");
      setIssues(data.issues || []);
    } catch {
      setError("Network problem. Check your connection and try again.");
    }
    setLoading(false);
  }

  return (
    <div>
      <button
        type="button"
        onClick={handlePay}
        disabled={loading}
        className={`flex w-full items-center justify-center gap-2 px-8 py-4 text-sm uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${
          outline
            ? "border border-foreground hover:bg-foreground hover:text-white"
            : "bg-foreground text-white hover:bg-accent"
        }`}
      >
        {loading ? (
          <>
            <Loader2 size={18} className="animate-spin" /> Taking you to payment...
          </>
        ) : (
          <>
            <Lock size={16} /> {label || (BUTTON_TEXT[purpose] || BUTTON_TEXT.items)(totalLabel)}
          </>
        )}
      </button>

      {showNote && (
        <p className="mt-3 text-xs text-muted">
          You'll be taken to Paystack to pay securely in Naira. We never see your card details.
        </p>
      )}

      {error && (
        <div role="alert" className="mt-4 border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          <p className="font-medium">{error}</p>
          {issues.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {issues.map((msg) => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}