import "server-only";
import { siteConfig } from "@/lib/config/site";

const ENDPOINT = "https://api.resend.com/emails";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export function ownerEmails() {
  return (process.env.OWNER_EMAILS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// Never throws. A failed email must never break a payment or an order.
export async function sendEmail({ to, subject, html, idempotencyKey }) {
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!emailConfigured() || recipients.length === 0) return { ok: false, skipped: true };

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: recipients,
        subject,
        html,
        reply_to: siteConfig.contact.email || undefined,
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      console.error("Email send failed:", res.status, body?.message || body?.name || "");
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error("Email send error:", err.message);
    return { ok: false };
  }
}