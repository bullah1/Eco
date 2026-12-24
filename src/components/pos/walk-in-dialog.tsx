import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Check,
  LoaderCircle,
  Minus,
  Plus,
  UserPlus,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  addDays,
  nights,
  parseTaka,
  paymentMethods,
  phoneKey,
  phoneOk,
  posError,
  resortToday,
  rpc,
  shortDate,
  taka,
  useAccounts,
  usePosAction,
  type PaymentMethod,
  type PosUnit,
} from "@/lib/pos";
import { useKnownCustomers } from "@/lib/pos-restaurant";
import { useDrawerOpen } from "@/lib/pos-cash";
import { isSeasonal, roomPrice, useStayQuotes } from "@/lib/stay-quote";
import { GuestWarningBanner } from "./guest-profile";

export type BookingStart = {
  checkIn?: string | undefined;
  unitId?: string | undefined;
  /** Book for a customer whose bill is already open. */
  guest?: { name: string; phone: string; email: string } | undefined;
};

/** New booking from the front desk. Arriving today can be checked in straight away. */
export function BookingDialog({
  open,
  onOpenChange,
  units,
  start,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  units: PosUnit[];
  start?: BookingStart | undefined;
}) {
  const navigate = useNavigate();
  const today = resortToday();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [checkIn, setCheckIn] = useState(today);
  const [checkOut, setCheckOut] = useState(addDays(today, 1));
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [problem, setProblem] = useState("");
  const [advance, setAdvance] = useState("");
  const [advanceMethod, setAdvanceMethod] = useState<PaymentMethod>("bkash");
  const [advanceRef, setAdvanceRef] = useState("");
  const [dirtyConfirmed, setDirtyConfirmed] = useState(false);
  const [autoName, setAutoName] = useState("");
  // Step 1: dates and rooms. Step 2 (after Next): the guest's details.
  const [step, setStep] = useState<1 | 2>(1);

  const startIn = start?.checkIn && start.checkIn >= today ? start.checkIn : today;
  const startUnit = start?.unitId;
  const gName = start?.guest?.name ?? "";
  const gPhone = start?.guest?.phone ?? "";
  const gEmail = start?.guest?.email ?? "";
  useEffect(() => {
    if (!open) return;
    setName(gName);
    setPhone(gPhone);
    setEmail(gEmail);
    setNote("");
    setCheckIn(startIn);
    setCheckOut(addDays(startIn, 1));
    setPicked(startUnit ? { [startUnit]: 0 } : {});
    setProblem("");
    setAdvance("");
    setAdvanceMethod("bkash");
    setAdvanceRef("");
    setDirtyConfirmed(false);
    setAutoName("");
    setStep(1);
  }, [open, startIn, startUnit, gName, gPhone, gEmail]);

  const arrivingToday = checkIn === today;
  const n = nights(checkIn, checkOut);
  const validDates = checkIn >= today && n >= 1 && n <= 60;
  const free = useQuery({
    queryKey: ["pos", "free-rooms", checkIn, checkOut],
    enabled: open && validDates,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_available_rooms", {
        p_check_in: checkIn,
        p_check_out: checkOut,
      });
      if (error) throw error;
      return data ?? [];
    },
  });

  // Drop rooms that stopped being free when the dates change.
  useEffect(() => {
    if (!free.data) return;
    const rooms = new Map(free.data.map((r) => [r.room_unit_id, r]));
    setPicked((p) =>
      Object.fromEntries(
        Object.entries(p)
          .filter(([id]) => rooms.has(id))
          .map(([id, g]) => [id, g || Math.min(2, rooms.get(id)!.max_guests)]),
      ),
    );
  }, [free.data]);

  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const chosen = (free.data ?? []).filter((r) => picked[r.room_unit_id]);
  const quotes = useStayQuotes(
    chosen.map((r) => r.room_type_id),
    checkIn,
    checkOut,
    open && validDates,
  ).data;
  const total = chosen.reduce(
    (s, r) => s + roomPrice(quotes, r.room_type_id, r.nightly_rate_cents, n),
    0,
  );
  const seasonal = chosen.some((r) => isSeasonal(quotes, r.room_type_id));
  const known = useKnownCustomers(phoneKey, open);
  const accounts = useAccounts(open);
  const drawer = useDrawerOpen(open);
  const guestKey = phoneKey(phone);
  const knownGuest =
    guestKey.length >= 10 ? known.data?.find((c) => c.key === guestKey) : undefined;
  const openBill =
    guestKey.length >= 10
      ? accounts.data?.find((a) => a.status === "open" && phoneKey(a.guest_phone) === guestKey)
      : undefined;
  const dirtyChosen = chosen.filter((r) => unitById.get(r.room_unit_id)?.housekeeping === "dirty");
  const advanceCents = advance.trim() ? parseTaka(advance) : 0;
  const advanceMethodInfo = paymentMethods.find((m) => m.id === advanceMethod)!;

  useEffect(() => {
    if (!knownGuest?.name) return;
    if (!name.trim() || name === autoName) {
      setName(knownGuest.name);
      setAutoName(knownGuest.name);
    }
    // Only auto-fill from the mobile lookup; do not overwrite a typed name.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownGuest?.key]);

  const rooms = () =>
    chosen.map((r) => ({ unit_id: r.room_unit_id, guests: picked[r.room_unit_id] }));
  const freeByType = (() => {
    const map = new Map<string, NonNullable<typeof free.data>>();
    for (const r of free.data ?? []) {
      if (unitById.get(r.room_unit_id)?.housekeeping === "maintenance") continue; // out of order
      map.set(r.type_name, [...(map.get(r.type_name) ?? []), r]);
    }
    return [...map.entries()];
  })();
  const action = usePosAction((mode: "check_in" | "book"): Promise<string | null> =>
    mode === "check_in"
      ? rpc(
          supabase.rpc("pos_walk_in", {
            p_name: name.trim(),
            p_phone: phone.trim(),
            p_email: email.trim(),
            p_check_out: checkOut,
            p_rooms: rooms(),
          }),
        )
      : rpc(
          supabase.rpc("pos_book", {
            p_name: name.trim(),
            p_phone: phone.trim(),
            p_email: email.trim(),
            p_check_in: checkIn,
            p_check_out: checkOut,
            p_note: note.trim(),
            p_rooms: rooms(),
          }),
        ),
  );

  function next() {
    setProblem("");
    if (!validDates) return setProblem("Choose an arrival from today and a stay of 1 to 60 nights");
    if (chosen.length === 0) return setProblem("Pick at least one room");
    setStep(2);
  }

  function submit(mode: "check_in" | "book") {
    setProblem("");
    if (!validDates || chosen.length === 0) {
      setStep(1);
      return setProblem(validDates ? "Pick at least one room" : "Choose the dates again");
    }
    if (name.trim().length < 2) return setProblem("Enter the guest's full name");
    if (!phoneOk(phone)) return setProblem("Enter a valid mobile number");
    if (mode === "check_in" && dirtyChosen.length > 0 && !dirtyConfirmed)
      return setProblem(
        `Room ${dirtyChosen.map((r) => r.room_name).join(", ")} needs cleaning. Confirm below before check-in.`,
      );
    if (advance.trim()) {
      if (!advanceCents || advanceCents <= 0) return setProblem("Check the advance amount");
      if (advanceCents > total)
        return setProblem(`Advance cannot be more than the room total of ${taka(total)}`);
      if (advanceMethodInfo.needsRef && advanceRef.trim().length < 4)
        return setProblem(`Enter the ${advanceMethodInfo.refLabel}`);
      if (drawer.data === false)
        return setProblem("Open the cash drawer first, or clear the advance amount.");
    }
    action.mutate(mode, {
      onSuccess: async (resultId) => {
        let advanceProblem = "";
        if (advanceCents && advanceCents > 0) {
          try {
            if (mode === "check_in" && resultId) {
              await rpc(
                supabase.rpc("pos_add_payment", {
                  p_account: resultId,
                  p_method: advanceMethod,
                  p_amount_cents: advanceCents,
                  p_reference: advanceRef.trim(),
                }),
              );
            } else if (mode === "book" && resultId) {
              const { data: reservation, error } = await supabase
                .from("reservations")
                .select("id")
                .eq("booking_group", resultId)
                .limit(1)
                .maybeSingle();
              if (error || !reservation) throw error ?? new Error("Booking not found");
              await rpc(
                supabase.rpc("pos_take_advance", {
                  p_reservation: reservation.id,
                  p_method: advanceMethod,
                  p_amount_cents: advanceCents,
                  p_reference: advanceRef.trim(),
                }),
              );
            }
          } catch (e) {
            advanceProblem = posError(e);
          }
        }
        toast.success(
          mode === "check_in"
            ? `${name.trim()} is checked in`
            : `Booked ${name.trim()} for ${shortDate(checkIn)}`,
        );
        if (advanceCents && advanceCents > 0 && !advanceProblem)
          toast.success(`Advance of ${taka(advanceCents)} saved on the guest bill`);
        if (advanceProblem)
          toast.error(
            `Booking saved, but the advance was not saved: ${advanceProblem}. Take it on the guest bill.`,
          );
        onOpenChange(false);
        if (mode === "check_in" && resultId)
          void navigate({ to: "/pos/account/$id", params: { id: resultId } });
      },
      onError: (e) => {
        const msg = posError(e);
        setProblem(msg);
        void free.refetch();
        // The room was taken meanwhile: go back so another can be picked.
        if (/not free|room/i.test(msg)) setStep(1);
      },
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !action.isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[92svh] overflow-y-auto font-sans sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New booking</DialogTitle>
          <DialogDescription>
            {step === 1
              ? "Choose the dates and pick a free room. Breakfast is included."
              : "Add the guest's details to finish the booking."}
          </DialogDescription>
        </DialogHeader>

        <ol className="flex items-center gap-2 text-sm" aria-label="Steps">
          {(
            [
              [1, "Dates & room"],
              [2, "Guest details"],
            ] as const
          ).map(([k, label], i) => (
            <li
              key={k}
              className="flex items-center gap-2"
              aria-current={step === k ? "step" : undefined}
            >
              {i > 0 && <span className="h-px w-6 bg-pos-line sm:w-10" />}
              <span
                className={`grid size-6 place-items-center rounded-full text-xs ${step >= k ? "bg-pos-ocean text-white" : "bg-pos-ground text-pos-muted"}`}
              >
                {step > k ? <Check size={13} /> : k}
              </span>
              <span className={step === k ? "font-semibold" : "text-pos-muted"}>{label}</span>
            </li>
          ))}
        </ol>

        {step === 1 && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <p className="text-sm font-semibold sm:col-span-2">When are they coming?</p>
              <div className="grid gap-1.5">
                <Label htmlFor="wi-in">Arriving on</Label>
                <Input
                  id="wi-in"
                  type="date"
                  min={today}
                  className="h-11 text-base sm:text-sm"
                  value={checkIn}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCheckIn(v);
                    if (v && checkOut <= v) setCheckOut(addDays(v, 1));
                  }}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="wi-out">Leaving on</Label>
                <Input
                  id="wi-out"
                  type="date"
                  min={addDays(checkIn || today, 1)}
                  max={addDays(checkIn || today, 60)}
                  className="h-11 text-base sm:text-sm"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 sm:col-span-2" aria-label="How many nights">
                {[1, 2, 3, 4, 5, 7].map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={n === k}
                    onClick={() => setCheckOut(addDays(checkIn || today, k))}
                    className={`h-9 rounded-full border px-3.5 text-sm ${n === k ? "border-pos-ocean bg-pos-ocean text-white" : "border-pos-line hover:border-pos-ocean"}`}
                  >
                    {k} {k === 1 ? "night" : "nights"}
                  </button>
                ))}
              </div>
              <p className="text-sm font-medium text-pos-ocean sm:col-span-2">
                {validDates
                  ? `${shortDate(checkIn)} – ${shortDate(checkOut)} · ${n} ${n === 1 ? "night" : "nights"}`
                  : "Choose an arrival from today and a departure after it"}
              </p>
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold">Pick a free room</p>
              {free.isLoading && (
                <p className="flex items-center gap-2 text-sm text-pos-muted">
                  <LoaderCircle size={14} className="animate-spin" /> Checking rooms
                </p>
              )}
              {free.isError && (
                <p className="text-sm text-red-700">Couldn't check rooms. {posError(free.error)}</p>
              )}
              {free.data && freeByType.length === 0 && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  No room is free for all these nights. Try other dates.
                </p>
              )}
              <div className="grid gap-4">
                {freeByType.map(([typeName, list]) => (
                  <section key={typeName} aria-label={typeName}>
                    <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                      <span className="font-medium">{typeName}</span>
                      <span className="text-xs text-pos-muted">
                        {taka(list[0]!.nightly_rate_cents)} / night ·{" "}
                        <span className="font-medium text-pos-teal">{list.length} free</span>
                      </span>
                    </p>
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {list.map((r) => {
                        const guests = picked[r.room_unit_id] ?? 0;
                        const on = guests > 0;
                        const hk = unitById.get(r.room_unit_id)?.housekeeping;
                        return (
                          <li
                            key={r.room_unit_id}
                            className={`rounded-lg border p-3 transition-colors ${on ? "border-pos-ocean bg-pos-teal-soft/40" : "border-pos-line"}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                aria-pressed={on}
                                onClick={() =>
                                  setPicked((p) => {
                                    const next = { ...p };
                                    if (on) delete next[r.room_unit_id];
                                    else next[r.room_unit_id] = Math.min(2, r.max_guests);
                                    return next;
                                  })
                                }
                                className="flex min-w-0 flex-1 items-start gap-2 text-left"
                              >
                                <span
                                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border ${on ? "border-pos-ocean bg-pos-ocean text-white" : "border-pos-line"}`}
                                >
                                  {on && <Check size={13} />}
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-medium">{r.room_name}</span>
                                  <span className="text-xs text-pos-muted">
                                    {taka(r.nightly_rate_cents)} / night · up to {r.max_guests}
                                    {hk === "dirty" && (
                                      <span className="ml-1 font-semibold text-red-700">
                                        · needs cleaning
                                      </span>
                                    )}
                                  </span>
                                </span>
                              </button>
                              {on && (
                                <div className="flex items-center gap-1">
                                  <span className="text-xs text-pos-muted">Guests</span>
                                  <div className="flex items-center rounded-md border border-pos-line bg-white">
                                    <button
                                      type="button"
                                      aria-label="Fewer guests"
                                      disabled={guests <= 1}
                                      onClick={() =>
                                        setPicked((p) => ({ ...p, [r.room_unit_id]: guests - 1 }))
                                      }
                                      className="grid size-9 place-items-center disabled:opacity-30"
                                    >
                                      <Minus size={14} />
                                    </button>
                                    <span
                                      className="w-6 text-center text-sm tabular-nums"
                                      aria-label="Guests"
                                    >
                                      {guests}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label="More guests"
                                      disabled={guests >= r.max_guests}
                                      onClick={() =>
                                        setPicked((p) => ({ ...p, [r.room_unit_id]: guests + 1 }))
                                      }
                                      className="grid size-9 place-items-center disabled:opacity-30"
                                    >
                                      <Plus size={14} />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="rounded-lg border border-pos-line bg-pos-ground/60 p-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {shortDate(checkIn)} – {shortDate(checkOut)} · {n}{" "}
                    {n === 1 ? "night" : "nights"}
                  </p>
                  <p className="text-pos-muted">
                    {chosen
                      .map(
                        (r) =>
                          `${r.room_name} (${picked[r.room_unit_id]} ${picked[r.room_unit_id] === 1 ? "guest" : "guests"})`,
                      )
                      .join(", ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-sm font-medium text-pos-teal hover:underline"
                >
                  Change
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="wi-name">Guest name</Label>
                <Input
                  id="wi-name"
                  autoFocus
                  className="h-11 text-base sm:text-sm"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="wi-phone">Mobile number</Label>
                <Input
                  id="wi-phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="01712 345678"
                  className="h-11 text-base sm:text-sm"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="wi-email">
                  Email <span className="font-normal text-pos-muted">(optional)</span>
                </Label>
                <Input
                  id="wi-email"
                  type="email"
                  className="h-11 text-base sm:text-sm"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="wi-note">
                  Note <span className="font-normal text-pos-muted">(optional)</span>
                </Label>
                <Input
                  id="wi-note"
                  placeholder="Late arrival, extra bed, etc."
                  className="h-11 text-base sm:text-sm"
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
            {(knownGuest || openBill) && (
              <p className="rounded-lg bg-pos-teal-soft/60 p-3 text-sm text-[#1f5e5c]">
                {knownGuest
                  ? `Returning guest: ${knownGuest.name} · ${knownGuest.visits} visit${knownGuest.visits === 1 ? "" : "s"}. `
                  : ""}
                {openBill
                  ? `Open bill ${openBill.account_no}${openBill.rooms.length ? ` · Room ${openBill.rooms.join(", ")}` : ""} · ${
                      openBill.balance_cents > 0
                        ? `${taka(openBill.balance_cents)} due`
                        : openBill.balance_cents < 0
                          ? `${taka(-openBill.balance_cents)} advance held`
                          : "nothing due"
                    }.`
                  : ""}
              </p>
            )}
            <div className="grid gap-3 rounded-lg border border-pos-line p-3">
              <div>
                <p className="text-sm font-semibold">Advance payment (optional)</p>
                <p className="text-xs text-pos-muted">
                  Record money taken now. It will show on the guest bill and reduce the balance.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {paymentMethods.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={advanceMethod === m.id}
                    onClick={() => setAdvanceMethod(m.id)}
                    className={`h-10 rounded-full border px-4 text-sm ${advanceMethod === m.id ? "border-pos-ocean bg-pos-ocean text-white" : "border-pos-line bg-white"}`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="wi-advance">Amount (৳)</Label>
                  <Input
                    id="wi-advance"
                    inputMode="decimal"
                    placeholder="0"
                    className="h-11 text-base tabular-nums sm:text-sm"
                    value={advance}
                    onChange={(e) => setAdvance(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="wi-advance-ref">{advanceMethodInfo.refLabel}</Label>
                  <Input
                    id="wi-advance-ref"
                    className="h-11 text-base sm:text-sm"
                    value={advanceRef}
                    maxLength={60}
                    onChange={(e) => setAdvanceRef(e.target.value)}
                  />
                </div>
              </div>
              {advanceCents !== null && advanceCents > 0 && advanceCents <= total && (
                <p className="text-sm text-pos-muted">
                  Balance after advance:{" "}
                  <span className="font-semibold text-pos-ink">{taka(total - advanceCents)}</span>
                </p>
              )}
              {advance.trim() && drawer.data === false && (
                <p className="text-sm text-amber-800">
                  Cash drawer is closed. Open it in Cash before taking an advance.
                </p>
              )}
            </div>
            {arrivingToday && dirtyChosen.length > 0 && (
              <label className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={dirtyConfirmed}
                  onChange={(e) => setDirtyConfirmed(e.target.checked)}
                />
                <span>
                  Room {dirtyChosen.map((r) => r.room_name).join(", ")} needs cleaning. I understand
                  and still want to check the guest in.
                </span>
              </label>
            )}
            <GuestWarningBanner phone={phone} />
          </>
        )}

        {problem && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
            {problem}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-pos-line pt-4">
          <p>
            <span className="text-xs text-pos-muted">
              Room total{seasonal ? " · includes seasonal / weekend prices" : ""}
            </span>
            <span className="block text-2xl font-semibold tabular-nums">{taka(total)}</span>
          </p>
          {step === 1 ? (
            <Button
              onClick={next}
              disabled={chosen.length === 0 || !validDates}
              className="h-11 gap-2 bg-pos-ocean px-6 text-white hover:bg-pos-ocean/90"
            >
              Next <ArrowRight size={16} />
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                onClick={() => setStep(1)}
                disabled={action.isPending}
                className="h-11 gap-1.5 px-3"
              >
                <ArrowLeft size={16} /> Back
              </Button>
              <Button
                variant={arrivingToday ? "outline" : "default"}
                onClick={() => submit("book")}
                disabled={action.isPending}
                className={`h-11 gap-2 px-5 ${arrivingToday ? "" : "bg-pos-ocean text-white hover:bg-pos-ocean/90"}`}
              >
                {action.isPending && action.variables === "book" ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <CalendarPlus size={16} />
                )}{" "}
                {arrivingToday ? "Book only" : "Save booking"}
              </Button>
              {arrivingToday && (
                <Button
                  onClick={() => submit("check_in")}
                  disabled={action.isPending}
                  className="h-11 gap-2 bg-pos-ocean px-6 text-white hover:bg-pos-ocean/90"
                >
                  {action.isPending && action.variables === "check_in" ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    <UserPlus size={16} />
                  )}{" "}
                  Check in now
                </Button>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
