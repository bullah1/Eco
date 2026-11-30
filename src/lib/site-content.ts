// Website text and photos that the resort edits from the POS (Website page). The values in
// resort-content.ts are the defaults; anything saved in site_settings replaces them.
// A photo field left empty ("") means "use the original photo that ships with the site".

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  activities,
  dining,
  facilities,
  faqGroups,
  galleryCategories,
  heroSlides,
  indoorGames,
  indoorGamesImage,
  packages,
  policySections,
  resortContact,
  travelGuide,
  welcome,
} from "@/lib/resort-content";

export type SiteContact = { address: string; phone: string; whatsapp: string; email: string };
export type SiteHeroSlide = { title: string; copy: string; image: string };
export type SiteHero = SiteHeroSlide[];
export type SiteWelcome = { title: string; lead: string; copy: string; images: string[] };
export type SitePackage = {
  name: string;
  copy: string;
  validity: string;
  price: string;
  image: string;
};
export type SiteFaqGroup = { id: string; title: string; items: { q: string; a: string }[] };
export type SitePolicy = { id: string; title: string; points: string[] };
export type SiteFacility = { name: string; copy: string };
export type SiteHeading = { eyebrow: string; title: string; copy: string };
export type SitePromise = { title: string; copy: string };
export type SiteSections = {
  heroTag: string;
  promises: SitePromise[];
  welcome: SiteHeading;
  rooms: SiteHeading;
  facilities: SiteHeading;
  activities: SiteHeading;
  games: SiteHeading;
  reviews: SiteHeading;
  packages: SiteHeading;
  gallery: SiteHeading;
  travel: SiteHeading;
  findUs: SiteHeading;
  faq: SiteHeading;
  cta: SiteHeading & { button: string; image: string };
  footer: string;
};
export type SiteDining = {
  eyebrow: string;
  title: string;
  copy: string;
  image: string;
  noteTitle: string;
  noteCopy: string;
  menu: { name: string; copy: string }[];
};
export type SiteActivity = { name: string; copy: string; image: string };
export type SiteGames = { image: string; items: { name: string; copy: string }[] };
export type SiteTravel = { title: string; copy: string; image: string };

export type SiteContent = {
  contact: SiteContact;
  hero: SiteHero;
  welcome: SiteWelcome;
  packages: SitePackage[];
  faq: SiteFaqGroup[];
  policies: SitePolicy[];
  facilities: SiteFacility[];
  sections: SiteSections;
  dining: SiteDining;
  activities: SiteActivity[];
  games: SiteGames;
  travel: SiteTravel[];
};

export type SiteKey = keyof SiteContent;

const h = (eyebrow: string, title: string, copy = ""): SiteHeading => ({ eyebrow, title, copy });

