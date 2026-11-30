// Website admin inside the POS: change room prices and details and all the website text.
// Saved changes show on the public site straight away.

import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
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
  siteDefaults,
  siteQueryKey,
  useSiteSaved,
  type SiteContent,
  type SiteKey,
} from "@/lib/site-content";
import { LoadState, PageTitle, Panel, usePos } from "./pos-shell";

type Tab = "rooms" | SiteKey | "more";
const TABS: { id: Tab; label: string; view?: string }[] = [
  { id: "rooms", label: "Rooms & prices", view: "/stays" },
  { id: "contact", label: "Contact", view: "/contact" },
  { id: "hero", label: "Home banner", view: "/" },
  { id: "welcome", label: "Welcome text", view: "/" },
  { id: "packages", label: "Packages", view: "/packages" },
  { id: "faq", label: "FAQ", view: "/faq" },
  { id: "policies", label: "Policies", view: "/policies" },
  { id: "facilities", label: "Facilities", view: "/stays" },
  { id: "more", label: "Menu, photos, reviews" },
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
          {tab === "more" && <MoreLinks />}
          {tab !== "rooms" && tab !== "more" && <SectionEditor key={tab} k={tab} />}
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
    if (!window.confirm("Go back to the original text for this part?")) return;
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
            <RotateCcw size={15} /> Original text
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
    <label className="grid gap-1.5">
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
        heading.
      </p>
      {v.map((s, i) => (
        <div key={i} className="grid gap-3 rounded-lg bg-pos-ground/60 p-3">
          <p className="text-xs font-semibold text-pos-muted">Photo {i + 1}</p>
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
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="h-10 w-fit gap-1.5"
        onClick={() => set([...v, { name: "", copy: "", validity: "", price: "" }])}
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
          {d.image ? (
            <img src={d.image} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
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
          <F
            label="Main photo link"
            hint="https://… (more photos, 360° and video in the full admin panel)"
          >
            <Input
              className={inp}
              value={d.image}
              onChange={(e) => up({ image: e.target.value })}
            />
          </F>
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
    ["Photos", "The gallery on the website", "gallery"],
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
