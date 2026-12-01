import Link from "next/link";
import { ChevronDown } from "lucide-react";
import Container from "@/components/ui/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import FadeIn from "@/components/ui/FadeIn";
import { faqs } from "@/lib/config/faq";

export default function FaqSection() {
  if (!faqs.length) return null;

  // Helps Google show these answers in search results. Only the questions shown on the page are included.
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };

  return (
    <section className="py-16" aria-labelledby="faq-heading">
      <Container className="max-w-3xl">
        <SectionHeading title="Frequently asked questions" subtitle="Quick answers about ordering, payment, and delivery." />

        <FadeIn>
          <div className="divide-y divide-border border-y border-border">
            {faqs.map((f) => (
              <details key={f.question} className="group py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left font-medium marker:hidden [&::-webkit-details-marker]:hidden">
                  <span>{f.question}</span>
                  <ChevronDown size={18} className="shrink-0 text-accent transition-transform group-open:rotate-180" />
                </summary>
                <div className="pb-4 pr-8 text-sm leading-7 text-muted">
                  <p>{f.answer}</p>
                  {f.link && (
                    <p className="mt-2">
                      <Link href={f.link.href} className="underline hover:text-accent">
                        {f.link.label}
                      </Link>
                    </p>
                  )}
                </div>
              </details>
            ))}
          </div>
        </FadeIn>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
        />
      </Container>
    </section>
  );
}