export const siteDefaults: SiteContent = {
  contact: {
    address: resortContact.address,
    phone: resortContact.phone,
    whatsapp: resortContact.whatsapp,
    email: resortContact.email,
  },
  hero: heroSlides.map((s) => ({ title: s.title, copy: s.copy, image: "" })),
  welcome: {
    title: welcome.title,
    lead: welcome.lead,
    copy: welcome.copy,
    images: welcome.images.map(() => ""),
  },
  packages: packages.map((p) => ({
    name: p.name,
    copy: p.copy,
    validity: p.validity,
    price: "",
    image: "",
  })),
  faq: faqGroups.map((g) => ({
    id: g.id,
    title: g.title,
    items: g.items.map((i) => ({ q: i.q, a: i.a })),
  })),
  policies: policySections.map((p) => ({ id: p.id, title: p.title, points: [...p.points] })),
  facilities: facilities.map((f) => ({ name: f.name, copy: f.copy })),
  sections: {
    heroTag: "Saint Martin's Island · 20°37′N 92°19′E",
    promises: [
      { title: "No account needed", copy: "Book with your name and mobile" },
      { title: "No payment to request", copy: "The resort explains payment when it calls" },
      { title: "Rooms held for you", copy: "While the resort confirms your request" },
      { title: "Breakfast included", copy: "Every morning with your room" },
    ],
    welcome: h("Welcome", ""),
    rooms: h(
      "Stay",
      "Rooms and suites",
      "Pick the room that suits your stay. Prices are per night.",
    ),
    facilities: h("", "Resort facilities", "Everything you need for an easy stay on the island"),
    activities: h(
      "Things to do",
      "Activities on the island",
      "Out on the water by day, music and fire by night. Ask the front desk or add an activity when you book.",
    ),
    games: h(
      "Indoors",
      "Games for rainy days and late evenings",
      "The lounge has games for every age. Ask at the front desk for boards, bats and cards.",
    ),
    reviews: h("Guest reviews", "What our guests say"),
    packages: h(
      "Offers",
      "Featured packages",
      "Rooms, breakfast and activities together for one price. Ask the resort for the current rate.",
    ),
    gallery: h("", "Our gallery"),
    travel: h("Plan your trip", "Before you travel"),
    findUs: h("Find us", "Saint Martin's Island"),
    faq: h("Questions", "Good to know"),
    cta: {
      eyebrow: "Santa Monica Eco Beach Resort",
      title: "Plan your stay by the sea",
      copy: "Choose your dates and rooms, breakfast included. The resort confirms every request.",
      button: "Check availability",
      image: "",
    },
    footer: "An eco beach resort on Saint Martin's Island, Bangladesh's only coral island.",
  },
  dining: {
    eyebrow: "Dining",
    title: dining.title,
    copy: dining.copy,
    image: "",
    noteTitle: "Breakfast is on us",
    noteCopy: "Every room includes breakfast. Order lunch, dinner or a BBQ during your stay",
    menu: dining.menu.map((m) => ({ name: m.name, copy: m.copy })),
  },
  activities: activities.map((a) => ({ name: a.name, copy: a.copy, image: "" })),
  games: { image: "", items: indoorGames.map((g) => ({ name: g.name, copy: g.copy })) },
  travel: travelGuide.map((t) => ({ title: t.title, copy: t.copy, image: "" })),
};

/** The photos that ship with the site, used whenever a photo field is left empty. */
export const sitePhotos = {
  hero: heroSlides.map((s) => ({ src: s.image, alt: s.alt })),
  welcome: welcome.images,
  packages: packages.map((p) => p.image),
  dining: dining.image,
  activities: activities.map((a) => a.image),
  games: indoorGamesImage,
  travel: travelGuide.map((t) => t.image),
  cta: { src: heroSlides[0]!.image, alt: "" },
};

/** A saved photo address, or the original photo when nothing usable was saved. */
export function photo(saved: string | undefined, fallback: string) {
  return saved && /^https:\/\//.test(saved) ? saved : fallback;
}

/** Pick from a list by position, wrapping round when the list is shorter. */
export function nth<T>(list: readonly T[], i: number): T {
  return list[i % list.length]!;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);
const img = (v: unknown) => {
  const s = str(v, "").trim();
  return /^https:\/\//.test(s) ? s : "";
};

/** Text fields of `d` taken from `v` when present (missing ones keep the default). */
function texts<T extends Record<string, string>>(d: T, v: unknown): T {
  if (!isObj(v)) return d;
  const out = { ...d };
  for (const k of Object.keys(d) as (keyof T & string)[]) {
    const fallback = String(d[k] ?? "");
    out[k] = (
      k === "image" ? (v[k] === undefined ? fallback : img(v[k])) : str(v[k], fallback)
    ) as T[typeof k];
  }
  return out;
}

/** A saved list of items, each read like `blank`, dropping items whose `need` field is empty. */
function list<T extends Record<string, string>>(
  v: unknown,
  blank: T,
  need: keyof T & string,
): T[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter(isObj)
    .map((x) => texts(blank, x))
    .filter((x) => x[need]!.trim());
}

