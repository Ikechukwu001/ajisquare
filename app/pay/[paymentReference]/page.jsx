import { notFound, redirect } from "next/navigation";
import { getTransferForPayment } from "@/lib/server/transfers";
import { GATEWAY } from "@/lib/server/gateway";
import TransferPayment from "@/components/payment/TransferPayment";
import { siteConfig } from "@/lib/config/site";
import { normalizeWhatsAppNumber } from "@/lib/utils/whatsapp";

export const dynamic = "force-dynamic";
export const metadata = { title: "Complete your payment", robots: { index: false, follow: false } };

export default async function PayPage({ params }) {
  if (GATEWAY !== "manual") notFound();
  const { paymentReference } = await params;
  const t = await getTransferForPayment(paymentReference);
  if (!t) notFound();

  // Reported, confirmed, expired or rejected: the order page shows where things stand
  if (t.status !== "awaiting" || t.reportedAt) redirect(`/order/${t.orderReference}`);

  const bank = siteConfig.bankTransfer || {};
  const whatsapp = normalizeWhatsAppNumber(bank.whatsapp || siteConfig.contact.whatsapp);

  return (
    <TransferPayment
      orderReference={t.orderReference}
      paymentReference={t.paymentReference}
      purposeLabel={t.purposeLabel}
      amountKobo={t.amountKobo}
      expiresAt={t.expiresAt}
      serverNow={Date.now()}
      brand={siteConfig.name}
      whatsapp={whatsapp}
      bank={{ bankName: bank.bankName || "", accountName: bank.accountName || "", accountNumber: bank.accountNumber || "" }}
    />
  );
}
