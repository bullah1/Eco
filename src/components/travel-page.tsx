// Travel desk page: guests ask the resort to book their bus, flight, ship, speedboat,
// boat or jetty pick-up. The resort checks, calls back with the price, and takes payment.

import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Anchor,
  Bus,
  Check,
  CircleCheck,
  LoaderCircle,
  MapPin,
  Phone,
  Plane,
  Sailboat,
  Ship,
  Waves,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Reveal } from "@/components/reveal";
import { SectionHeading } from "@/components/resort-site";
import { PageHero } from "@/components/content-pages";
import { supabase } from "@/integrations/supabase/client";
import { resortContact, travelGuide } from "@/lib/resort-content";
import { ticketKinds, type TicketKind } from "@/lib/tickets";

const wrap = "mx-auto max-w-[1180px]";
const pad = "px-6 py-16 sm:px-8 sm:py-24 lg:py-28";
const goldButton =
  "h-11 rounded-none bg-resort-gold px-6 text-[13px] font-medium text-resort-wood transition-colors hover:bg-primary hover:text-primary-foreground";

const icons: Record<TicketKind, LucideIcon> = {
  bus: Bus,
  air: Plane,
  ship: Ship,
  speedboat: Waves,
  boat: Sailboat,
  jetty: Anchor,
};

const combos: { name: string; copy: string; kinds: TicketKind[] }[] = [
  {
    name: "Full journey",
    copy: "Bus or flight to Cox's Bazar, the ship to the island and a jetty pick-up.",
    kinds: ["bus", "ship", "jetty"],
  },
  {
    name: "Island only",
    copy: "The ship there and back, with someone waiting at the jetty.",
    kinds: ["ship", "jetty"],
  },
  {
    name: "Day on the water",
    copy: "A speedboat or boat trip to Chhera Dwip from the resort.",
    kinds: ["speedboat"],
  },
];

type Leg = {
  from: string;
  to: string;
  date: string;
  ret: string;
  pax: string;
  cls: string;
};

function today() {
  return new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
}

