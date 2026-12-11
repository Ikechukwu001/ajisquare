import { Check, Clock } from "lucide-react";

// Phase 1 of the order page: the customer has paid and we are confirming it. Calm, slow movement only.
export default function PaymentProcessing({ amountLabel, reportedLabel, whatsappHref }) {
  return (
    <section role="status" className="mt-8 overflow-hidden border border-blue-200 bg-white">
      <style>{`
        @keyframes aj-ring { 0% { transform: scale(.7); opacity: .55 } 100% { transform: scale(1.7); opacity: 0 } }
        @keyframes aj-bar { 0% { transform: translateX(-100%) } 100% { transform: translateX(260%) } }
        @keyframes aj-dot { 0%, 80%, 100% { opacity: .25 } 40% { opacity: 1 } }
        .aj-ring { animation: aj-ring 3.2s ease-out infinite }
        .aj-bar { animation: aj-bar 2.8s ease-in-out infinite }
        .aj-dot { animation: aj-dot 1.6s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .aj-ring, .aj-bar, .aj-dot { animation: none } }
      `}</style>
      <div className="bg-blue-50 px-6 py-10 text-center">
        <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
          <span className="aj-ring absolute inset-0 rounded-full bg-blue-300" />
          <span className="aj-ring absolute inset-0 rounded-full bg-blue-300" style={{ animationDelay: "1.6s" }} />
          <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-white">
            <Clock size={28} />
          </span>
        </div>
        <h2 className="mt-6 font-serif text-2xl text-blue-950">Your payment has been sent</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-blue-900">
          Thank you. We're confirming {amountLabel ? <strong>{amountLabel}</strong> : "your payment"} with our bank
          now. There's nothing else you need to do. Relax, this page will update by itself.
        </p>
        <div className="mx-auto mt-6 h-1.5 max-w-xs overflow-hidden rounded-full bg-blue-200">
          <div className="aj-bar h-full w-2/5 rounded-full bg-blue-600" />
        </div>
        <p className="mt-3 text-xs text-blue-900/80">
          Processing
          <span className="aj-dot">.</span>
          <span className="aj-dot" style={{ animationDelay: ".25s" }}>.</span>
          <span className="aj-dot" style={{ animationDelay: ".5s" }}>.</span>
        </p>
      </div>
      <ol className="space-y-3 px-6 py-6 text-sm">
        <li className="flex items-center gap-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-green-600 text-white"><Check size={14} /></span>
          <span>Payment sent{reportedLabel ? ` on ${reportedLabel}` : ""}</span>
        </li>
        <li className="flex items-center gap-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-blue-600">
            <span className="aj-dot h-2 w-2 rounded-full bg-blue-600" />
          </span>
          <span className="font-medium">Our team is confirming it</span>
        </li>
        <li className="flex items-center gap-3 text-muted">
          <span className="h-6 w-6 rounded-full border-2 border-border" />
          <span>Payment received, order confirmed</span>
        </li>
      </ol>
      {whatsappHref && (
        <div className="border-t border-border px-6 py-4 text-sm">
          <p className="text-muted">Haven't sent your receipt yet? Send it on WhatsApp to speed things up.</p>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block border border-foreground px-5 py-2.5 text-xs uppercase tracking-wider hover:bg-foreground hover:text-white"
          >
            Send receipt on WhatsApp
          </a>
        </div>
      )}
    </section>
  );
}
