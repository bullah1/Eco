// Website admin inside the POS: change room prices and details and all the website text.
// Saved changes show on the public site straight away.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { parseTaka, posError, rpc, shortDateTime, taka } from "@/lib/pos";
import {
  galleryQueryKey,
  nth,
  photo,
  siteDefaults,
  sitePhotos,
  siteQueryKey,
  useSiteSaved,
  type GalleryRow,
  type SiteContent,
  type SiteHeading,
  type SiteKey,
} from "@/lib/site-content";
import { uploadSiteImage } from "@/lib/site-images";
import { getRoomMedia } from "@/lib/room-media";
import { LoadState, PageTitle, Panel, usePos } from "./pos-shell";

type Tab = "rooms" | SiteKey | "photos" | "more";
/** In the order the parts appear on the home page, so it is easy to find what you see. */
const TABS: { id: Tab; label: string; view?: string }[] = [
  { id: "rooms", label: "Rooms & prices", view: "/stays" },
  { id: "hero", label: "Home banner", view: "/" },
  { id: "sections", label: "Headings & short text", view: "/" },
  { id: "welcome", label: "Welcome", view: "/" },
  { id: "facilities", label: "Facilities", view: "/" },
  { id: "dining", label: "Dining", view: "/dining" },
  { id: "activities", label: "Activities", view: "/experiences" },
  { id: "games", label: "Indoor games", view: "/experiences" },
  { id: "packages", label: "Packages", view: "/packages" },
  { id: "photos", label: "Gallery photos", view: "/gallery" },
  { id: "travel", label: "Before you travel", view: "/contact" },
  { id: "faq", label: "FAQ", view: "/faq" },
  { id: "contact", label: "Contact", view: "/contact" },
  { id: "policies", label: "Policies", view: "/policies" },
  { id: "more", label: "Menu & reviews" },
];

