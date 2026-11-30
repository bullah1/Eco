// Website text that the resort edits from the POS (Website page). The values in
// resort-content.ts are the defaults; anything saved in site_settings replaces them.

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  facilities,
  faqGroups,
  heroSlides,
  packages,
  policySections,
  resortContact,
  welcome,
} from "@/lib/resort-content";

export type SiteContact = { address: string; phone: string; whatsapp: string; email: string };
export type SiteHero = { title: string; copy: string }[];
export type SiteWelcome = { title: string; lead: string; copy: string };
export type SitePackage = { name: string; copy: string; validity: string; price: string };
export type SiteFaqGroup = { id: string; title: string; items: { q: string; a: string }[] };
export type SitePolicy = { id: string; title: string; points: string[] };
export type SiteFacility = { name: string; copy: string };

export type SiteContent = {
  contact: SiteContact;
  hero: SiteHero;
  welcome: SiteWelcome;
  packages: SitePackage[];
  faq: SiteFaqGroup[];
  policies: SitePolicy[];
  facilities: SiteFacility[];
};

export type SiteKey = keyof SiteContent;

export const siteDefaults: SiteContent = {
  contact: {
    address: resortContact.address,
    phone: resortContact.phone,
    whatsapp: resortContact.whatsapp,
    email: resortContact.email,
  },
  hero: heroSlides.map((s) => ({ title: s.title, copy: s.copy })),
  welcome: { title: welcome.title, lead: welcome.lead, copy: welcome.copy },
  packages: packages.map((p) => ({ name: p.name, copy: p.copy, validity: p.validity, price: "" })),
  faq: faqGroups.map((g) => ({
    id: g.id,
    title: g.title,
    items: g.items.map((i) => ({ q: i.q, a: i.a })),
  })),
  policies: policySections.map((p) => ({ id: p.id, title: p.title, points: [...p.points] })),
  facilities: facilities.map((f) => ({ name: f.name, copy: f.copy })),
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);

/** Saved values over the defaults. Anything missing or the wrong shape falls back. */
export function mergeSite(rows: { key: string; value: unknown }[]): SiteContent {
  const out: SiteContent = structuredClone(siteDefaults);
  for (const { key, value } of rows) {
    if (key === "contact" && isObj(value)) {
      const d = out.contact;
      out.contact = {
        address: str(value["address"], d.address),
        phone: str(value["phone"], d.phone),
        whatsapp: str(value["whatsapp"], d.whatsapp).replace(/\D/g, ""),
        email: str(value["email"], d.email),
      };
    } else if (key === "welcome" && isObj(value)) {
      const d = out.welcome;
      out.welcome = {
        title: str(value["title"], d.title),
        lead: str(value["lead"], d.lead),
        copy: str(value["copy"], d.copy),
      };
    } else if (key === "hero" && Array.isArray(value)) {
      out.hero = out.hero.map((d, i) => {
        const v = value[i];
        return isObj(v) ? { title: str(v["title"], d.title), copy: str(v["copy"], d.copy) } : d;
      });
    } else if (key === "packages" && Array.isArray(value)) {
      out.packages = value
        .filter(isObj)
        .map((v) => ({
          name: str(v["name"], ""),
          copy: str(v["copy"], ""),
          validity: str(v["validity"], ""),
          price: str(v["price"], ""),
        }))
        .filter((p) => p["name"].trim());
    } else if (key === "faq" && Array.isArray(value)) {
      out.faq = value
        .filter(isObj)
        .map((g, gi) => ({
          id: str(g["id"], `topic-${gi + 1}`),
          title: str(g["title"], ""),
          items: (Array.isArray(g["items"]) ? g["items"] : [])
            .filter(isObj)
            .map((i) => ({ q: str(i["q"], ""), a: str(i["a"], "") }))
            .filter((i) => i["q"].trim() && i["a"].trim()),
        }))
        .filter((g) => g["title"].trim() && g["items"].length > 0);
    } else if (key === "policies" && Array.isArray(value)) {
      out.policies = value
        .filter(isObj)
        .map((p, pi) => ({
          id: str(p["id"], `section-${pi + 1}`),
          title: str(p["title"], ""),
          points: (Array.isArray(p["points"]) ? p["points"] : [])
            .map((x) => str(x, "").trim())
            .filter(Boolean),
        }))
        .filter((p) => p["title"].trim() && p["points"].length > 0);
    } else if (key === "facilities" && Array.isArray(value)) {
      out.facilities = value
        .filter(isObj)
        .map((v) => ({ name: str(v["name"], ""), copy: str(v["copy"], "") }))
        .filter((f) => f.name.trim());
    }
  }
  return out;
}

export const siteQueryKey = ["site-content"] as const;

async function fetchSite() {
  const { data, error } = await supabase
    .from("site_settings")
    .select("key, value, updated_at, updated_by_name");
  if (error)
    return {
      content: siteDefaults,
      saved: [] as { key: string; updated_at: string; updated_by_name: string }[],
    };
  return { content: mergeSite(data ?? []), saved: data ?? [] };
}

/** The website's text plus who saved each part and when. */
export function useSiteSaved() {
  return useQuery({ queryKey: siteQueryKey, staleTime: 5 * 60_000, queryFn: fetchSite });
}

/** The website's editable text. Shows the defaults straight away, then the saved text. */
export function useSiteContent() {
  return useSiteSaved().data?.content ?? siteDefaults;
}

/** First questions for the home page FAQ. */
export const homeFaqs = (groups: SiteFaqGroup[], n = 6) => {
  const all = groups.flatMap((g) => g.items);
  return all.slice(0, n);
};
