// Dining, Packages, FAQ, Reviews and Policies pages of the resort site.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Coffee, Sailboat, UtensilsCrossed, BellRing } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Reveal } from "@/components/reveal";
import { ReviewsSection } from "@/components/reviews";
import { SectionHeading } from "@/components/resort-site";
import { PageHero } from "@/components/content-pages";
import {
  DiningSection,
  FacilitiesSection,
  FinalCta,
  PackagesSection,
} from "@/components/home-sections";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/room-booking";
import { heroSlides, packageIncludes } from "@/lib/resort-content";
import { homeFaqs, useSiteContent } from "@/lib/site-content";

const wrap = "mx-auto max-w-[1180px]";
const pad = "px-6 py-16 sm:px-8 sm:py-24 lg:py-28";
const goldButton =
  "h-11 rounded-none bg-resort-gold px-6 text-[13px] font-medium text-resort-wood transition-colors hover:bg-primary hover:text-primary-foreground";

/* ---------------- Dining ---------------- */

type MenuRow = {
  id: string;
  category: string;
  name: string;
  description: string;
  price_cents: number;
};

const menuSections = [
  { key: "food", label: "Food", Icon: UtensilsCrossed },
  { key: "drinks", label: "Drinks", Icon: Coffee },
  { key: "service", label: "Services", Icon: BellRing },
  { key: "activity", label: "Activities", Icon: Sailboat },
] as const;