export function TravelPage() {
  const [picked, setPicked] = useState<TicketKind[]>([]);
  const [legs, setLegs] = useState<Partial<Record<TicketKind, Leg>>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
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

  function toggle(k: TicketKind) {
    setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
    setLegs((l) => {
      if (l[k]) return l;
      const t = ticketKinds.find((x) => x.key === k)!;
      return {
        ...l,
        [k]: { from: t.from, to: t.to, date: "", ret: "", pax: "2", cls: t.classes[0] ?? "" },
      };
    });
  }

  function pickCombo(kinds: TicketKind[]) {
    for (const k of kinds) if (!picked.includes(k)) toggle(k);
    document.getElementById("ticket-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const send = useMutation({
    mutationFn: async () => {
      const { data, error: e } = await supabase.rpc("request_tickets", {
        p_requests: picked.map((k) => {
          const l = legs[k]!;
          return {
            kind: k,
            from: l.from,
            to: l.to,
            travel_date: l.date,
            return_date: l.ret || "",
            passengers: Number(l.pax),
            class: l.cls,
            note,
          };
        }),
        p_name: name.trim(),
        p_phone: phone.trim(),
        p_email: email.trim(),
        p_booking_ref: ref.trim(),
      });
      if (e) {
        if (e.code === "P0001") throw new Error(e.message);
        throw new Error("We couldn't send your request. Please try again or call the resort.");
      }
      return (data ?? []) as string[];
    },
    onSuccess: (nos) => setDone(nos),
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (picked.length === 0) return setError("Choose at least one ticket.");
    for (const k of picked) {
      const l = legs[k]!;
      if (!l.date)
        return setError(
          `Choose the date for the ${ticketKinds.find((t) => t.key === k)!.label.toLowerCase()}.`,
        );
      if (!(Number(l.pax) >= 1)) return setError("Enter how many people travel.");
    }
    if (name.trim().length < 2) return setError("Please enter your name.");
    if (phone.replace(/\D/g, "").length < 7) return setError("Please enter your mobile number.");
    send.mutate();
  }

  return (
    <>
      <PageHero
        crumb="Tickets"
        title="Your tickets, booked by us"
        copy="Bus, flight, ship, speedboat and boat. Tell us where and when, we check, call you with the price, and hand you the ticket."
        image={travelGuide[0]!.image.src}
        alt={travelGuide[0]!.image.alt}
      />

      {/* What we book */}
      <section className={`bg-resort-white ${pad}`}>
        <div className={wrap}>
          <Reveal>
            <SectionHeading
              eyebrow="Travel desk"
              title="Everything from Dhaka to the island"
              copy="Choose the tickets you need. You can choose more than one."
            />
          </Reveal>
          <Reveal className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {ticketKinds.map((t) => {
              const Icon = icons[t.key];
              const on = picked.includes(t.key);
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(t.key)}
                  className={`group relative flex flex-col items-start border p-4 text-left transition-colors sm:p-6 ${
                    on
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-white hover:border-primary"
                  }`}
                >
                  <Icon
                    size={28}
                    strokeWidth={1.4}
                    className={on ? "text-resort-gold" : "text-resort-gold-deep"}
                  />
                  <span className="mt-4 font-display text-xl">{t.label}</span>
                  <span
                    className={`mt-2 text-[13px] leading-6 ${on ? "text-primary-foreground/80" : "text-muted-foreground"}`}
                  >
                    {t.copy}
                  </span>
                  <span
                    className={`absolute right-3 top-3 grid size-6 place-items-center rounded-full border ${on ? "border-resort-gold bg-resort-gold text-resort-wood" : "border-border"}`}
                  >
                    {on && <Check size={14} />}
                  </span>
                </button>
              );
            })}
          </Reveal>
        </div>
      </section>

      {/* How it works */}
      <section className={`bg-resort-cream ${pad}`}>
        <div className={wrap}>
          <Reveal>
            <SectionHeading eyebrow="How it works" title="Four simple steps" center />
          </Reveal>
          <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Ask", "Send the request below: which ticket, the date and how many people."],
              ["We call you", "We check the seats and call or message you with the price."],
              ["Pay", "Pay by bKash, Nagad, bank or cash. Staying with us? It goes on your bill."],
              ["Travel", "We send you the ticket or hand it over, with the details you need."],
            ].map(([t, c], i) => (
              <Reveal key={t} delay={i * 80}>
                <li className="list-none">
                  <span className="grid size-11 place-items-center rounded-full bg-resort-gold font-display text-lg text-resort-wood">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 text-xl text-primary">{t}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{c}</p>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* Combos */}
      <section className={`bg-resort-white ${pad}`}>
        <div className={wrap}>
          <Reveal>
            <SectionHeading
              eyebrow="Combos"
              title="One request for the whole trip"
              copy="Pick a combo and we fill in the tickets for you. Add a room on the booking page."
            />
          </Reveal>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {combos.map((c) => (
              <Reveal key={c.name}>
                <article className="flex h-full flex-col border border-border p-6">
                  <div className="flex gap-2 text-resort-gold-deep">
                    {c.kinds.map((k) => {
                      const Icon = icons[k];
                      return <Icon key={k} size={20} strokeWidth={1.5} />;
                    })}
                  </div>
                  <h3 className="mt-4 text-xl text-primary">{c.name}</h3>
                  <p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{c.copy}</p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Button type="button" className={goldButton} onClick={() => pickCombo(c.kinds)}>
                      Choose
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      className="h-11 rounded-none px-5 text-[13px]"
                    >
                      <Link to="/booking">Add a room</Link>
                    </Button>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Request form */}
      <section id="ticket-form" className={`scroll-mt-24 bg-resort-cream ${pad}`}>
        <div className={`${wrap} grid gap-12 lg:grid-cols-[minmax(0,1fr)_340px]`}>
          {done ? (
            <div className="border border-border bg-white p-8">
              <CircleCheck size={40} strokeWidth={1.4} className="text-resort-ocean" />
              <h2 className="mt-4 text-[30px] leading-tight text-primary">Request sent</h2>
              <p className="mt-3 text-[15px] leading-7 text-muted-foreground">
                Your request {done.length === 1 ? "number is" : "numbers are"}{" "}
                <span className="font-medium text-primary">{done.join(", ")}</span>. We will check
                the seats and call you on {phone} with the price. Nothing is booked or charged until
                you agree.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button
                  className={goldButton}
                  onClick={() => {
                    setDone(null);
                    setPicked([]);
                    setNote("");
                  }}
                >
                  Ask for more tickets
                </Button>
                <Button asChild variant="outline" className="h-11 rounded-none px-5 text-[13px]">
                  <Link to="/booking">Book a room</Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="grid gap-6" noValidate>
              <SectionHeading eyebrow="Request" title="Ask for your tickets" />
              {picked.length === 0 ? (
                <p className="border border-dashed border-border bg-white p-6 text-sm text-muted-foreground">
                  Choose one or more tickets above, or pick a combo.
                </p>
              ) : (
                picked.map((k) => {
                  const t = ticketKinds.find((x) => x.key === k)!;
                  const l = legs[k]!;
                  const set = (patch: Partial<Leg>) =>
                    setLegs((x) => ({ ...x, [k]: { ...x[k]!, ...patch } }));
                  const Icon = icons[k];
                  return (
                    <fieldset
                      key={k}
                      className="grid gap-4 border border-border bg-white p-5 sm:grid-cols-2"
                    >
                      <legend className="sr-only">{t.label}</legend>
                      <p className="flex items-center justify-between gap-2 sm:col-span-2">
                        <span className="flex items-center gap-2 font-display text-lg text-primary">
                          <Icon size={20} strokeWidth={1.5} className="text-resort-gold-deep" />{" "}
                          {t.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggle(k)}
                          className="text-xs text-muted-foreground underline underline-offset-4 hover:text-primary"
                        >
                          Remove
                        </button>
                      </p>
                      <div className="grid gap-1.5">
                        <Label htmlFor={`${k}-from`}>From</Label>
                        <Input
                          id={`${k}-from`}
                          className="h-11 rounded-none text-base sm:text-sm"
                          value={l.from}
                          maxLength={80}
                          onChange={(e) => set({ from: e.target.value })}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor={`${k}-to`}>To</Label>
                        <Input
                          id={`${k}-to`}
                          className="h-11 rounded-none text-base sm:text-sm"
                          value={l.to}
                          maxLength={80}
                          onChange={(e) => set({ to: e.target.value })}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor={`${k}-date`}>Date</Label>
                        <Input
                          id={`${k}-date`}
                          type="date"
                          min={today()}
                          className="h-11 rounded-none text-base sm:text-sm"
                          value={l.date}
                          onChange={(e) => set({ date: e.target.value })}
                        />
                      </div>
                      {t.returns ? (
                        <div className="grid gap-1.5">
                          <Label htmlFor={`${k}-ret`}>Return (optional)</Label>
                          <Input
                            id={`${k}-ret`}
                            type="date"
                            min={l.date || today()}
                            className="h-11 rounded-none text-base sm:text-sm"
                            value={l.ret}
                            onChange={(e) => set({ ret: e.target.value })}
                          />
                        </div>
                      ) : (
                        <span className="hidden sm:block" />
                      )}
                      <div className="grid gap-1.5">
                        <Label htmlFor={`${k}-pax`}>People</Label>
                        <Input
                          id={`${k}-pax`}
                          type="number"
                          min={1}
                          max={60}
                          inputMode="numeric"
                          className="h-11 rounded-none text-base sm:text-sm"
                          value={l.pax}
                          onChange={(e) => set({ pax: e.target.value })}
                        />
                      </div>
                      {t.classes.length > 0 && (
                        <div className="grid gap-1.5">
                          <Label htmlFor={`${k}-cls`}>Class</Label>
                          <select
                            id={`${k}-cls`}
                            className="h-11 border border-input bg-white px-3 text-base sm:text-sm"
                            value={l.cls}
                            onChange={(e) => set({ cls: e.target.value })}
                          >
                            {t.classes.map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </fieldset>
                  );
                })
              )}
              <div className="grid gap-4 border border-border bg-white p-5 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="tk-name">Your name</Label>
                  <Input
                    id="tk-name"
                    autoComplete="name"
                    className="h-11 rounded-none text-base sm:text-sm"
                    value={name}
                    maxLength={100}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tk-phone">Mobile number</Label>
                  <Input
                    id="tk-phone"
                    type="tel"
                    autoComplete="tel"
                    className="h-11 rounded-none text-base sm:text-sm"
                    placeholder="01XXXXXXXXX"
                    value={phone}
                    maxLength={20}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tk-email">Email (optional)</Label>
                  <Input
                    id="tk-email"
                    type="email"
                    autoComplete="email"
                    className="h-11 rounded-none text-base sm:text-sm"
                    value={email}
                    maxLength={120}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tk-ref">Room booking code (if you have one)</Label>
                  <Input
                    id="tk-ref"
                    className="h-11 rounded-none text-base uppercase sm:text-sm"
                    value={ref}
                    maxLength={40}
                    onChange={(e) => setRef(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="tk-note">Anything else? (optional)</Label>
                  <Textarea
                    id="tk-note"
                    rows={3}
                    className="rounded-none text-base sm:text-sm"
                    placeholder="Preferred time, names of travellers, children…"
                    value={note}
                    maxLength={500}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>
              {error && (
                <p
                  role="alert"
                  className="border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <Button
                  type="submit"
                  disabled={send.isPending}
                  className={`${goldButton} h-12 px-8`}
                >
                  {send.isPending ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    "Send request"
                  )}
                </Button>
                <p className="text-xs text-muted-foreground">
                  No payment now. We call you first with the price.
                </p>
              </div>
            </form>
          )}

          <aside className="grid content-start gap-6">
            <div className="bg-primary p-6 text-primary-foreground">
              <p className="font-display text-xl">Good to know</p>
              <span className="gold-rule mt-3" />
              <ul className="mt-5 grid gap-3 text-sm leading-6 text-primary-foreground/80">
                <li className="flex gap-2">
                  <MapPin size={16} className="mt-1 shrink-0 text-resort-gold" />
                  Ships to Saint Martin's run only in the tourist season, and the rules change. We
                  tell you what applies for your dates.
                </li>
                <li className="flex gap-2">
                  <Waves size={16} className="mt-1 shrink-0 text-resort-gold" />
                  Bad weather can cancel ships and boats. We help you move your tickets if that
                  happens.
                </li>
                <li className="flex gap-2">
                  <Check size={16} className="mt-1 shrink-0 text-resort-gold" />
                  Refunds and changes follow the transport company's own rules.
                </li>
              </ul>
            </div>
            {resortContact.phone && (
              <a
                href={`tel:${resortContact.phone}`}
                className="flex items-center gap-3 border border-border bg-white p-5 text-primary hover:border-primary"
              >
                <Phone size={20} className="text-resort-gold-deep" />
                <span>
                  <span className="block text-xs text-muted-foreground">Rather talk?</span>
                  {resortContact.phone}
                </span>
              </a>
            )}
          </aside>
        </div>
      </section>
    </>
  );
}
