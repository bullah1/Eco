// Tickets page. One planner card in the style of a travel booking site: pick the tickets,
// set the date and people, leave a mobile number. "Your journey" on the side draws the trip
// from Dhaka to the resort as it is built. The resort calls back with the price; no payment now.

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Anchor,
  ArrowRight,
  Bus,
  Check,
  ChevronDown,
  CircleCheck,
  LoaderCircle,
  Minus,
  PhoneCall,
  Plane,
  Plus,
  Sailboat,
  Search,
  Ship,
  Waves,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { travelGuide } from "@/lib/resort-content";
import { kindLabel, ticketKinds, type TicketKind } from "@/lib/tickets";
import { formatMoney } from "@/lib/room-booking";
import { homeFaqs, useSiteContent } from "@/lib/site-content";

const icons: Record<TicketKind, LucideIcon> = {
  bus: Bus,
  air: Plane,
  ship: Ship,
  speedboat: Waves,
  boat: Sailboat,
  jetty: Anchor,
};

/** The order the legs happen in, mainland to island. */
const journeyOrder: TicketKind[] = ["bus", "air", "ship", "jetty", "speedboat", "boat"];

const quick: { name: string; note: string; kinds: TicketKind[] }[] = [
  {
    name: "Dhaka to the resort",
    note: "Bus, ship and jetty pick-up",
    kinds: ["bus", "ship", "jetty"],
  },
  { name: "Ship and pick-up", note: "From Cox's Bazar", kinds: ["ship", "jetty"] },
  { name: "Chhera Dwip", note: "Speedboat day trip", kinds: ["speedboat"] },
];

type Leg = { from: string; to: string; date: string; ret: string; pax: number; cls: string };

const todayIso = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
const niceDate = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

const inputCls =
  "h-12 w-full min-w-0 rounded-none border-0 border-b border-border bg-transparent px-0 text-base shadow-none focus-visible:border-primary focus-visible:ring-0";

