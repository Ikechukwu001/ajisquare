import { Star } from "lucide-react";
import Container from "@/components/ui/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import FadeIn from "@/components/ui/FadeIn";
import { testimonials } from "@/lib/config/testimonials";

// Returns the grid-span classes for each tile (full class strings so Tailwind can see them)
function getSpan(i, n) {
  // Featured tile
  if (i === 0) {
    if (n === 1) return "col-span-2 md:col-span-12";
    if (n === 2) return "col-span-2 md:col-span-7";
    return "col-span-2 md:col-span-6 md:row-span-2";
  }

  // Mobile: two half-width tiles, then one full-width, repeating
  const pos = (i - 1) % 3;
  const mobile = pos === 2 || (pos === 0 && i === n - 1) ? "col-span-2" : "col-span-1";

  // Desktop
  const others = n - 1;
  let desktop;
  if (n === 2) desktop = "md:col-span-5";
  else if (others >= 4) desktop = i <= 4 ? "md:col-span-3" : "md:col-span-12";
  else if (others === 3) desktop = i <= 2 ? "md:col-span-6" : "md:col-span-12";
  else desktop = "md:col-span-6";

  return `${mobile} ${desktop}`;
}

function Stars({ rating }) {
  return (
    <div className="flex gap-0.5 text-gold" role="img" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: rating }).map((_, n) => (
        <Star key={n} size={14} fill="currentColor" />
      ))}
    </div>
  );
}

export default function Testimonials() {
  // Nothing is shown until real testimonials are added in lib/config/testimonials.js
  const items = testimonials.filter((t) => t?.name && t?.text).slice(0, 6);
  if (items.length === 0) return null;

  return (
    <section
      className="border-y border-border bg-white/60 py-16 md:py-28"
      aria-labelledby="testimonials-heading"
    >
      <Container>
        <SectionHeading title="What our customers say" />

        <div className="mt-8 grid grid-cols-2 gap-3 md:mt-14 md:grid-cols-12 md:gap-5">
          {items.map((t, i) => {
            const rating =
              Number.isInteger(t.rating) && t.rating >= 1 && t.rating <= 5 ? t.rating : null;
            const featured = i === 0;
            const initial = t.name.trim().charAt(0).toUpperCase();

            return (
              <FadeIn key={`${t.name}-${i}`} delay={(i % 3) * 0.05} className={getSpan(i, items.length)}>
                {featured ? (
                  <figure className="group relative flex h-full min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl bg-foreground p-6 text-white md:min-h-[340px] md:p-10">
                    <div
                      aria-hidden
                      className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gold/20 blur-3xl md:h-64 md:w-64"
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute right-6 top-2 select-none font-serif text-8xl leading-none text-white/10 md:text-9xl"
                    >
                      “
                    </span>

                    <div className="relative">{rating && <Stars rating={rating} />}</div>

                    <blockquote
                      className={`relative font-serif text-xl leading-snug md:text-3xl ${rating ? "mt-5" : ""}`}
                    >
                      “{t.text}”
                    </blockquote>

                    <figcaption className="relative mt-8 flex items-center gap-3 text-sm">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 font-medium text-gold">
                        {initial}
                      </span>
                      <span>
                        <span className="block font-medium">{t.name}</span>
                        {t.location && <span className="block text-white/60">{t.location}</span>}
                      </span>
                    </figcaption>
                  </figure>
                ) : (
                  <figure className="flex h-full flex-col rounded-2xl border border-border bg-background p-5 transition-all duration-300 hover:border-gold hover:shadow-lg hover:shadow-gold/10 md:p-6">
                    {rating && <Stars rating={rating} />}
                    <blockquote className={`text-sm leading-6 md:leading-7 ${rating ? "mt-3" : ""}`}>
                      “{t.text}”
                    </blockquote>
                    <figcaption className="mt-auto flex items-center gap-2.5 pt-5 text-sm">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-medium text-gold">
                        {initial}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{t.name}</span>
                        {t.location && (
                          <span className="block truncate text-xs text-muted">{t.location}</span>
                        )}
                      </span>
                    </figcaption>
                  </figure>
                )}
              </FadeIn>
            );
          })}
        </div>
      </Container>
    </section>
  );
}