/** Saved values over the defaults. Anything missing or the wrong shape falls back. */
export function mergeSite(rows: { key: string; value: unknown }[]): SiteContent {
  const out: SiteContent = structuredClone(siteDefaults);
  for (const { key, value } of rows) {
    if (key === "contact" && isObj(value)) {
      out.contact = texts(out.contact, value);
      out.contact.whatsapp = out.contact.whatsapp.replace(/\D/g, "");
    } else if (key === "welcome" && isObj(value)) {
      const d = out.welcome;
      const saved = Array.isArray(value["images"]) ? value["images"] : [];
      out.welcome = {
        title: str(value["title"], d.title),
        lead: str(value["lead"], d.lead),
        copy: str(value["copy"], d.copy),
        images: d.images.map((_, i) => img(saved[i])),
      };
    } else if (key === "hero" && Array.isArray(value)) {
      out.hero = out.hero.map((d, i) => texts(d, value[i]));
    } else if (key === "packages") {
      out.packages =
        list(value, { name: "", copy: "", validity: "", price: "", image: "" }, "name") ??
        out.packages;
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
    } else if (key === "facilities") {
      out.facilities = list(value, { name: "", copy: "" }, "name") ?? out.facilities;
    } else if (key === "sections" && isObj(value)) {
      const d = out.sections;
      const promises = Array.isArray(value["promises"]) ? value["promises"] : [];
      out.sections = {
        heroTag: str(value["heroTag"], d.heroTag),
        promises: d.promises.map((p, i) => texts(p, promises[i])),
        welcome: texts(d.welcome, value["welcome"]),
        rooms: texts(d.rooms, value["rooms"]),
        facilities: texts(d.facilities, value["facilities"]),
        activities: texts(d.activities, value["activities"]),
        games: texts(d.games, value["games"]),
        reviews: texts(d.reviews, value["reviews"]),
        packages: texts(d.packages, value["packages"]),
        gallery: texts(d.gallery, value["gallery"]),
        travel: texts(d.travel, value["travel"]),
        findUs: texts(d.findUs, value["findUs"]),
        faq: texts(d.faq, value["faq"]),
        cta: texts(d.cta, value["cta"]),
        footer: str(value["footer"], d.footer),
      };
    } else if (key === "dining" && isObj(value)) {
      const { menu, ...rest } = out.dining;
      out.dining = {
        ...texts(rest, value),
        menu: list(value["menu"], { name: "", copy: "" }, "name") ?? menu,
      };
    } else if (key === "activities") {
      out.activities = list(value, { name: "", copy: "", image: "" }, "name") ?? out.activities;
    } else if (key === "games" && isObj(value)) {
      out.games = {
        image: value["image"] === undefined ? out.games.image : img(value["image"]),
        items: list(value["items"], { name: "", copy: "" }, "name") ?? out.games.items,
      };
    } else if (key === "travel") {
      out.travel = list(value, { title: "", copy: "", image: "" }, "title") ?? out.travel;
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

/* ---------- Gallery photos ---------- */

export type GalleryRow = {
  id: string;
  title: string;
  image_url: string;
  alt_text: string;
  category: string;
  sort_order: number;
  is_published: boolean;
};
export type GalleryGroup = { name: string; photos: { src: string; alt: string }[] };

/** Published gallery photos grouped by category, in the order they were sorted. */
export function groupGallery(rows: GalleryRow[]): GalleryGroup[] {
  const groups: GalleryGroup[] = [];
  for (const r of rows) {
    if (!r.is_published || !/^https:\/\//.test(r.image_url)) continue;
    const name = r.category.trim() || "Resort";
    let g = groups.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!g) groups.push((g = { name, photos: [] }));
    g.photos.push({ src: r.image_url, alt: r.alt_text || r.title || name });
  }
  return groups;
}

export const galleryQueryKey = ["site-gallery"] as const;

/** The website gallery: the resort's uploaded photos, or the original set until there are any. */
export function useGallery() {
  const q = useQuery({
    queryKey: galleryQueryKey,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resort_gallery")
        .select("id, title, image_url, alt_text, category, sort_order, is_published")
        .eq("is_published", true)
        .order("sort_order")
        .order("created_at");
      if (error) return [] as GalleryRow[];
      return (data ?? []) as GalleryRow[];
    },
  });
  const groups = groupGallery(q.data ?? []);
  const categories: GalleryGroup[] = groups.length ? groups : galleryCategories;
  const all = categories
    .flatMap((c) => c.photos)
    .filter((p, i, list) => list.findIndex((x) => x.src === p.src) === i);
  return { categories, all };
}