export function TravelPage() {
  const resortContact = useSiteContent().contact;
  const [picked, setPicked] = useState<TicketKind[]>([]);
  const [legs, setLegs] = useState<Partial<Record<TicketKind, Leg>>>({});
  const [more, setMore] = useState<TicketKind | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string[] | null>(null);

  useEffect(() => {
    try {
      const r = new URLSearchParams(window.location.search).get("ref");
      if (r) setRef(r.slice(0, 40));
    } catch {
      /* ignore */
    }
  }, []);

  function legFor(k: TicketKind, l = legs): Leg {
    const t = ticketKinds.find((x) => x.key === k)!;
    const first = picked.map((p) => l[p]).find(Boolean);
    return (
      l[k] ?? {
        from: t.from,
        to: t.to,
        date: first?.date ?? "",
        ret: "",
        pax: first?.pax ?? 2,
        cls: t.classes[0] ?? "",
      }
    );
  }
  const ordered = journeyOrder.filter((k) => picked.includes(k));

  function toggle(k: TicketKind) {
    if (picked.includes(k)) {
      setPicked((p) => p.filter((x) => x !== k));
      return;
    }
    setLegs((l) => ({ ...l, [k]: legFor(k, l) }));
    setPicked((p) => [...p, k]);
  }

  function choose(kinds: TicketKind[]) {
    setLegs((l) => {
      const next = { ...l };
      for (const k of kinds) next[k] = legFor(k, next);
      return next;
    });
    setPicked(kinds);
  }

  const set = (k: TicketKind, patch: Partial<Leg>) =>
    setLegs((x) => ({ ...x, [k]: { ...legFor(k, x), ...patch } }));

  const send = useMutation({
    mutationFn: async () => {
      const { data, error: e } = await supabase.rpc("request_tickets", {
        p_requests: ordered.map((k) => {
          const l = legFor(k);
          return {
            kind: k,
            from: l.from,
            to: l.to,
            travel_date: l.date,
            return_date: l.ret,
            passengers: l.pax,
            class: l.cls,
            note,
          };
        }),
        p_name: name.trim(),
        p_phone: phone.trim(),
        p_email: "",
        p_booking_ref: ref.trim(),
      });
      if (e) {
        if (e.code === "P0001") throw new Error(e.message);
        throw new Error("We couldn't send your request. Please try again or call the resort.");
      }
      return (data ?? []) as string[];
    },
    onSuccess: (nos) => {
      setDone(nos);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (picked.length === 0) return setError("Choose at least one ticket · কোন টিকেট লাগবে বাছুন");
    for (const k of ordered)
      if (!legFor(k).date)
        return setError(`Add the date for the ${kindLabel(k).toLowerCase()} · তারিখ দিন`);
    if (name.trim().length < 2) return setError("Add your name · আপনার নাম লিখুন");
    if (phone.replace(/\D/g, "").length < 10)
      return setError("Add your mobile number · মোবাইল নম্বর লিখুন");
    send.mutate();
  }

  if (done)
    return (
      <Done
        nos={done}
        phone={phone}
        onAgain={() => {
          setDone(null);
          setPicked([]);
          setNote("");
        }}
      />
    );

  return (
    <div className="bg-resort-cream">
      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-resort-wood">
        <img
          src={travelGuide[0]!.image.src}
          alt={travelGuide[0]!.image.alt}
          className="absolute inset-0 -z-20 size-full object-cover"
          fetchPriority="high"
        />
        <div
          className="absolute inset-0 -z-10"
          style={{
            background:
              "linear-gradient(90deg, color-mix(in oklab, var(--resort-wood) 92%, transparent) 0%, color-mix(in oklab, var(--resort-wood) 70%, transparent) 55%, color-mix(in oklab, var(--resort-wood) 35%, transparent) 100%)",
          }}
        />
        <div className="mx-auto max-w-[1180px] px-6 pb-36 pt-14 text-resort-cream sm:px-8 sm:pb-40 sm:pt-20">
          <p className="text-[12px] uppercase tracking-[0.22em] text-resort-gold">Travel desk</p>
          <h1 className="mt-4 max-w-2xl text-[36px] font-medium leading-[1.08] sm:text-[56px]">
            The journey to the island, arranged for you
          </h1>
          <p className="mt-5 max-w-lg text-[15px] leading-7 text-resort-cream/80">
            Bus, flight, ship and boat. Tell us your dates, we find the seats and call you with the
            price.
          </p>
          <p className="mt-2 text-[14px] text-resort-cream/65">যাত্রার টিকেট আমরা করে দিই</p>
        </div>
      </section>

      {/* Planner */}
      <form
        onSubmit={submit}
        noValidate
        className="relative z-10 mx-auto -mt-24 max-w-[1180px] px-4 sm:-mt-28 sm:px-8"
      >
        <div className="grid bg-resort-white shadow-[0_24px_60px_-28px_color-mix(in_oklab,var(--resort-wood)_45%,transparent)] lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 p-5 sm:p-10">
            {/* 1. What */}
            <Block n="01" title="Choose your tickets" sub="কোন টিকেট লাগবে">
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                {quick.map((q) => {
                  const on =
                    q.kinds.length === picked.length && q.kinds.every((k) => picked.includes(k));
                  return (
                    <button
                      key={q.name}
                      type="button"
                      aria-pressed={on}
                      onClick={() => choose(q.kinds)}
                      className="group text-left"
                    >
                      <span
                        className={`text-[14px] underline-offset-[6px] ${on ? "text-primary underline decoration-resort-gold decoration-2" : "text-primary/80 group-hover:underline group-hover:decoration-resort-gold"}`}
                      >
                        {q.name}
                      </span>
                      <span className="block text-[12px] text-muted-foreground">{q.note}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-6 grid grid-cols-3 gap-px border border-border bg-border sm:grid-cols-6 [&>*]:min-w-0">
                {ticketKinds.map((t) => {
                  const Icon = icons[t.key];
                  const on = picked.includes(t.key);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(t.key)}
                      className={`relative flex flex-col items-center gap-2 px-2 py-5 text-center transition-colors ${
                        on
                          ? "bg-primary text-primary-foreground"
                          : "bg-resort-white text-primary hover:bg-resort-cream"
                      }`}
                    >
                      <Icon
                        size={22}
                        strokeWidth={1.4}
                        className={on ? "text-resort-gold" : "text-resort-gold-deep"}
                      />
                      <span className="text-[13px] leading-tight">{t.label}</span>
                      {on && (
                        <Check size={13} className="absolute right-2 top-2 text-resort-gold" />
                      )}
                    </button>
                  );
                })}
              </div>
            </Block>

            {/* 2. When */}
            <Block n="02" title="Dates and travellers" sub="কবে, কয়জন">
              {ordered.length === 0 ? (
                <p className="py-2 text-sm text-muted-foreground">
                  Your tickets appear here once you choose them.
                </p>
              ) : (
                <ul className="divide-y divide-border border-y border-border">
                  {ordered.map((k) => {
                    const t = ticketKinds.find((x) => x.key === k)!;
                    const l = legFor(k);
                    const Icon = icons[k];
                    const open = more === k;
                    return (
                      <li key={k} className="py-5">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
                          <div className="col-span-2 min-w-0 md:col-span-1">
                            <p className="flex items-center gap-2 text-[15px] text-primary">
                              <Icon
                                size={18}
                                strokeWidth={1.5}
                                className="shrink-0 text-resort-gold-deep"
                              />
                              {t.label}
                              <button
                                type="button"
                                onClick={() => toggle(k)}
                                aria-label={`Remove ${t.label}`}
                                className="ml-auto text-[12px] text-muted-foreground hover:text-primary md:hidden"
                              >
                                Remove
                              </button>
                            </p>
                            <button
                              type="button"
                              aria-expanded={open}
                              onClick={() => setMore(open ? null : k)}
                              className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-[13px] text-muted-foreground hover:text-primary"
                            >
                              <span className="truncate">
                                {l.from} → {l.to}
                                {l.cls ? ` · ${l.cls}` : ""}
                              </span>
                              <ChevronDown
                                size={13}
                                className={`shrink-0 ${open ? "rotate-180" : ""}`}
                              />
                            </button>
                          </div>
                          <label className="grid min-w-0 gap-1">
                            <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                              Date
                            </span>
                            <Input
                              type="date"
                              min={todayIso()}
                              className={inputCls}
                              value={l.date}
                              onChange={(e) => set(k, { date: e.target.value })}
                            />
                          </label>
                          <div className="flex items-end justify-between gap-4">
                            <div className="grid gap-1">
                              <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                                People
                              </span>
                              <div className="flex h-12 items-center border-b border-border">
                                <button
                                  type="button"
                                  aria-label="One person less"
                                  disabled={l.pax <= 1}
                                  onClick={() => set(k, { pax: Math.max(1, l.pax - 1) })}
                                  className="grid size-9 place-items-center rounded-full border border-border text-primary disabled:opacity-30"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className="w-10 text-center text-base tabular-nums text-primary">
                                  {l.pax}
                                </span>
                                <button
                                  type="button"
                                  aria-label="One person more"
                                  onClick={() => set(k, { pax: Math.min(60, l.pax + 1) })}
                                  className="grid size-9 place-items-center rounded-full border border-border text-primary"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggle(k)}
                              className="hidden pb-3 text-[12px] text-muted-foreground hover:text-primary md:block"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                        {open && (
                          <div className="mt-5 grid gap-5 bg-resort-cream/60 p-4 sm:grid-cols-2">
                            <TextField
                              label="From"
                              value={l.from}
                              onChange={(v) => set(k, { from: v })}
                            />
                            <TextField
                              label="To"
                              value={l.to}
                              onChange={(v) => set(k, { to: v })}
                            />
                            {t.returns && (
                              <label className="grid min-w-0 gap-1">
                                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                                  Return (optional)
                                </span>
                                <Input
                                  type="date"
                                  min={l.date || todayIso()}
                                  className={inputCls}
                                  value={l.ret}
                                  onChange={(e) => set(k, { ret: e.target.value })}
                                />
                              </label>
                            )}
                            {t.classes.length > 0 && (
                              <div className="grid gap-2">
                                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                                  Class
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {t.classes.map((c) => (
                                    <button
                                      key={c}
                                      type="button"
                                      aria-pressed={l.cls === c}
                                      onClick={() => set(k, { cls: c })}
                                      className={`h-9 rounded-full border px-4 text-[13px] ${l.cls === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-resort-white text-primary"}`}
                                    >
                                      {c}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Block>

            {/* 3. Who */}
            <Block n="03" title="Your contact" sub="কোন নম্বরে ফোন করব" last>
              <div className="grid gap-6 sm:grid-cols-2">
                <TextField label="Full name" value={name} onChange={setName} autoComplete="name" />
                <TextField
                  label="Mobile number"
                  value={phone}
                  onChange={setPhone}
                  type="tel"
                  autoComplete="tel"
                  placeholder="01XXXXXXXXX"
                />
              </div>
              {showNote ? (
                <div className="mt-6">
                  <TextField
                    label="Note (optional)"
                    value={note}
                    onChange={setNote}
                    placeholder="Children, preferred time, names of travellers"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNote(true)}
                  className="mt-3 inline-flex min-h-11 items-center text-[13px] text-primary underline decoration-resort-gold underline-offset-[6px]"
                >
                  + Add a note
                </button>
              )}
              {ref && (
                <p className="mt-4 text-[12px] text-muted-foreground">
                  Linked to your room booking {ref.toUpperCase()}
                </p>
              )}
            </Block>
          </div>

          {/* Your journey */}
          <aside className="flex flex-col bg-resort-wood p-6 text-resort-cream sm:p-8 lg:p-10">
            <p className="text-[11px] uppercase tracking-[0.22em] text-resort-gold">Your journey</p>
            {ordered.length === 0 ? (
              <p className="mt-6 text-[14px] leading-7 text-resort-cream/70">
                Choose tickets and your trip to Saint Martin's is drawn here, step by step.
              </p>
            ) : (
              <ol className="mt-6">
                {ordered.map((k, i) => {
                  const l = legFor(k);
                  const Icon = icons[k];
                  const last = i === ordered.length - 1;
                  return (
                    <li key={k} className="relative flex gap-4 pb-7 last:pb-0">
                      {!last && (
                        <span className="absolute left-[15px] top-9 h-[calc(100%-2.25rem)] w-px bg-resort-cream/20" />
                      )}
                      <span className="grid size-8 shrink-0 place-items-center rounded-full border border-resort-gold/60 text-resort-gold">
                        <Icon size={15} strokeWidth={1.6} />
                      </span>
                      <span className="min-w-0 pt-0.5">
                        <span className="block font-display text-[17px] leading-tight">
                          {kindLabel(k)}
                        </span>
                        <span className="block truncate text-[13px] text-resort-cream/70">
                          {l.from} → {l.to}
                        </span>
                        <span className="block text-[12px] text-resort-cream/55">
                          {l.date ? niceDate(l.date) : "Date to choose"} · {l.pax}{" "}
                          {l.pax === 1 ? "person" : "people"}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
            <div className="mt-auto pt-10">
              {error && (
                <p
                  role="alert"
                  className="mb-4 border-l-2 border-resort-gold bg-resort-cream/10 px-3 py-2 text-[13px]"
                >
                  {error}
                </p>
              )}
              <Button
                type="submit"
                disabled={send.isPending}
                className="h-14 w-full rounded-none bg-resort-gold text-[15px] font-medium text-resort-wood hover:bg-resort-cream"
              >
                {send.isPending ? (
                  <LoaderCircle size={18} className="animate-spin" />
                ) : (
                  <>
                    Request {ordered.length > 1 ? `${ordered.length} tickets` : "tickets"}{" "}
                    <ArrowRight size={16} />
                  </>
                )}
              </Button>
              <p className="mt-3 text-center text-[12px] text-resort-cream/60">
                No payment now · we call you first
              </p>
            </div>
          </aside>
        </div>
      </form>

      {/* How it works */}
      <section className="mx-auto max-w-[1180px] px-6 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-10 border-t border-border pt-12 sm:grid-cols-3">
          {[
            [
              "01",
              "We call you",
              "We check the seats and call or message you with the price.",
              "আমরা ফোন করে দাম জানাব",
            ],
            [
              "02",
              "You confirm and pay",
              "bKash, Nagad, bank or cash. Staying with us? It goes on your bill.",
              "রাজি হলে পেমেন্ট",
            ],
            [
              "03",
              "Your ticket arrives",
              "We send the ticket or hand it over, with everything you need.",
              "টিকেট আপনার হাতে",
            ],
          ].map(([n, t, c, b]) => (
            <div key={n}>
              <p className="font-display text-[34px] leading-none text-resort-gold">{n}</p>
              <h3 className="mt-4 text-[20px] text-primary">{t}</h3>
              <p className="mt-2 text-[14px] leading-7 text-muted-foreground">{c}</p>
              <p className="mt-1 text-[13px] text-muted-foreground/80">{b}</p>
            </div>
          ))}
        </div>
        <p className="mt-12 max-w-2xl text-[13px] leading-6 text-muted-foreground">
          Ships to Saint Martin's run only in the tourist season and can stop in bad weather; we
          help you change your tickets if that happens. Changes and refunds follow the transport
          company's rules.
        </p>
        {resortContact.phone && (
          <a
            href={`tel:${resortContact.phone}`}
            className="mt-6 inline-flex items-center gap-2 text-[14px] text-primary underline decoration-resort-gold underline-offset-[6px]"
          >
            <PhoneCall size={16} /> Rather talk? Call {resortContact.phone}
          </a>
        )}
      </section>

      <CheckRequest />
    </div>
  );
}

function Block({
  n,
  title,
  sub,
  last,
  children,
}: {
  n: string;
  title: string;
  sub: string;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={last ? "" : "mb-10 sm:mb-12"}>
      <div className="mb-5 flex items-baseline gap-4">
        <span className="font-display text-[15px] text-resort-gold-deep">{n}</span>
        <h2 className="text-[22px] leading-tight text-primary sm:text-[26px]">{title}</h2>
        <span className="hidden text-[13px] text-muted-foreground sm:inline">{sub}</span>
      </div>
      {children}
    </section>
  );
}

function TextField({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
}) {
  return (
    <label className="grid min-w-0 gap-1">
      <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      <Input
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        maxLength={type === "tel" ? 20 : 200}
        className={inputCls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function Done({ nos, phone, onAgain }: { nos: string[]; phone: string; onAgain: () => void }) {
  return (
    <section className="bg-resort-cream px-4 py-14 sm:px-8 sm:py-24">
      <div className="mx-auto max-w-xl bg-resort-white p-8 text-center shadow-[0_24px_60px_-28px_color-mix(in_oklab,var(--resort-wood)_45%,transparent)] sm:p-12">
        <CircleCheck size={40} strokeWidth={1.3} className="mx-auto text-resort-ocean" />
        <h1 className="mt-5 text-[30px] leading-tight text-primary sm:text-[38px]">
          Request received
        </h1>
        <p className="mt-2 text-[15px] text-muted-foreground">
          We'll call {phone} with the price. Nothing is booked or charged until you say yes.
        </p>
        <div className="mx-auto mt-8 max-w-xs border-y border-border py-5">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            Request number
          </p>
          <p className="mt-2 font-display text-[28px] tracking-[0.08em] text-primary">
            {nos.join(" · ")}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Keep it to check your request · নম্বরটা রেখে দিন
          </p>
        </div>
        <div className="mt-8 grid gap-3 sm:flex sm:justify-center">
          <Button
            onClick={onAgain}
            className="h-12 rounded-none bg-resort-gold px-6 text-resort-wood hover:bg-primary hover:text-primary-foreground"
          >
            Ask for more tickets
          </Button>
          <Button asChild variant="outline" className="h-12 rounded-none px-6">
            <Link to="/booking">Book a room</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

type Found = {
  request_no: string;
  kind: string;
  from_place: string;
  to_place: string;
  travel_date: string;
  passengers: number;
  status: string;
  total_cents: number;
  ticket_ref: string;
};

const statusText: Record<string, { en: string; bn: string; dot: string }> = {
  new: { en: "Received, we will call you", bn: "পেয়েছি, ফোন করব", dot: "bg-resort-gold" },
  quoted: {
    en: "Price given, waiting for your yes",
    bn: "দাম জানানো হয়েছে",
    dot: "bg-resort-teal",
  },
  billed: {
    en: "Confirmed, pay to get the ticket",
    bn: "কনফার্ম, পেমেন্ট করুন",
    dot: "bg-resort-ocean",
  },
  issued: { en: "Your ticket is ready", bn: "টিকেট তৈরি", dot: "bg-emerald-600" },
  cancelled: { en: "Cancelled", bn: "বাতিল", dot: "bg-red-600" },
};

function CheckRequest() {
  const [no, setNo] = useState("");
  const [phone, setPhone] = useState("");
  const [rows, setRows] = useState<Found[] | null>(null);
  const [error, setError] = useState("");
  const find = useMutation({
    mutationFn: async () => {
      const { data, error: e } = await supabase.rpc("find_ticket_requests", {
        p_phone: phone.trim(),
        p_request_no: no.trim(),
      });
      if (e)
        throw new Error(
          e.code === "P0001" ? e.message : "Couldn't check right now. Please try again.",
        );
      return (data ?? []) as Found[];
    },
    onSuccess: (r) => {
      setRows(r);
      setError(r.length ? "" : "No request matches that number and mobile.");
    },
    onError: (e) => {
      setRows(null);
      setError(e instanceof Error ? e.message : "Couldn't check right now.");
    },
  });
  return (
    <section id="check" className="scroll-mt-24 bg-resort-white">
      <div className="mx-auto grid max-w-[1180px] gap-8 px-6 py-14 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-end">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-resort-gold-deep">
            Already asked?
          </p>
          <h2 className="mt-3 text-[26px] leading-tight text-primary sm:text-[30px]">
            Check your request
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">অনুরোধের অবস্থা দেখুন</p>
        </div>
        <form
          className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            find.mutate();
          }}
        >
          <TextField label="Request number" value={no} onChange={setNo} placeholder="TK0012" />
          <TextField
            label="Mobile number"
            value={phone}
            onChange={setPhone}
            type="tel"
            placeholder="01XXXXXXXXX"
          />
          <Button type="submit" disabled={find.isPending} className="h-12 gap-2 rounded-none px-7">
            {find.isPending ? (
              <LoaderCircle size={16} className="animate-spin" />
            ) : (
              <Search size={16} />
            )}{" "}
            Check
          </Button>
        </form>
        {(error || (rows && rows.length > 0)) && (
          <div className="lg:col-span-2">
            {error && <p className="text-sm text-destructive">{error}</p>}
            {rows && rows.length > 0 && (
              <ul className="grid gap-px bg-border sm:grid-cols-2">
                {rows.map((r) => {
                  const s = statusText[r.status] ?? statusText["new"]!;
                  return (
                    <li key={r.request_no} className="bg-resort-white p-5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-primary">
                          {kindLabel(r.kind)}
                          <span className="block text-[13px] text-muted-foreground">
                            {r.from_place} → {r.to_place} · {niceDate(r.travel_date)} ·{" "}
                            {r.passengers} {r.passengers === 1 ? "person" : "people"}
                          </span>
                        </p>
                        <span className="text-[12px] text-muted-foreground">{r.request_no}</span>
                      </div>
                      <p className="mt-4 flex items-center gap-2 text-[14px] text-primary">
                        <span className={`size-2 rounded-full ${s.dot}`} />
                        {s.en}
                        <span className="text-[12px] text-muted-foreground">· {s.bn}</span>
                      </p>
                      {r.total_cents > 0 && (
                        <p className="mt-1 text-[13px] text-muted-foreground">
                          Price {formatMoney(r.total_cents)}
                        </p>
                      )}
                      {r.ticket_ref && (
                        <p className="mt-1 text-[13px] text-primary">Ticket / PNR {r.ticket_ref}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
