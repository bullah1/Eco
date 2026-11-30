// Tickets page: one short form. Pick what you need, the date and how many people,
// leave your mobile number. The resort calls back with the price. No payment now.
// Written for guests who are not used to booking online: few choices on screen,
// plain words in English and Bangla, and a clear "what happens next".

import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Anchor,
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
  ShieldCheck,
  Waves,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { resortContact, travelGuide } from "@/lib/resort-content";
import { kindLabel, ticketKinds, type TicketKind } from "@/lib/tickets";
import { formatMoney } from "@/lib/room-booking";

const goldButton =
  "rounded-none bg-resort-gold font-medium text-resort-wood transition-colors hover:bg-primary hover:text-primary-foreground";

const icons: Record<TicketKind, LucideIcon> = {
  bus: Bus,
  air: Plane,
  ship: Ship,
  speedboat: Waves,
  boat: Sailboat,
  jetty: Anchor,
};

const bn: Record<TicketKind, string> = {
  bus: "বাস",
  air: "বিমান",
  ship: "জাহাজ",
  speedboat: "স্পিডবোট",
  boat: "ট্রলার",
  jetty: "জেটি পিক-আপ",
};

const quick: { name: string; bn: string; kinds: TicketKind[] }[] = [
  { name: "Full journey", bn: "ঢাকা থেকে রিসোর্ট", kinds: ["bus", "ship", "jetty"] },
  { name: "Ship + pick-up", bn: "জাহাজ ও জেটি", kinds: ["ship", "jetty"] },
  { name: "Chhera Dwip trip", bn: "ছেঁড়াদ্বীপ", kinds: ["speedboat"] },
];

type Leg = { from: string; to: string; date: string; ret: string; pax: number; cls: string };

const todayIso = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

const statusText: Record<string, { en: string; bn: string; tone: string }> = {
  new: {
    en: "Received. We will call you.",
    bn: "পেয়েছি, আমরা ফোন করব",
    tone: "bg-amber-50 text-amber-900",
  },
  quoted: {
    en: "Price given. Waiting for your yes.",
    bn: "দাম জানানো হয়েছে",
    tone: "bg-sky-50 text-sky-900",
  },
  billed: {
    en: "Confirmed. Pay to get the ticket.",
    bn: "কনফার্ম, পেমেন্ট করুন",
    tone: "bg-resort-ocean-soft text-resort-ocean",
  },
  issued: { en: "Ticket ready", bn: "টিকেট তৈরি", tone: "bg-emerald-50 text-emerald-900" },
  cancelled: { en: "Cancelled", bn: "বাতিল", tone: "bg-red-50 text-red-800" },
};