export function WebsitePage() {
  const { isAdmin } = usePos();
  const [tab, setTab] = useState<Tab>("rooms");
  const current = TABS.find((t) => t.id === tab)!;
  if (!isAdmin)
    return (
      <>
        <PageTitle title="Website" />
        <Panel>
          <p className="py-6 text-sm text-pos-muted">Only an admin can change the website.</p>
        </Panel>
      </>
    );
  return (
    <>
      <PageTitle
        title="Website"
        sub="Change room prices, photos and every text on the website. Saved changes show on the site straight away."
        actions={
          current.view && (
            <Button asChild variant="outline" className="h-10 gap-1.5">
              <a href={current.view} target="_blank" rel="noreferrer">
                View on website <ExternalLink size={14} />
              </a>
            </Button>
          )
        }
      />
      <div className="grid gap-4 lg:grid-cols-[210px_minmax(0,1fr)]">
        <nav
          aria-label="Website sections"
          className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
              className={`h-10 shrink-0 rounded-lg px-3 text-left text-sm ${tab === t.id ? "bg-pos-ocean font-medium text-white" : "bg-white text-pos-ink hover:bg-pos-ground lg:bg-transparent"}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {tab === "rooms" && <RoomsEditor />}
          {tab === "photos" && <GalleryEditor />}
          {tab === "more" && <MoreLinks />}
          {tab !== "rooms" && tab !== "photos" && tab !== "more" && (
            <SectionEditor key={tab} k={tab} />
          )}
        </div>
      </div>
    </>
  );
}

/* ---------------- website text ---------------- */

function SectionEditor({ k }: { k: SiteKey }) {
  const q = useSiteSaved();
  const qc = useQueryClient();
  const content = q.data?.content ?? siteDefaults;
  const saved = q.data?.saved.find((r) => r.key === k);
  const [draft, setDraft] = useState<SiteContent[SiteKey]>(content[k]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setDraft(structuredClone(content[k]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, k]);

  async function save() {
    setBusy(true);
    try {
      await rpc(supabase.rpc("pos_site_save", { p_key: k, p_value: draft as never }));
      await qc.invalidateQueries({ queryKey: siteQueryKey });
      toast.success("Saved. The website shows it now.");
    } catch (e) {
      toast.error(posError(e));
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    if (!window.confirm("Go back to the original text and photos for this part?")) return;
    setBusy(true);
    try {
      await rpc(supabase.rpc("pos_site_reset", { p_key: k }));
      await qc.invalidateQueries({ queryKey: siteQueryKey });
      toast.success("Back to the original text");
    } catch (e) {
      toast.error(posError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
      <div className="rounded-xl border border-pos-line bg-white p-4 sm:p-5">
        {k === "contact" && <ContactForm v={draft as SiteContent["contact"]} set={setDraft} />}
        {k === "hero" && <HeroForm v={draft as SiteContent["hero"]} set={setDraft} />}
        {k === "welcome" && <WelcomeForm v={draft as SiteContent["welcome"]} set={setDraft} />}
        {k === "packages" && <PackagesForm v={draft as SiteContent["packages"]} set={setDraft} />}
        {k === "faq" && <FaqForm v={draft as SiteContent["faq"]} set={setDraft} />}
        {k === "policies" && <PoliciesForm v={draft as SiteContent["policies"]} set={setDraft} />}
        {k === "facilities" && (
          <FacilitiesForm v={draft as SiteContent["facilities"]} set={setDraft} />
        )}
        {k === "sections" && <SectionsForm v={draft as SiteContent["sections"]} set={setDraft} />}
        {k === "dining" && <DiningForm v={draft as SiteContent["dining"]} set={setDraft} />}
        {k === "activities" && (
          <ActivitiesForm v={draft as SiteContent["activities"]} set={setDraft} />
        )}
        {k === "games" && <GamesForm v={draft as SiteContent["games"]} set={setDraft} />}
        {k === "travel" && <TravelForm v={draft as SiteContent["travel"]} set={setDraft} />}
      </div>
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+72px)] z-10 flex flex-wrap items-center gap-3 rounded-xl border border-pos-line bg-white/95 p-3 backdrop-blur lg:bottom-4">
        <Button
          onClick={() => void save()}
          disabled={busy}
          className="h-11 bg-pos-ocean px-6 text-white hover:bg-pos-ocean/90"
        >
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : "Save to website"}
        </Button>
        {saved && (
          <Button
            variant="ghost"
            onClick={() => void reset()}
            disabled={busy}
            className="h-11 gap-1.5 text-pos-muted"
          >
            <RotateCcw size={15} /> Back to original
          </Button>
        )}
        <span className="ml-auto text-xs text-pos-muted">
          {saved
            ? `Last saved ${shortDateTime(saved.updated_at)}${saved.updated_by_name ? ` by ${saved.updated_by_name}` : ""}`
            : "Showing the original text"}
        </span>
      </div>
    </div>
  );
}

type SetDraft = (v: SiteContent[SiteKey]) => void;

function F({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid content-start gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-pos-muted">{hint}</span>}
    </label>
  );
}

const inp = "h-11 bg-white text-base sm:text-sm";

function ContactForm({ v, set }: { v: SiteContent["contact"]; set: SetDraft }) {
  const up = (p: Partial<SiteContent["contact"]>) => set({ ...v, ...p });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <F label="Phone" hint="Shown at the top of every page and on Contact">
        <Input
          className={inp}
          inputMode="tel"
          value={v.phone}
          onChange={(e) => up({ phone: e.target.value })}
          placeholder="01XXXXXXXXX"
        />
      </F>
      <F label="WhatsApp" hint="With country code, e.g. 8801XXXXXXXXX. Shows the WhatsApp button">
        <Input
          className={inp}
          inputMode="tel"
          value={v.whatsapp}
          onChange={(e) => up({ whatsapp: e.target.value })}
          placeholder="8801XXXXXXXXX"
        />
      </F>
      <F label="Email">
        <Input
          className={inp}
          type="email"
          value={v.email}
          onChange={(e) => up({ email: e.target.value })}
        />
      </F>
      <F label="Address">
        <Input
          className={inp}
          value={v.address}
          onChange={(e) => up({ address: e.target.value })}
          placeholder="Saint Martin's Island, Cox's Bazar"
        />
      </F>
    </div>
  );
}

function HeroForm({ v, set }: { v: SiteContent["hero"]; set: SetDraft }) {
  return (
    <div className="grid gap-5">
      <p className="text-sm text-pos-muted">
        The big photos at the top of the home page change every few seconds. Each photo has its own
        heading. A wide photo (landscape) looks best.
      </p>
      {v.map((s, i) => (
        <div key={i} className="grid gap-3 rounded-lg bg-pos-ground/60 p-3">
          <p className="text-xs font-semibold text-pos-muted">Slide {i + 1}</p>
          <ImageField
            value={s.image}
            fallback={nth(sitePhotos.hero, i).src}
            folder="hero"
            wide
            onChange={(image) => set(v.map((x, j) => (j === i ? { ...x, image } : x)))}
          />
          <F label="Heading">
            <Input
              className={inp}
              value={s.title}
              maxLength={90}
              onChange={(e) =>
                set(v.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))
              }
            />
          </F>
          <F label="Text under it">
            <Textarea
              rows={2}
              className="bg-white text-base sm:text-sm"
              value={s.copy}
              maxLength={240}
              onChange={(e) => set(v.map((x, j) => (j === i ? { ...x, copy: e.target.value } : x)))}
            />
          </F>
        </div>
      ))}
    </div>
  );
}

function WelcomeForm({ v, set }: { v: SiteContent["welcome"]; set: SetDraft }) {
  const up = (p: Partial<SiteContent["welcome"]>) => set({ ...v, ...p });
  return (
    <div className="grid gap-4">
      <F label="Heading">
        <Input
          className={inp}
          value={v.title}
          maxLength={90}
          onChange={(e) => up({ title: e.target.value })}
        />
      </F>
      <F label="Short line">
        <Input
          className={inp}
          value={v.lead}
          maxLength={160}
          onChange={(e) => up({ lead: e.target.value })}
        />
      </F>
      <F label="Text">
        <Textarea
          rows={4}
          className="bg-white text-base sm:text-sm"
          value={v.copy}
          maxLength={800}
          onChange={(e) => up({ copy: e.target.value })}
        />
      </F>
      <div>
        <p className="text-sm font-medium">Photos beside the text</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {sitePhotos.welcome.map((orig, i) => (
            <ImageField
              key={i}
              value={v.images[i] ?? ""}
              fallback={orig.src}
              folder="welcome"
              onChange={(url) => up({ images: v.images.map((x, j) => (j === i ? url : x)) })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Move, remove and add for a list. */
function ListTools<T>({
  list,
  i,
  set,
  label,
}: {
  list: T[];
  i: number;
  set: (l: T[]) => void;
  label: string;
}) {
  const move = (d: number) => {
    const n = [...list];
    const [x] = n.splice(i, 1);
    n.splice(i + d, 0, x!);
    set(n);
  };
  return (
    <span className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Move ${label} up`}
        disabled={i === 0}
        onClick={() => move(-1)}
        className="grid size-8 place-items-center rounded-md text-pos-muted hover:bg-pos-ground disabled:opacity-30"
      >
        <ArrowUp size={14} />
      </button>
      <button
        type="button"
        aria-label={`Move ${label} down`}
        disabled={i === list.length - 1}
        onClick={() => move(1)}
        className="grid size-8 place-items-center rounded-md text-pos-muted hover:bg-pos-ground disabled:opacity-30"
      >
        <ArrowDown size={14} />
      </button>
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={() => set(list.filter((_, j) => j !== i))}
        className="grid size-8 place-items-center rounded-md text-red-700 hover:bg-red-50"
      >
        <Trash2 size={14} />
      </button>
    </span>
  );
}