function MenuList() {
  const menu = useQuery({
    queryKey: ["menu-items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("menu_items")
        .select("id, category, name, description, price_cents")
        .eq("is_available", true)
        .order("sort_order");
      if (error) throw new Error("The menu couldn't be loaded right now.");
      return (data ?? []) as MenuRow[];
    },
  });
  const [tab, setTab] = useState<string>("food");
  const groups = useMemo(
    () =>
      menuSections
        .map((s) => ({ ...s, items: (menu.data ?? []).filter((i) => i.category === s.key) }))
        .filter((g) => g.items.length > 0),
    [menu.data],
  );
  const current = groups.find((g) => g.key === tab) ?? groups[0];

  return (
    <section id="menu" className={`bg-resort-white ${pad}`}>
      <div className={wrap}>
        <Reveal>
          <SectionHeading
            eyebrow="Menu"
            title="What the kitchen is cooking"
            copy="Prices are per plate or per service. Breakfast is already included with your room."
          />
        </Reveal>
        {menu.isLoading && <p className="mt-10 text-sm text-muted-foreground">Loading the menu…</p>}
        {menu.error && (
          <p className="mt-10 text-sm text-muted-foreground">
            The menu couldn't be loaded right now. Ask at the restaurant.
          </p>
        )}
        {groups.length > 0 && current && (
          <>
            <div
              role="tablist"
              aria-label="Menu sections"
              className="mt-10 flex gap-2 overflow-x-auto pb-1"
            >
              {groups.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  role="tab"
                  aria-selected={current.key === g.key}
                  onClick={() => setTab(g.key)}
                  className={`inline-flex h-11 shrink-0 items-center gap-2 border px-5 text-sm transition-colors ${
                    current.key === g.key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-primary hover:border-primary"
                  }`}
                >
                  <g.Icon size={16} strokeWidth={1.6} /> {g.label}
                </button>
              ))}
            </div>
            <ul className="mt-8 grid gap-x-12 sm:grid-cols-2">
              {current.items.map((i) => (
                <li key={i.id} className="flex items-baseline gap-3 border-b border-border py-4">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] text-primary">{i.name}</span>
                    {i.description && (
                      <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                        {i.description}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-display text-lg tabular-nums text-resort-gold-deep">
                    {formatMoney(i.price_cents)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Button asChild className={goldButton}>
            <Link to="/order">Order to your room</Link>
          </Button>
          <p className="text-sm text-muted-foreground">
            Staying with us? Order from your phone and it comes to your room or the restaurant.
          </p>
        </div>
      </div>
    </section>
  );
}

export function DiningPage() {
  return (
    <>
      <PageHero
        crumb="Dining"
        title="Island food, cooked fresh"
        copy="Fish landed on the island each morning, Bangladeshi home cooking and breakfast with every room."
        image={heroSlides[2]!.image}
        alt={heroSlides[2]!.alt}
      />
      <DiningSection />
      <MenuList />
      <FinalCta />
    </>
  );
}

/* ---------------- Packages ---------------- */

export function PackagesPage() {
  return (
    <>
      <PageHero
        crumb="Packages"
        title="Stay packages"
        copy="Rooms, meals and activities together. Send a request and the resort replies with the price for your dates."
        image={heroSlides[1]!.image}
        alt={heroSlides[1]!.alt}
      />
      <PackagesSection />
      <section className={`bg-resort-cream ${pad}`}>
        <div className={`${wrap} grid gap-12 lg:grid-cols-2`}>
          <Reveal>
            <SectionHeading
              eyebrow="Every stay"
              title="Already in the price"
              copy="Whatever you book, these come with the room."
            />
            <ul className="mt-8 grid gap-4">
              {packageIncludes.map((x) => (
                <li key={x} className="flex gap-3 text-[15px] text-primary">
                  <Check size={18} className="mt-0.5 shrink-0 text-resort-gold-deep" />
                  {x}
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={120}>
            <SectionHeading
              eyebrow="How it works"
              title="Asking for a package"
              copy="Packages are priced for your dates and the size of your group."
            />
            <ol className="mt-8 grid gap-5">
              {[
                "Choose your dates and rooms on the booking page and say which package you want in the note.",
                "The resort calls or messages you with the price and what is included.",
                "Your stay is confirmed once you agree and the resort confirms it.",
              ].map((step, n) => (
                <li key={step} className="flex gap-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-resort-gold font-display text-resort-wood">
                    {n + 1}
                  </span>
                  <span className="pt-1.5 text-[15px] leading-7 text-muted-foreground">{step}</span>
                </li>
              ))}
            </ol>
            <Button asChild className={`${goldButton} mt-8`}>
              <Link to="/booking">Request a package</Link>
            </Button>
          </Reveal>
        </div>
      </section>
      <FinalCta />
    </>
  );
}

/* ---------------- FAQ ---------------- */

export function FaqPage() {
  const faqGroups = useSiteContent().faq;
  return (
    <>
      <PageHero
        crumb="FAQ"
        title="Questions guests ask"
        copy="Booking, your stay, food and getting to the island. Can't find your answer? Call or message the resort."
        image={heroSlides[0]!.image}
        alt={heroSlides[0]!.alt}
      />
      <section className={`bg-resort-white ${pad}`}>
        <div className={`${wrap} grid gap-12 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16`}>
          <nav aria-label="FAQ topics" className="hidden lg:block">
            <ul className="sticky top-28 grid gap-1 border-l border-border">
              {faqGroups.map((g) => (
                <li key={g.id}>
                  <a
                    href={`#${g.id}`}
                    className="-ml-px block border-l border-transparent py-2 pl-4 text-sm text-muted-foreground transition-colors hover:border-resort-gold hover:text-primary"
                  >
                    {g.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="grid gap-14">
            {faqGroups.map((g) => (
              <Reveal key={g.id}>
                <div id={g.id} className="scroll-mt-28">
                  <h2 className="text-[28px] leading-tight text-primary sm:text-[32px]">
                    {g.title}
                  </h2>
                  <span className="gold-rule mt-4" />
                  <Accordion type="single" collapsible className="mt-6 border-t border-border">
                    {g.items.map((f, i) => (
                      <AccordionItem key={f.q} value={`${g.id}-${i}`} className="border-border">
                        <AccordionTrigger className="py-5 text-left text-[15px] font-medium text-primary hover:no-underline">
                          {f.q}
                        </AccordionTrigger>
                        <AccordionContent className="text-sm leading-7 text-muted-foreground">
                          {f.a}
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </div>
              </Reveal>
            ))}
            <ContactLine />
          </div>
        </div>
      </section>
      <FinalCta />
    </>
  );
}

function ContactLine() {
  const c = useSiteContent().contact;
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 bg-resort-cream p-6 sm:p-8">
      <p className="text-[15px] text-primary">Still have a question?</p>
      {c.phone ? (
        <Button asChild className={goldButton}>
          <a href={`tel:${c.phone}`}>Call {c.phone}</a>
        </Button>
      ) : (
        <Button asChild className={goldButton}>
          <Link to="/contact">Contact the resort</Link>
        </Button>
      )}
    </div>
  );
}

/* ---------------- Reviews ---------------- */

export function ReviewsPage() {
  return (
    <>
      <PageHero
        crumb="Reviews"
        title="What guests say"
        copy="Reviews written by guests after their stay. Stayed with us? Add yours."
        image={heroSlides[1]!.image}
        alt={heroSlides[1]!.alt}
      />
      <ReviewsSection />
      <FacilitiesSection />
      <FinalCta />
    </>
  );
}

/* ---------------- Policies ---------------- */

export function PoliciesPage() {
  const policySections = useSiteContent().policies;
  return (
    <>
      <PageHero
        crumb="Policies"
        title="Resort policies"
        copy="Booking and cancellation, house rules and how we look after your information."
        image={heroSlides[0]!.image}
        alt={heroSlides[0]!.alt}
      />
      <section className={`bg-resort-white ${pad}`}>
        <div className={`${wrap} grid gap-12 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16`}>
          <nav aria-label="Policy sections" className="hidden lg:block">
            <ul className="sticky top-28 grid gap-1 border-l border-border">
              {policySections.map((p) => (
                <li key={p.id}>
                  <a
                    href={`#${p.id}`}
                    className="-ml-px block border-l border-transparent py-2 pl-4 text-sm text-muted-foreground transition-colors hover:border-resort-gold hover:text-primary"
                  >
                    {p.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="grid max-w-3xl gap-14">
            {policySections.map((p) => (
              <article key={p.id} id={p.id} className="scroll-mt-28">
                <h2 className="text-[28px] leading-tight text-primary sm:text-[32px]">{p.title}</h2>
                <span className="gold-rule mt-4" />
                <ul className="mt-6 grid gap-4">
                  {p.points.map((x) => (
                    <li key={x} className="flex gap-3 text-[15px] leading-7 text-muted-foreground">
                      <span className="mt-3 size-1.5 shrink-0 rounded-full bg-resort-gold" />
                      {x}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
            <p className="border-t border-border pt-6 text-sm text-muted-foreground">
              Questions about these policies?{" "}
              <Link
                to="/contact"
                className="inline-flex min-h-11 items-center text-primary underline decoration-resort-gold underline-offset-4"
              >
                Contact the resort
              </Link>
              <ArrowRight size={14} className="ml-1 inline" />
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