export function TravelPage() {
  const [picked, setPicked] = useState<TicketKind[]>([]);
  const [legs, setLegs] = useState<Partial<Record<TicketKind, Leg>>>({});
  const [more, setMore] = useState<TicketKind | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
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
        p_requests: picked.map((k) => {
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
    if (picked.length === 0) return setError("Choose what you need. / কোন টিকেট লাগবে বেছে নিন।");
    for (const k of picked) {
      if (!legFor(k).date)
        return setError(`Choose the date for the ${kindLabel(k).toLowerCase()}. / তারিখ দিন।`);
    }
    if (name.trim().length < 2) return setError("Please write your name. / আপনার নাম লিখুন।");
    if (phone.replace(/\D/g, "").length < 10)
      return setError("Please write your mobile number. / মোবাইল নম্বর লিখুন।");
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
      {/* Short header: what this is, in one line, plus the promise */}
      <section className="relative isolate overflow-hidden bg-resort-wood">
        <img
          src={travelGuide[0]!.image.src}
          alt={travelGuide[0]!.image.alt}
          className="absolute inset-0 -z-20 size-full object-cover opacity-45"
          fetchPriority="high"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-resort-wood via-resort-wood/70 to-resort-wood/40" />
        <div className="mx-auto max-w-[1080px] px-6 pb-10 pt-12 text-resort-cream sm:px-8 sm:pb-14 sm:pt-16">
          <p className="text-[13px] text-resort-gold">Travel desk · টিকেট সাপোর্ট</p>
          <h1 className="mt-3 text-[32px] font-medium leading-[1.12] sm:text-[46px]">
            Tickets to Saint Martin's, done for you
          </h1>
          <p className="mt-3 max-w-xl text-[15px] leading-7 text-resort-cream/85">
            টিকেট নিয়ে চিন্তা নেই। কী লাগবে জানান, আমরা দেখে ফোন করে দাম জানাব।
          </p>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-resort-cream/90">
            {[
              "No payment now · এখন টাকা লাগবে না",
              "We call you first · আগে ফোন করব",
              "Bus, flight, ship, boat",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Check size={15} className="text-resort-gold" /> {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <form
        onSubmit={submit}
        noValidate
        className="mx-auto grid max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-8 sm:px-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8"
      >
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5">
          {/* Step 1 */}
          <Step n={1} title="What do you need?" bn="কোন টিকেট লাগবে?">
            <div className="flex flex-wrap gap-2">
              {quick.map((q) => {
                const on =
                  q.kinds.length === picked.length && q.kinds.every((k) => picked.includes(k));
                return (
                  <button
                    key={q.name}
                    type="button"
                    onClick={() => choose(q.kinds)}
                    aria-pressed={on}
                    className={`rounded-full border px-4 py-2 text-left text-[13px] leading-tight transition-colors ${
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-resort-cream hover:border-primary"
                    }`}
                  >
                    <span className="block font-medium">{q.name}</span>
                    <span className={on ? "text-primary-foreground/75" : "text-muted-foreground"}>
                      {q.bn}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Or choose one by one · অথবা আলাদা করে বাছুন
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6 [&>*]:min-w-0">
              {ticketKinds.map((t) => {
                const Icon = icons[t.key];
                const on = picked.includes(t.key);
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(t.key)}
                    className={`relative flex min-w-0 flex-col items-center gap-1.5 break-words border px-1 py-3 text-center transition-colors ${
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-white hover:border-primary"
                    }`}
                  >
                    <Icon
                      size={24}
                      strokeWidth={1.5}
                      className={on ? "text-resort-gold" : "text-resort-gold-deep"}
                    />
                    <span className="text-[13px] font-medium leading-tight">{t.label}</span>
                    <span
                      className={`text-[11px] ${on ? "text-primary-foreground/75" : "text-muted-foreground"}`}
                    >
                      {bn[t.key]}
                    </span>
                    {on && (
                      <span className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-resort-gold text-resort-wood">
                        <Check size={11} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </Step>

          {/* Step 2 */}
          <Step
            n={2}
            title="When, and how many people?"
            bn="কবে যাবেন, কয়জন?"
            muted={picked.length === 0}
          >
            {picked.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Choose a ticket above first. · আগে টিকেট বাছুন।
              </p>
            ) : (
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
                {picked.map((k) => {
                  const t = ticketKinds.find((x) => x.key === k)!;
                  const l = legFor(k);
                  const Icon = icons[k];
                  const open = more === k;
                  return (
                    <li key={k} className="border border-border bg-resort-cream/50 p-3 sm:p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex min-w-0 items-center gap-2">
                          <Icon
                            size={18}
                            strokeWidth={1.6}
                            className="shrink-0 text-resort-gold-deep"
                          />
                          <span className="truncate text-[15px] font-medium text-primary">
                            {t.label}
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {l.from} → {l.to}
                            </span>
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => toggle(k)}
                          className="shrink-0 text-xs text-muted-foreground underline underline-offset-4"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
                        <div className="grid min-w-0 gap-1">
                          <Label htmlFor={`${k}-date`} className="text-xs">
                            Date · তারিখ
                          </Label>
                          <Input
                            id={`${k}-date`}
                            type="date"
                            min={todayIso()}
                            className="h-12 w-full min-w-0 rounded-none bg-white text-base"
                            value={l.date}
                            onChange={(e) => set(k, { date: e.target.value })}
                          />
                        </div>
                        <div className="grid gap-1">
                          <span className="text-xs font-medium">People · জন</span>
                          <div className="flex h-12 items-center border border-input bg-white">
                            <button
                              type="button"
                              aria-label="One person less"
                              onClick={() => set(k, { pax: Math.max(1, l.pax - 1) })}
                              className="grid h-full w-10 place-items-center text-primary disabled:opacity-30"
                              disabled={l.pax <= 1}
                            >
                              <Minus size={16} />
                            </button>
                            <span className="w-8 text-center text-base tabular-nums">{l.pax}</span>
                            <button
                              type="button"
                              aria-label="One person more"
                              onClick={() => set(k, { pax: Math.min(60, l.pax + 1) })}
                              className="grid h-full w-10 place-items-center text-primary"
                            >
                              <Plus size={16} />
                            </button>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setMore(open ? null : k)}
                        className="mt-3 inline-flex items-center gap-1 text-[13px] text-primary underline decoration-resort-gold underline-offset-4"
                      >
                        {t.returns ? "Change route, return or class" : "Change route or class"}
                        <ChevronDown size={14} className={open ? "rotate-180" : ""} />
                      </button>
                      {open && (
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field
                            id={`${k}-from`}
                            label="From · কোথা থেকে"
                            value={l.from}
                            onChange={(v) => set(k, { from: v })}
                          />
                          <Field
                            id={`${k}-to`}
                            label="To · কোথায়"
                            value={l.to}
                            onChange={(v) => set(k, { to: v })}
                          />
                          {t.returns && (
                            <div className="grid gap-1">
                              <Label htmlFor={`${k}-ret`} className="text-xs">
                                Coming back (optional) · ফেরার তারিখ
                              </Label>
                              <Input
                                id={`${k}-ret`}
                                type="date"
                                min={l.date || todayIso()}
                                className="h-11 w-full min-w-0 rounded-none bg-white text-base"
                                value={l.ret}
                                onChange={(e) => set(k, { ret: e.target.value })}
                              />
                            </div>
                          )}
                          {t.classes.length > 0 && (
                            <div className="grid gap-1">
                              <span className="text-xs font-medium">Class · ক্লাস</span>
                              <div className="flex flex-wrap gap-1.5">
                                {t.classes.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    aria-pressed={l.cls === c}
                                    onClick={() => set(k, { cls: c })}
                                    className={`h-10 border px-3 text-[13px] ${l.cls === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-white"}`}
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
          </Step>

          {/* Step 3 */}
          <Step n={3} title="Where should we call you?" bn="কোন নম্বরে ফোন করব?">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                id="tk-name"
                label="Your name · নাম"
                value={name}
                onChange={setName}
                autoComplete="name"
              />
              <Field
                id="tk-phone"
                label="Mobile · মোবাইল"
                value={phone}
                onChange={setPhone}
                type="tel"
                autoComplete="tel"
                placeholder="01XXXXXXXXX"
              />
              <Field
                id="tk-note"
                label="Anything we should know? (optional) · কিছু বলার থাকলে"
                value={note}
                onChange={setNote}
                placeholder="Children, preferred time, names…"
                className="sm:col-span-2"
              />
              {ref && (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Linked to your room booking {ref.toUpperCase()}
                </p>
              )}
            </div>
          </Step>

          {error && (
            <p
              role="alert"
              className="border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          {/* Phone: the button sits right under the form */}
          <div className="grid gap-2 lg:hidden">
            <SubmitButton pending={send.isPending} count={picked.length} />
            <p className="text-center text-xs text-muted-foreground">
              No payment now · এখন কোনো টাকা লাগবে না
            </p>
          </div>
        </div>

        {/* Summary and what happens next */}
        <aside className="grid content-start gap-4 lg:sticky lg:top-24">
          <div className="border border-border bg-white p-5">
            <p className="font-display text-lg text-primary">Your request</p>
            {picked.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nothing chosen yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2 text-sm">
                {picked.map((k) => {
                  const l = legFor(k);
                  const Icon = icons[k];
                  return (
                    <li key={k} className="flex items-start gap-2">
                      <Icon size={16} className="mt-0.5 shrink-0 text-resort-gold-deep" />
                      <span>
                        <span className="text-primary">{kindLabel(k)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {l.date
                            ? new Date(`${l.date}T00:00:00`).toLocaleDateString("en-GB", {
                                day: "numeric",
                                month: "short",
                              })
                            : "No date yet"}{" "}
                          · {l.pax} {l.pax === 1 ? "person" : "people"}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-5 hidden lg:block">
              <SubmitButton pending={send.isPending} count={picked.length} />
              <p className="mt-2 text-center text-xs text-muted-foreground">
                No payment now · এখন টাকা লাগবে না
              </p>
            </div>
          </div>
          <div className="bg-primary p-5 text-primary-foreground">
            <p className="font-display text-lg">What happens next</p>
            <ol className="mt-4 grid gap-3 text-sm">
              {[
                ["We call you with the price", "আমরা ফোন করে দাম জানাব"],
                ["You say yes and pay", "রাজি হলে পেমেন্ট (বিকাশ/নগদ/ক্যাশ)"],
                ["We send your ticket", "টিকেট আপনার হাতে"],
              ].map(([en, b], i) => (
                <li key={en} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-resort-gold text-xs text-resort-wood">
                    {i + 1}
                  </span>
                  <span>
                    {en}
                    <span className="block text-xs text-primary-foreground/70">{b}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex gap-3 border border-border bg-white p-4 text-[13px] leading-6 text-muted-foreground">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-resort-ocean" />
            Ships run only in the season and can stop for bad weather. If that happens we help you
            change your tickets.
          </div>
          {resortContact.phone && (
            <a
              href={`tel:${resortContact.phone}`}
              className="flex items-center gap-3 border border-border bg-white p-4 text-primary hover:border-primary"
            >
              <PhoneCall size={18} className="text-resort-gold-deep" />
              <span className="text-sm">
                Rather talk? · সরাসরি কথা বলুন
                <span className="block font-medium">{resortContact.phone}</span>
              </span>
            </a>
          )}
        </aside>
      </form>

      <CheckRequest />
    </div>
  );
}

function Step({
  n,
  title,
  bn: bangla,
  muted,
  children,
}: {
  n: number;
  title: string;
  bn: string;
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`border border-border bg-white p-4 sm:p-6 ${muted ? "opacity-70" : ""}`}>
      <h2 className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-resort-gold font-display text-resort-wood">
          {n}
        </span>
        <span>
          <span className="block text-[20px] leading-tight text-primary">{title}</span>
          <span className="text-[13px] text-muted-foreground">{bangla}</span>
        </span>
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
  className = "",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`grid gap-1 ${className}`}>
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        maxLength={type === "tel" ? 20 : 200}
        className="h-12 rounded-none bg-white text-base"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function SubmitButton({ pending, count }: { pending: boolean; count: number }) {
  return (
    <Button type="submit" disabled={pending} className={`${goldButton} h-14 w-full text-[15px]`}>
      {pending ? (
        <LoaderCircle size={18} className="animate-spin" />
      ) : (
        <span className="leading-tight">
          Send request{count > 1 ? ` (${count} tickets)` : ""}
          <span className="block text-[11px] font-normal opacity-80">অনুরোধ পাঠান</span>
        </span>
      )}
    </Button>
  );
}

function Done({ nos, phone, onAgain }: { nos: string[]; phone: string; onAgain: () => void }) {
  return (
    <section className="bg-resort-cream px-4 py-12 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-xl border border-border bg-white p-6 text-center sm:p-10">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-resort-ocean-soft text-resort-ocean">
          <CircleCheck size={32} />
        </span>
        <h1 className="mt-5 text-[28px] leading-tight text-primary sm:text-[34px]">
          We got your request
        </h1>
        <p className="mt-1 text-[15px] text-muted-foreground">আপনার অনুরোধ পেয়েছি</p>
        <div className="mx-auto mt-6 max-w-xs border-y border-border py-4">
          <p className="text-xs text-muted-foreground">Your request number · অনুরোধ নম্বর</p>
          <p className="mt-1 font-display text-2xl tracking-[0.1em] text-primary">
            {nos.join(", ")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Keep this number · নম্বরটা রেখে দিন</p>
        </div>
        <ol className="mx-auto mt-6 grid max-w-sm gap-3 text-left text-sm">
          {[
            [`We will call ${phone} with the price`, "এই নম্বরে ফোন করে দাম জানাব"],
            ["Say yes and pay by bKash, Nagad or cash", "রাজি হলে পেমেন্ট করবেন"],
            ["We send you the ticket", "তারপর টিকেট পাঠাব"],
          ].map(([en, b], i) => (
            <li key={en} className="flex gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
                {i + 1}
              </span>
              <span className="text-primary">
                {en}
                <span className="block text-xs text-muted-foreground">{b}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-muted-foreground">
          Nothing is booked or charged until you say yes.
        </p>
        <div className="mt-6 grid gap-2 sm:flex sm:justify-center">
          <Button onClick={onAgain} className={`${goldButton} h-12 px-6`}>
            Ask for more tickets
          </Button>
          <Button asChild variant="outline" className="h-12 rounded-none">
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
    <section
      id="check"
      className="scroll-mt-24 border-t border-border bg-white px-4 py-12 sm:px-8 sm:py-16"
    >
      <div className="mx-auto max-w-[1080px]">
        <h2 className="text-[26px] leading-tight text-primary sm:text-[30px]">
          Already asked? Check your request
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">আগে অনুরোধ করেছেন? অবস্থা দেখুন</p>
        <form
          className="mt-6 grid gap-3 sm:grid-cols-[180px_220px_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            find.mutate();
          }}
        >
          <Field
            id="ck-no"
            label="Request number · নম্বর"
            value={no}
            onChange={setNo}
            placeholder="TK0012"
          />
          <Field
            id="ck-phone"
            label="Mobile · মোবাইল"
            value={phone}
            onChange={setPhone}
            type="tel"
            placeholder="01XXXXXXXXX"
          />
          <Button type="submit" disabled={find.isPending} className="h-12 gap-2 rounded-none px-6">
            {find.isPending ? (
              <LoaderCircle size={16} className="animate-spin" />
            ) : (
              <Search size={16} />
            )}{" "}
            Check
          </Button>
        </form>
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        {rows && rows.length > 0 && (
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {rows.map((r) => {
              const s = statusText[r.status] ?? statusText["new"]!;
              return (
                <li key={r.request_no} className="border border-border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-primary">
                      {kindLabel(r.kind)} · {r.passengers}{" "}
                      {r.passengers === 1 ? "person" : "people"}
                      <span className="block text-sm text-muted-foreground">
                        {r.from_place} → {r.to_place} ·{" "}
                        {new Date(`${r.travel_date}T00:00:00`).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                    </p>
                    <span className="text-xs text-muted-foreground">{r.request_no}</span>
                  </div>
                  <p className={`mt-3 px-3 py-2 text-sm ${s.tone}`}>
                    {s.en}
                    <span className="block text-xs opacity-80">{s.bn}</span>
                  </p>
                  {r.total_cents > 0 && (
                    <p className="mt-2 text-sm">Price: {formatMoney(r.total_cents)}</p>
                  )}
                  {r.ticket_ref && <p className="mt-1 text-sm">Ticket / PNR: {r.ticket_ref}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
