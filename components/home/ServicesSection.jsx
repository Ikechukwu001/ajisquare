import Link from "next/link";
import { ArrowUpRight, Boxes, ShoppingBag } from "lucide-react";
import Container from "@/components/ui/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import FadeIn from "@/components/ui/FadeIn";

const services = [
  {
    title: "Shop selected products",
    text: "Browse our carefully selected product catalogue, curated for quality and value.",
    href: "/marketplace",
    cta: "Shop now",
    Icon: ShoppingBag,
    number: "01",
  },
  {
    title: "Bulk procurement",
    text: "Procurement support for businesses buying in larger quantities, with sourcing handled end to end.",
    href: "/bulk-procurement",
    cta: "Learn more",
    Icon: Boxes,
    number: "02",
  },
];

export default function ServicesSection() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white to-neutral-50 py-20 md:py-28">
      {/* soft decorative glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-gold/10 blur-3xl"
      />

      <Container>
        <div className="relative">
          <SectionHeading title="Our services" />
        </div>

        <div className="relative mt-10 grid gap-6 md:mt-14 md:grid-cols-2 md:gap-8">
          {services.map(({ title, text, href, cta, Icon, number }, i) => (
            <FadeIn key={title} delay={i * 0.08}>
              <Link
                href={href}
                className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-white p-8 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-gold hover:shadow-xl hover:shadow-gold/10 md:p-10"
              >
                {/* top accent line that grows on hover */}
                <span className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gold transition-transform duration-500 group-hover:scale-x-100" />

                {/* big faded number */}
                <span className="pointer-events-none absolute right-6 top-4 select-none font-serif text-7xl font-bold text-foreground/5 transition-colors duration-300 group-hover:text-gold/20">
                  {number}
                </span>

                <span className="relative flex h-14 w-14 items-center justify-center rounded-xl bg-foreground text-gold shadow-md transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3">
                  <Icon size={24} />
                </span>

                <h3 className="mt-6 font-serif text-2xl uppercase tracking-wide md:text-3xl">
                  {title}
                </h3>
                <p className="mt-3 max-w-md leading-relaxed text-muted">{text}</p>

                <div className="mt-auto pt-8">
                  <span className="inline-flex items-center gap-2 border-b border-transparent pb-1 text-sm font-medium uppercase tracking-wider text-accent transition-colors group-hover:border-accent">
                    {cta}
                    <ArrowUpRight
                      size={16}
                      className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    />
                  </span>
                </div>
              </Link>
            </FadeIn>
          ))}
        </div>
      </Container>
    </section>
  );
}