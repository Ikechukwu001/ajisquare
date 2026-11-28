import { BadgeCheck, Boxes, Globe, ShoppingCart } from "lucide-react";
import Container from "@/components/ui/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import FadeIn from "@/components/ui/FadeIn";
import { siteConfig } from "@/lib/config/site";

const tile =
  "group h-full rounded-2xl border border-border bg-background transition-all duration-300 hover:border-gold hover:shadow-lg hover:shadow-gold/10";
const iconBox =
  "flex shrink-0 items-center justify-center rounded-xl bg-foreground text-gold";

export default function WhyChoose() {
  return (
    <section className="border-y border-border bg-white/60 py-16 md:py-28">
      <Container>
        <SectionHeading title={`Why choose ${siteConfig.name}?`} />

        <div className="mt-8 grid grid-cols-2 gap-3 md:mt-14 md:grid-cols-12 md:gap-5">
          {/* Hero tile: full width on mobile, left half (2 rows) on desktop */}
          <FadeIn className="col-span-2 md:col-span-6 md:row-span-2">
            <div className="group relative flex h-full min-h-[230px] flex-col justify-between overflow-hidden rounded-2xl bg-foreground p-6 text-white md:min-h-[320px] md:p-10">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gold/20 blur-3xl transition-opacity duration-500 group-hover:opacity-80 md:h-64 md:w-64"
              />
              <span className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-gold md:h-12 md:w-12">
                <Globe size={22} />
              </span>
              <div className="relative mt-10">
                <h3 className="font-serif text-2xl leading-tight md:text-4xl">
                  Access to international markets.
                </h3>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/60 md:mt-3">
                  Source quality products from trusted suppliers around the world, without the hassle.
                </p>
              </div>
            </div>
          </FadeIn>

          {/* Wide tile: full width on mobile, top right on desktop */}
          <FadeIn delay={0.05} className="col-span-2 md:col-span-6">
            <div className={`${tile} flex items-center gap-4 p-5 md:gap-5 md:p-6`}>
              <span className={`${iconBox} h-11 w-11 md:h-12 md:w-12`}>
                <BadgeCheck size={22} />
              </span>
              <div>
                <h3 className="font-medium">Carefully selected products</h3>
                <p className="mt-1 text-sm text-muted">
                  Every item is vetted for quality and value.
                </p>
              </div>
            </div>
          </FadeIn>

          {/* Two small tiles: side by side on both mobile and desktop */}
          <FadeIn delay={0.1} className="col-span-1 md:col-span-3">
            <div className={`${tile} flex flex-col justify-between gap-6 p-5 md:p-6`}>
              <span className={`${iconBox} h-10 w-10 md:h-11 md:w-11`}>
                <ShoppingCart size={20} />
              </span>
              <h3 className="text-sm font-medium md:text-base">Convenient ordering</h3>
            </div>
          </FadeIn>

          <FadeIn delay={0.15} className="col-span-1 md:col-span-3">
            <div className={`${tile} flex flex-col justify-between gap-6 p-5 md:p-6`}>
              <span className={`${iconBox} h-10 w-10 md:h-11 md:w-11`}>
                <Boxes size={20} />
              </span>
              <h3 className="text-sm font-medium md:text-base">Bulk purchasing support</h3>
            </div>
          </FadeIn>
        </div>
      </Container>
    </section>
  );
}