function PackagesForm({ v, set }: { v: SiteContent["packages"]; set: SetDraft }) {
  const up = (i: number, p: Partial<SiteContent["packages"][number]>) =>
    set(v.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="grid gap-4">
      {v.map((p, i) => (
        <div key={i} className="grid gap-3 rounded-lg bg-pos-ground/60 p-3 sm:grid-cols-2">
          <div className="flex items-center justify-between sm:col-span-2">
            <p className="text-xs font-semibold text-pos-muted">Package {i + 1}</p>
            <ListTools list={v} i={i} set={set} label={p.name || "package"} />
          </div>
          <F label="Name">
            <Input
              className={inp}
              value={p.name}
              maxLength={60}
              onChange={(e) => up(i, { name: e.target.value })}
            />
          </F>
          <F label="Price" hint="e.g. ৳12,500 for 2 nights. Empty shows “Price on request”">
            <Input
              className={inp}
              value={p.price}
              maxLength={60}
              onChange={(e) => up(i, { price: e.target.value })}
            />
          </F>
          <F label="What it includes">
            <Textarea
              rows={2}
              className="bg-white text-base sm:text-sm"
              value={p.copy}
              maxLength={300}
              onChange={(e) => up(i, { copy: e.target.value })}
            />
          </F>
          <F label="When it applies">
            <Input
              className={inp}
              value={p.validity}
              maxLength={80}
              onChange={(e) => up(i, { validity: e.target.value })}
            />
          </F>
          <div className="sm:col-span-2">
            <ImageField
              value={p.image}
              fallback={nth(sitePhotos.packages, i).src}
              folder="packages"
              onChange={(image) => up(i, { image })}
            />
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="h-10 w-fit gap-1.5"
        onClick={() => set([...v, { name: "", copy: "", validity: "", price: "", image: "" }])}
      >
        <Plus size={15} /> Add package
      </Button>
    </div>
  );
}

function FaqForm({ v, set }: { v: SiteContent["faq"]; set: SetDraft }) {
  const upG = (gi: number, p: Partial<SiteContent["faq"][number]>) =>
    set(v.map((g, j) => (j === gi ? { ...g, ...p } : g)));
  return (
    <div className="grid gap-6">
      <p className="text-sm text-pos-muted">The first six questions also show on the home page.</p>
      {v.map((g, gi) => (
        <div key={g.id} className="grid gap-3">
          <F label={`Topic ${gi + 1}`}>
            <Input
              className={inp}
              value={g.title}
              maxLength={60}
              onChange={(e) => upG(gi, { title: e.target.value })}
            />
          </F>
          {g.items.map((it, ii) => (
            <div key={ii} className="grid gap-2 rounded-lg bg-pos-ground/60 p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-pos-muted">Question {ii + 1}</p>
                <ListTools
                  list={g.items}
                  i={ii}
                  set={(items) => upG(gi, { items })}
                  label="question"
                />
              </div>
              <Input
                className={inp}
                placeholder="Question"
                value={it.q}
                maxLength={160}
                onChange={(e) =>
                  upG(gi, {
                    items: g.items.map((x, j) => (j === ii ? { ...x, q: e.target.value } : x)),
                  })
                }
              />
              <Textarea
                rows={2}
                className="bg-white text-base sm:text-sm"
                placeholder="Answer"
                value={it.a}
                maxLength={600}
                onChange={(e) =>
                  upG(gi, {
                    items: g.items.map((x, j) => (j === ii ? { ...x, a: e.target.value } : x)),
                  })
                }
              />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="h-9 w-fit gap-1.5"
            onClick={() => upG(gi, { items: [...g.items, { q: "", a: "" }] })}
          >
            <Plus size={14} /> Add question
          </Button>
        </div>
      ))}
    </div>
  );
}

function PoliciesForm({ v, set }: { v: SiteContent["policies"]; set: SetDraft }) {
  return (
    <div className="grid gap-5">
      {v.map((p, i) => (
        <div key={p.id} className="grid gap-3 rounded-lg bg-pos-ground/60 p-3">
          <F label={`Section ${i + 1} heading`}>
            <Input
              className={inp}
              value={p.title}
              maxLength={80}
              onChange={(e) =>
                set(v.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))
              }
            />
          </F>
          <F label="Points" hint="One point per line">
            <Textarea
              rows={Math.max(4, p.points.length + 1)}
              className="bg-white text-base sm:text-sm"
              value={p.points.join("\n")}
              onChange={(e) =>
                set(v.map((x, j) => (j === i ? { ...x, points: e.target.value.split("\n") } : x)))
              }
            />
          </F>
        </div>
      ))}
    </div>
  );
}

function FacilitiesForm({ v, set }: { v: SiteContent["facilities"]; set: SetDraft }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {v.map((f, i) => (
        <div key={i} className="grid gap-2 rounded-lg bg-pos-ground/60 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-pos-muted">Facility {i + 1}</p>
            <ListTools list={v} i={i} set={set} label={f.name || "facility"} />
          </div>
          <Input
            className={inp}
            placeholder="Name"
            value={f.name}
            maxLength={50}
            onChange={(e) => set(v.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
          />
          <Textarea
            rows={2}
            className="bg-white text-base sm:text-sm"
            placeholder="One line about it"
            value={f.copy}
            maxLength={160}
            onChange={(e) => set(v.map((x, j) => (j === i ? { ...x, copy: e.target.value } : x)))}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="h-10 w-fit gap-1.5"
        onClick={() => set([...v, { name: "", copy: "" }])}
      >
        <Plus size={15} /> Add facility
      </Button>
    </div>
  );
}

/* ---------------- photos ---------------- */

/** One photo: shows what the website shows now, upload a new one, or go back to the original. */
function ImageField({
  value,
  fallback,
  folder,
  onChange,
  wide = false,
}: {
  value: string;
  fallback: string;
  folder: string;
  onChange: (url: string) => void;
  wide?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const shown = photo(value, fallback);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadSiteImage(file, folder));
      toast.success("Photo added. Press Save to put it on the website");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't upload the photo");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="flex items-center gap-3 rounded-lg border border-pos-line bg-white p-2">
      <div
        className={`relative shrink-0 overflow-hidden rounded-md bg-pos-ground ${wide ? "h-16 w-28" : "size-16"}`}
      >
        {shown && <img src={shown} alt="" className="size-full object-cover" />}
        {busy && (
          <span className="absolute inset-0 grid place-items-center bg-white/70">
            <LoaderCircle size={18} className="animate-spin text-pos-ocean" />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="h-10 gap-1.5"
        >
          <ImagePlus size={15} /> {value ? "Change photo" : "Upload photo"}
        </Button>
        {value ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className="inline-flex min-h-10 items-center text-xs text-pos-muted underline underline-offset-4 hover:text-pos-ink"
          >
            Use original
          </button>
        ) : (
          <span className="text-xs text-pos-muted">Original photo</span>
        )}
      </div>
    </div>
  );
}

/* ---------------- headings and short text ---------------- */

function HeadingFields({
  label,
  v,
  set,
  copy = true,
  eyebrow = true,
}: {
  label: string;
  v: SiteHeading;
  set: (v: SiteHeading) => void;
  copy?: boolean;
  eyebrow?: boolean;
}) {
  return (
    <fieldset className="grid gap-3 rounded-lg bg-pos-ground/60 p-3 sm:grid-cols-2">
      <legend className="sr-only">{label}</legend>
      <p className="text-xs font-semibold text-pos-muted sm:col-span-2">{label}</p>
      {eyebrow && (
        <F label="Small line above" hint="Leave empty to hide">
          <Input
            className={inp}
            value={v.eyebrow}
            maxLength={50}
            onChange={(e) => set({ ...v, eyebrow: e.target.value })}
          />
        </F>
      )}
      <F label="Heading">
        <Input
          className={inp}
          value={v.title}
          maxLength={90}
          onChange={(e) => set({ ...v, title: e.target.value })}
        />
      </F>
      {copy && (
        <div className="sm:col-span-2">
          <F label="Text under it" hint="Leave empty to hide">
            <Textarea
              rows={2}
              className="bg-white text-base sm:text-sm"
              value={v.copy}
              maxLength={300}
              onChange={(e) => set({ ...v, copy: e.target.value })}
            />
          </F>
        </div>
      )}
    </fieldset>
  );
}

type HeadKey = Exclude<keyof SiteContent["sections"], "heroTag" | "promises" | "cta" | "footer">;
const HEADINGS: { k: HeadKey; label: string; copy?: boolean; eyebrowOnly?: boolean }[] = [
  { k: "welcome", label: "Welcome", eyebrowOnly: true },
  { k: "rooms", label: "Rooms" },
  { k: "facilities", label: "Facilities" },
  { k: "activities", label: "Activities" },
  { k: "games", label: "Indoor games" },
  { k: "reviews", label: "Guest reviews" },
  { k: "packages", label: "Packages" },
  { k: "gallery", label: "Gallery", copy: false },
  { k: "travel", label: "Before you travel" },
  { k: "findUs", label: "Find us (map)" },
  { k: "faq", label: "Questions" },
];

function SectionsForm({ v, set }: { v: SiteContent["sections"]; set: SetDraft }) {
  const up = (p: Partial<SiteContent["sections"]>) => set({ ...v, ...p });
  return (
    <div className="grid gap-5">
      <p className="text-sm text-pos-muted">
        The heading of each part of the home page, from top to bottom. Text and photos inside each
        part have their own tabs.
      </p>
      <F label="Line above the banner heading">
        <Input
          className={inp}
          value={v.heroTag}
          maxLength={80}
          onChange={(e) => up({ heroTag: e.target.value })}
        />
      </F>
      <div className="grid gap-3">
        <p className="text-sm font-medium">Four promises under the booking box</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {v.promises.map((p, i) => (
            <div key={i} className="grid gap-2 rounded-lg bg-pos-ground/60 p-3">
              <Input
                className={inp}
                placeholder="Short promise"
                value={p.title}
                maxLength={40}
                onChange={(e) =>
                  up({
                    promises: v.promises.map((x, j) =>
                      j === i ? { ...x, title: e.target.value } : x,
                    ),
                  })
                }
              />
              <Input
                className={inp}
                placeholder="One line (shows on larger screens)"
                value={p.copy}
                maxLength={80}
                onChange={(e) =>
                  up({
                    promises: v.promises.map((x, j) =>
                      j === i ? { ...x, copy: e.target.value } : x,
                    ),
                  })
                }
              />
            </div>
          ))}
        </div>
      </div>
      {HEADINGS.map((h) =>
        h.eyebrowOnly ? (
          <F key={h.k} label={`${h.label}: small line above the heading`}>
            <Input
              className={inp}
              value={v[h.k].eyebrow}
              maxLength={50}
              onChange={(e) => up({ [h.k]: { ...v[h.k], eyebrow: e.target.value } })}
            />
          </F>
        ) : (
          <HeadingFields
            key={h.k}
            label={h.label}
            v={v[h.k]}
            copy={h.copy !== false}
            set={(x) => up({ [h.k]: x })}
          />
        ),
      )}
      <fieldset className="grid gap-3 rounded-lg bg-pos-ground/60 p-3 sm:grid-cols-2">
        <legend className="sr-only">Last banner</legend>
        <p className="text-xs font-semibold text-pos-muted sm:col-span-2">
          Last banner at the bottom of every page
        </p>
        <F label="Small line above">
          <Input
            className={inp}
            value={v.cta.eyebrow}
            maxLength={60}
            onChange={(e) => up({ cta: { ...v.cta, eyebrow: e.target.value } })}
          />
        </F>
        <F label="Heading">
          <Input
            className={inp}
            value={v.cta.title}
            maxLength={90}
            onChange={(e) => up({ cta: { ...v.cta, title: e.target.value } })}
          />
        </F>
        <F label="Text under it">
          <Input
            className={inp}
            value={v.cta.copy}
            maxLength={200}
            onChange={(e) => up({ cta: { ...v.cta, copy: e.target.value } })}
          />
        </F>
        <F label="Button">
          <Input
            className={inp}
            value={v.cta.button}
            maxLength={30}
            onChange={(e) => up({ cta: { ...v.cta, button: e.target.value } })}
          />
        </F>
        <div className="sm:col-span-2">
          <ImageField
            value={v.cta.image}
            fallback={sitePhotos.cta.src}
            folder="banner"
            wide
            onChange={(image) => up({ cta: { ...v.cta, image } })}
          />
        </div>
      </fieldset>
      <F label="About the resort (footer)">
        <Textarea
          rows={2}
          className="bg-white text-base sm:text-sm"
          value={v.footer}
          maxLength={240}
          onChange={(e) => up({ footer: e.target.value })}
        />
      </F>
    </div>
  );
}

/* ---------------- dining, activities, games, travel ---------------- */

function NameCopyList({
  list,
  set,
  noun,
  nameLabel = "Name",
  max = 160,
}: {
  list: { name: string; copy: string }[];
  set: (l: { name: string; copy: string }[]) => void;
  noun: string;
  nameLabel?: string;
  max?: number;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {list.map((f, i) => (
        <div key={i} className="grid gap-2 rounded-lg bg-pos-ground/60 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-pos-muted">
              {noun} {i + 1}
            </p>
            <ListTools list={list} i={i} set={set} label={f.name || noun.toLowerCase()} />
          </div>
          <Input
            className={inp}
            placeholder={nameLabel}
            value={f.name}
            maxLength={60}
            onChange={(e) =>
              set(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
            }
          />
          <Input
            className={inp}
            placeholder="One line about it"
            value={f.copy}
            maxLength={max}
            onChange={(e) =>
              set(list.map((x, j) => (j === i ? { ...x, copy: e.target.value } : x)))
            }
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="h-10 w-fit gap-1.5"
        onClick={() => set([...list, { name: "", copy: "" }])}
      >
        <Plus size={15} /> Add {noun.toLowerCase()}
      </Button>
    </div>
  );
}

function DiningForm({ v, set }: { v: SiteContent["dining"]; set: SetDraft }) {
  const up = (p: Partial<SiteContent["dining"]>) => set({ ...v, ...p });
  return (
    <div className="grid gap-4">
      <HeadingFields
        label="Heading"
        v={{ eyebrow: v.eyebrow, title: v.title, copy: v.copy }}
        set={(h) => up(h)}
      />
      <ImageField
        value={v.image}
        fallback={sitePhotos.dining.src}
        folder="dining"
        onChange={(image) => up({ image })}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <F label="Note on the photo" hint="Leave empty to hide the note">
          <Input
            className={inp}
            value={v.noteTitle}
            maxLength={40}
            onChange={(e) => up({ noteTitle: e.target.value })}
          />
        </F>
        <F label="Note text">
          <Input
            className={inp}
            value={v.noteCopy}
            maxLength={140}
            onChange={(e) => up({ noteCopy: e.target.value })}
          />
        </F>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Meals listed beside the photo</p>
        <p className="mb-3 text-xs text-pos-muted">
          The full menu with prices comes from POS → Menu.
        </p>
        <NameCopyList list={v.menu} set={(menu) => up({ menu })} noun="Meal" />
      </div>
    </div>
  );
}

function ActivitiesForm({ v, set }: { v: SiteContent["activities"]; set: SetDraft }) {
  const up = (i: number, p: Partial<SiteContent["activities"][number]>) =>
    set(v.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {v.map((a, i) => (
        <div key={i} className="grid gap-2 rounded-lg bg-pos-ground/60 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-pos-muted">Activity {i + 1}</p>
            <ListTools list={v} i={i} set={set} label={a.name || "activity"} />
          </div>
          <Input
            className={inp}
            placeholder="Name"
            value={a.name}
            maxLength={60}
            onChange={(e) => up(i, { name: e.target.value })}
          />
          <Textarea
            rows={2}
            className="bg-white text-base sm:text-sm"
            placeholder="One line about it"
            value={a.copy}
            maxLength={200}
            onChange={(e) => up(i, { copy: e.target.value })}
          />
          <ImageField
            value={a.image}
            fallback={nth(sitePhotos.activities, i).src}
            folder="activities"
            onChange={(image) => up(i, { image })}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="h-10 w-fit gap-1.5"
        onClick={() => set([...v, { name: "", copy: "", image: "" }])}
      >
        <Plus size={15} /> Add activity
      </Button>
    </div>
  );
}

function GamesForm({ v, set }: { v: SiteContent["games"]; set: SetDraft }) {
  return (
    <div className="grid gap-4">
      <ImageField
        value={v.image}
        fallback={sitePhotos.games.src}
        folder="games"
        wide
        onChange={(image) => set({ ...v, image })}
      />
      <NameCopyList list={v.items} set={(items) => set({ ...v, items })} noun="Game" max={100} />
    </div>
  );
}

function TravelForm({ v, set }: { v: SiteContent["travel"]; set: SetDraft }) {
  const up = (i: number, p: Partial<SiteContent["travel"][number]>) =>
    set(v.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {v.map((t, i) => (
        <div key={i} className="grid gap-2 rounded-lg bg-pos-ground/60 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-pos-muted">Note {i + 1}</p>
            <ListTools list={v} i={i} set={set} label={t.title || "note"} />
          </div>
          <Input
            className={inp}
            placeholder="Heading"
            value={t.title}
            maxLength={70}
            onChange={(e) => up(i, { title: e.target.value })}
          />
          <Textarea
            rows={3}
            className="bg-white text-base sm:text-sm"
            placeholder="Text"
            value={t.copy}
            maxLength={300}
            onChange={(e) => up(i, { copy: e.target.value })}
          />
          <ImageField
            value={t.image}
            fallback={nth(sitePhotos.travel, i).src}
            folder="travel"
            onChange={(image) => up(i, { image })}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="h-10 w-fit gap-1.5"
        onClick={() => set([...v, { title: "", copy: "", image: "" }])}
      >
        <Plus size={15} /> Add note
      </Button>
    </div>
  );
}

/* ---------------- gallery ---------------- */

const GALLERY_KEY = ["pos", "website-gallery"] as const;

function GalleryEditor() {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState("Beach");
  const [busy, setBusy] = useState("");
  const q = useQuery({
    queryKey: GALLERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resort_gallery")
        .select("id, title, image_url, alt_text, category, sort_order, is_published")
        .order("sort_order")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as GalleryRow[];
    },
  });
  const rows = q.data ?? [];
  const categories = [
    ...new Set([
      "Rooms",
      "Beach",
      "Food",
      "Pool",
      "Activities",
      ...rows.map((r) => r.category).filter(Boolean),
    ]),
  ];
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: GALLERY_KEY });
    await qc.invalidateQueries({ queryKey: galleryQueryKey });
  };

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files].slice(0, 20);
    let done = 0;
    const start = rows.reduce((m, r) => Math.max(m, r.sort_order), 0);
    for (const [i, file] of list.entries()) {
      setBusy(`Uploading ${i + 1} of ${list.length}…`);
      try {
        const url = await uploadSiteImage(file, "gallery");
        const { error } = await supabase.from("resort_gallery").insert({
          title: category,
          image_url: url,
          alt_text: `${category} at Santa Monica Eco Beach Resort`,
          category,
          sort_order: start + (i + 1) * 10,
          is_published: true,
        });
        if (error) throw new Error("Couldn't save the photo");
        done++;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't upload a photo");
      }
    }
    setBusy("");
    if (input.current) input.current.value = "";
    if (done)
      toast.success(
        done === 1 ? "Photo added to the website" : `${done} photos added to the website`,
      );
    await refresh();
  }

  async function update(id: string, patch: Partial<GalleryRow>) {
    const { error } = await supabase.from("resort_gallery").update(patch).eq("id", id);
    if (error) toast.error("Couldn't save. Check you are signed in as admin");
    await refresh();
  }
  async function remove(r: GalleryRow) {
    if (!window.confirm("Remove this photo from the website?")) return;
    const { error } = await supabase.from("resort_gallery").delete().eq("id", r.id);
    if (error) {
      toast.error("Couldn't remove the photo");
      return;
    }
    const path = r.image_url.split("/site-images/")[1];
    if (path) await supabase.storage.from("site-images").remove([decodeURIComponent(path)]);
    await refresh();
  }
  async function move(i: number, d: number) {
    const a = rows[i];
    const b = rows[i + d];
    if (!a || !b) return;
    const first = a.sort_order === b.sort_order ? a.sort_order + d : b.sort_order;
    await supabase.from("resort_gallery").update({ sort_order: first }).eq("id", a.id);
    await supabase.from("resort_gallery").update({ sort_order: a.sort_order }).eq("id", b.id);
    await refresh();
  }

  const shown = rows.filter((r) => r.is_published).length;
  return (
    <div className="grid gap-4">
      <div className="rounded-xl border border-pos-line bg-white p-4 sm:p-5">
        <p className="text-sm text-pos-muted">
          {shown
            ? `${shown} of your photos show on the website gallery, grouped by category.`
            : "The website shows the original photos until you add your own. Once you add one, only your photos show."}
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <F label="Category for new photos">
            <Input
              className={`${inp} w-48`}
              list="gallery-categories"
              value={category}
              maxLength={30}
              onChange={(e) => setCategory(e.target.value)}
            />
          </F>
          <datalist id="gallery-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <input
            ref={input}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => void add(e.target.files)}
          />
          <Button
            type="button"
            disabled={Boolean(busy) || !category.trim()}
            onClick={() => input.current?.click()}
            className="h-11 gap-1.5 bg-pos-ocean px-5 text-white hover:bg-pos-ocean/90"
          >
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <ImagePlus size={16} />}
            {busy || "Add photos"}
          </Button>
        </div>
        <p className="mt-2 text-xs text-pos-muted">You can choose up to 20 photos at once.</p>
      </div>
      <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
      {rows.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {rows.map((r, i) => (
            <li
              key={r.id}
              className={`overflow-hidden rounded-xl border bg-white ${r.is_published ? "border-pos-line" : "border-dashed border-pos-line opacity-70"}`}
            >
              <img
                src={r.image_url}
                alt={r.alt_text}
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="grid gap-2 p-2">
                <Input
                  className="h-10 bg-white text-base sm:text-sm"
                  list="gallery-categories"
                  defaultValue={r.category}
                  aria-label="Category"
                  maxLength={30}
                  onBlur={(e) => {
                    const c = e.target.value.trim();
                    if (c && c !== r.category) void update(r.id, { category: c, title: c });
                  }}
                />
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => void update(r.id, { is_published: !r.is_published })}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-xs text-pos-ink hover:bg-pos-ground"
                  >
                    {r.is_published ? <Eye size={14} /> : <EyeOff size={14} />}
                    {r.is_published ? "Showing" : "Hidden"}
                  </button>
                  <span className="flex">
                    <button
                      type="button"
                      aria-label="Move earlier"
                      disabled={i === 0}
                      onClick={() => void move(i, -1)}
                      className="grid size-9 place-items-center rounded-md text-pos-muted hover:bg-pos-ground disabled:opacity-30"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label="Move later"
                      disabled={i === rows.length - 1}
                      onClick={() => void move(i, 1)}
                      className="grid size-9 place-items-center rounded-md text-pos-muted hover:bg-pos-ground disabled:opacity-30"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => void remove(r)}
                      className="grid size-9 place-items-center rounded-md text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- rooms ---------------- */

type RoomRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  nightly_rate_cents: number;
  max_guests: number;
  features: string[];
  image_url: string | null;
  is_active: boolean;
  bed_type: string | null;
  room_size_sqft: number | null;
  view_label: string | null;
};

function RoomsEditor() {
  const q = useQuery({
    queryKey: ["pos", "website-rooms"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("room_types")
        .select(
          "id, name, slug, description, nightly_rate_cents, max_guests, features, image_url, is_active, bed_type, room_size_sqft, view_label",
        )
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as RoomRow[];
    },
  });
  return (
    <div className="grid gap-4">
      <p className="text-sm text-pos-muted">
        The normal price per night. Season, holiday and weekend prices are under Settings → Room
        prices.
      </p>
      <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
      {(q.data ?? []).map((r) => (
        <RoomCard key={r.id} room={r} />
      ))}
    </div>
  );
}

function RoomCard({ room }: { room: RoomRow }) {
  const qc = useQueryClient();
  const [d, setD] = useState({
    name: room.name,
    price: String(room.nightly_rate_cents / 100),
    guests: String(room.max_guests),
    description: room.description ?? "",
    bed: room.bed_type ?? "",
    size: room.room_size_sqft ? String(room.room_size_sqft) : "",
    view: room.view_label ?? "",
    features: (room.features ?? []).join(", "),
    image: room.image_url ?? "",
    active: room.is_active,
  });
  const [busy, setBusy] = useState(false);
  const up = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const cents = parseTaka(d.price);
  const changed =
    d.name !== room.name ||
    cents !== room.nightly_rate_cents ||
    Number(d.guests) !== room.max_guests ||
    d.description !== (room.description ?? "") ||
    d.bed !== (room.bed_type ?? "") ||
    d.size !== (room.room_size_sqft ? String(room.room_size_sqft) : "") ||
    d.view !== (room.view_label ?? "") ||
    d.features !== (room.features ?? []).join(", ") ||
    d.image !== (room.image_url ?? "") ||
    d.active !== room.is_active;

  async function save(): Promise<void> {
    const fail = (m: string) => {
      toast.error(m);
    };
    if (d.name.trim().length < 2) return fail("Give the room a name");
    if (!cents) return fail("Enter the price per night");
    const g = Math.round(Number(d.guests));
    if (!(g >= 1 && g <= 20)) return fail("Guests must be 1 to 20");
    const size = d.size.trim() ? Math.round(Number(d.size)) : null;
    if (size !== null && !(size > 0)) return fail("Check the room size");
    if (d.image.trim() && !/^https:\/\//.test(d.image.trim()))
      return fail("The photo link must start with https://");
    setBusy(true);
    const { error } = await supabase
      .from("room_types")
      .update({
        name: d.name.trim(),
        nightly_rate_cents: cents,
        max_guests: g,
        description: d.description.trim().slice(0, 1000),
        bed_type: d.bed.trim().slice(0, 80),
        room_size_sqft: size,
        view_label: d.view.trim().slice(0, 60),
        features: d.features
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
          .slice(0, 20),
        image_url: d.image.trim(),
        is_active: d.active,
      })
      .eq("id", room.id);
    setBusy(false);
    if (error) return fail("Couldn't save the room. Check you are signed in as admin.");
    toast.success(`${d.name.trim()} saved`);
    void qc.invalidateQueries({ queryKey: ["pos", "website-rooms"] });
    void qc.invalidateQueries();
  }

  return (
    <article
      className={`rounded-xl border bg-white p-4 sm:p-5 ${d.active ? "border-pos-line" : "border-dashed border-pos-line opacity-80"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {d.image || getRoomMedia(room.slug).photos[0] ? (
            <img
              src={photo(d.image, getRoomMedia(room.slug).photos[0] ?? "")}
              alt=""
              className="size-14 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-pos-ground text-[10px] text-pos-muted">
              Photo
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">{room.name}</p>
            <p className="text-sm tabular-nums text-pos-ocean">
              {taka(room.nightly_rate_cents)} / night
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={d.active}
              onChange={(e) => up({ active: e.target.checked })}
            />
            Show on website
          </label>
          <a
            href={`/rooms/${room.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm text-pos-teal hover:underline"
          >
            View <ExternalLink size={13} />
          </a>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <F label="Room name">
          <Input
            className={inp}
            value={d.name}
            maxLength={80}
            onChange={(e) => up({ name: e.target.value })}
          />
        </F>
        <F label="Price per night (৳)">
          <Input
            className={`${inp} tabular-nums`}
            inputMode="decimal"
            value={d.price}
            onChange={(e) => up({ price: e.target.value })}
          />
        </F>
        <F label="Max guests">
          <Input
            className={inp}
            inputMode="numeric"
            value={d.guests}
            onChange={(e) => up({ guests: e.target.value })}
          />
        </F>
        <F label="Size (sq ft)">
          <Input
            className={inp}
            inputMode="numeric"
            value={d.size}
            onChange={(e) => up({ size: e.target.value })}
          />
        </F>
        <F label="Bed">
          <Input
            className={inp}
            value={d.bed}
            placeholder="1 king bed"
            onChange={(e) => up({ bed: e.target.value })}
          />
        </F>
        <F label="View">
          <Input
            className={inp}
            value={d.view}
            placeholder="Sea view"
            onChange={(e) => up({ view: e.target.value })}
          />
        </F>
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-sm font-medium">Main photo</p>
          <ImageField
            value={d.image}
            fallback={getRoomMedia(room.slug).photos[0] ?? ""}
            folder="rooms"
            onChange={(image) => up({ image })}
          />
          <p className="mt-1.5 text-xs text-pos-muted">
            More photos, 360° and video are in the full admin panel (Menu & reviews tab)
          </p>
        </div>
        <div className="sm:col-span-2">
          <F label="Description">
            <Textarea
              rows={3}
              className="bg-white text-base sm:text-sm"
              value={d.description}
              maxLength={1000}
              onChange={(e) => up({ description: e.target.value })}
            />
          </F>
        </div>
        <div className="sm:col-span-2">
          <F label="Features" hint="Separate with commas: AC, Balcony, Hot water">
            <Textarea
              rows={3}
              className="bg-white text-base sm:text-sm"
              value={d.features}
              onChange={(e) => up({ features: e.target.value })}
            />
          </F>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button
          onClick={() => void save()}
          disabled={!changed || busy}
          className="h-11 bg-pos-ocean px-6 text-white hover:bg-pos-ocean/90"
        >
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : "Save room"}
        </Button>
        {changed && <span className="text-xs text-pos-gold-deep">Not saved yet</span>}
      </div>
    </article>
  );
}

function MoreLinks() {
  const items: [string, string, string][] = [
    ["Menu and prices", "Food, drinks, services and activities guests order", "menu"],
    ["Services", "Extras like laundry, jetty pick-up and trips", "addons"],
    ["Guest reviews", "Approve or hide reviews before they show", "reviews"],
    ["New room type, more photos, 360° and video", "Add a room type or its full media", "rooms"],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map(([t, c, tab]) => (
        <a
          key={t}
          href={`/admin?tab=${tab}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-start justify-between gap-3 rounded-xl border border-pos-line bg-white p-4 hover:border-pos-ocean"
        >
          <span>
            <span className="block font-semibold">{t}</span>
            <span className="text-sm text-pos-muted">{c}</span>
          </span>
          <ExternalLink size={16} className="mt-1 shrink-0 text-pos-muted" />
        </a>
      ))}
    </div>
  );
}
