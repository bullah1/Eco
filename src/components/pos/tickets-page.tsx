// Travel desk in the POS: ticket requests from the website.
// New -> price told on the phone -> on the guest's bill (paid there) -> ticket given.

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { LoaderCircle, MessageCircle, Phone, Ticket, X } from "lucide-react";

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
  parseTaka,
  paymentMethods,
  posError,
  rpc,
  shortDate,
  shortDateTime,
  taka,
  usePosAction,
  type PaymentMethod,
} from "@/lib/pos";
import { useDrawerOpen } from "@/lib/pos-cash";
import { kindLabel, ticketStatusLabel, type TicketStatus } from "@/lib/tickets";
import { LoadState, PageTitle, Panel } from "./pos-shell";

export type TicketRequest = {
  id: string;
  request_no: string;
  kind: string;
  from_place: string;
  to_place: string;
  travel_date: string;
  return_date: string | null;
  passengers: number;
  seat_class: string;
  guest_name: string;
  guest_phone: string;
  guest_email: string;
  note: string;
  booking_ref: string;
  status: TicketStatus;
  ticket_price_cents: number;
  service_cents: number;
  account_id: string | null;
  ticket_ref: string;
  staff_note: string;
  handled_by_name: string;
  created_at: string;
};

export function useTicketRequests(enabled = true) {
  return useQuery({
    queryKey: ["pos", "ticket-requests"],
    enabled,
    refetchInterval: 30_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from("ticket_requests")
        .select("*")
        .or(`status.in.(new,quoted,billed),created_at.gte.${since}`)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) {
        if (/ticket_requests/.test(error.message)) return [] as TicketRequest[];
        throw error;
      }
      return (data ?? []).map((t) => ({
        ...t,
        status: t.status as TicketStatus,
        ticket_price_cents: Number(t.ticket_price_cents),
        service_cents: Number(t.service_cents),
      })) as TicketRequest[];
    },
  });
}

const TABS: { id: TicketStatus | "open"; label: string }[] = [
  { id: "open", label: "To do" },
  { id: "issued", label: "Given" },
  { id: "cancelled", label: "Cancelled" },
];

const statusTone: Record<TicketStatus, string> = {
  new: "bg-amber-100 text-amber-900",
  quoted: "bg-sky-100 text-sky-900",
  billed: "bg-pos-teal-soft text-pos-ocean",
  issued: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-red-50 text-red-800",
};

const waNumber = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.startsWith("880") ? d : d.startsWith("0") ? `88${d}` : d;
};

export function TicketsPage() {
  const q = useTicketRequests();
  const [tab, setTab] = useState<TicketStatus | "open">("open");
  const [search, setSearch] = useState("");
  const [quoting, setQuoting] = useState<TicketRequest | null>(null);
  const [issuing, setIssuing] = useState<TicketRequest | null>(null);
  const [cancelling, setCancelling] = useState<TicketRequest | null>(null);
  const rows = q.data ?? [];
  const open = rows.filter((r) => ["new", "quoted", "billed"].includes(r.status));
  const shown = useMemo(() => {
    const base = tab === "open" ? open : rows.filter((r) => r.status === tab);
    const s = search.trim().toLowerCase();
    return base
      .filter(
        (r) =>
          !s ||
          r.request_no.toLowerCase().includes(s) ||
          r.guest_name.toLowerCase().includes(s) ||
          r.guest_phone.replace(/\D/g, "").includes(s.replace(/\D/g, "") || "~"),
      )
      .sort((a, b) =>
        tab === "open"
          ? a.travel_date.localeCompare(b.travel_date) || a.created_at.localeCompare(b.created_at)
          : b.created_at.localeCompare(a.created_at),
      );
  }, [rows, open, tab, search]);
  const count = (s: TicketStatus) => open.filter((r) => r.status === s).length;
  const earned = rows.filter((r) => r.status === "issued").reduce((s, r) => s + r.service_cents, 0);

  const bill = usePosAction((id: string) => rpc(supabase.rpc("pos_ticket_bill", { p_id: id })));

  return (
    <>
      <PageTitle
        title="Tickets"
        sub="Bus, flight, ship, speedboat and boat requests from the website. Call the guest with the price, put it on their bill, take payment there, then give the ticket."
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["New", count("new"), "call these guests"],
            ["Price told", count("quoted"), "waiting for a yes"],
            ["On bill", count("billed"), "buy and give the ticket"],
            ["Service earned", taka(earned), "tickets given, last 90 days"],
          ] as const
        ).map(([l, v, s]) => (
          <div key={l} className="rounded-xl border border-pos-line bg-white p-4">
            <p className="text-xs text-pos-muted">{l}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p>
            <p className="text-xs text-pos-muted">{s}</p>
          </div>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="tablist" className="flex gap-1 rounded-lg border border-pos-line bg-white p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`h-9 rounded-md px-4 text-sm ${tab === t.id ? "bg-pos-ocean text-white" : "text-pos-muted hover:text-pos-ink"}`}
            >
              {t.label}
              {t.id === "open" && open.length > 0 && (
                <span className="ml-1.5 tabular-nums opacity-80">{open.length}</span>
              )}
            </button>
          ))}
        </div>
        <Input
          aria-label="Search tickets"
          placeholder="Search name, mobile or TK no."
          className="h-10 max-w-xs bg-white"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
      {q.data && shown.length === 0 && (
        <Panel>
          <p className="py-8 text-center text-sm text-pos-muted">
            {tab === "open"
              ? "No ticket requests waiting. Guests ask on the website's Tickets page."
              : "Nothing here yet."}
          </p>
        </Panel>
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {shown.map((r) => (
          <li key={r.id} className="flex flex-col rounded-xl border border-pos-line bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold">
                    {kindLabel(r.kind)} · {r.passengers} {r.passengers === 1 ? "person" : "people"}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusTone[r.status]}`}
                  >
                    {ticketStatusLabel[r.status]}
                  </span>
                </p>
                <p className="mt-0.5 text-sm">
                  {r.from_place || "–"} → {r.to_place || "–"}
                  {r.seat_class ? ` · ${r.seat_class}` : ""}
                </p>
                <p className="text-sm font-medium text-pos-ocean">
                  {shortDate(r.travel_date)}
                  {r.return_date ? ` · back ${shortDate(r.return_date)}` : ""}
                </p>
              </div>
              <span className="shrink-0 text-xs text-pos-muted tabular-nums">{r.request_no}</span>
            </div>
            {r.status !== "cancelled" && <Progress status={r.status} />}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-pos-ground/60 px-3 py-2 text-sm">
              <span className="font-medium">{r.guest_name}</span>
              <a
                href={`tel:${r.guest_phone}`}
                className="inline-flex items-center gap-1 text-pos-ocean hover:underline"
              >
                <Phone size={13} /> {r.guest_phone}
              </a>
              <a
                href={`https://wa.me/${waNumber(r.guest_phone)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-pos-teal hover:underline"
              >
                <MessageCircle size={13} /> WhatsApp
              </a>
              {r.booking_ref && (
                <span className="text-xs text-pos-muted">Room booking {r.booking_ref}</span>
              )}
            </div>
            {r.note && <p className="mt-2 text-sm text-pos-muted">“{r.note}”</p>}
            {r.ticket_price_cents > 0 && (
              <p className="mt-2 text-sm tabular-nums">
                Ticket {taka(r.ticket_price_cents)} + service {taka(r.service_cents)} ={" "}
                <span className="font-semibold">
                  {taka(r.ticket_price_cents + r.service_cents)}
                </span>
              </p>
            )}
            {r.ticket_ref && (
              <p className="mt-1 text-sm">
                Ticket / PNR: <span className="font-medium">{r.ticket_ref}</span>
              </p>
            )}
            {r.staff_note && <p className="mt-1 text-xs text-pos-muted">Note: {r.staff_note}</p>}
            <p className="mt-1 text-[11px] text-pos-muted">
              Asked {shortDateTime(r.created_at)}
              {r.handled_by_name ? ` · ${r.handled_by_name}` : ""}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-pos-line pt-3">
              {(r.status === "new" || r.status === "quoted") && (
                <Button
                  variant={r.status === "new" ? "default" : "outline"}
                  className={`h-10 ${r.status === "new" ? "bg-pos-ocean text-white hover:bg-pos-ocean/90" : ""}`}
                  onClick={() => setQuoting(r)}
                >
                  {r.status === "new" ? "Save price" : "Change price"}
                </Button>
              )}
              {r.status === "quoted" && (
                <Button
                  className="h-10 bg-pos-ocean text-white hover:bg-pos-ocean/90"
                  disabled={bill.isPending}
                  onClick={() =>
                    bill.mutate(r.id, {
                      onSuccess: () =>
                        toast.success(
                          `${r.request_no} is on ${r.guest_name}'s bill. Take payment there.`,
                        ),
                      onError: (e) => toast.error(posError(e)),
                    })
                  }
                >
                  Guest agreed · put on bill
                </Button>
              )}
              {r.status === "billed" && r.account_id && (
                <Button asChild variant="outline" className="h-10">
                  <Link to="/pos/account/$id" params={{ id: r.account_id }}>
                    Open bill · take payment
                  </Link>
                </Button>
              )}
              {r.status === "billed" && (
                <Button
                  className="h-10 bg-pos-ocean text-white hover:bg-pos-ocean/90"
                  onClick={() => setIssuing(r)}
                >
                  <Ticket size={15} /> Ticket given
                </Button>
              )}
              {["new", "quoted", "billed"].includes(r.status) && (
                <Button
                  variant="ghost"
                  className="ml-auto h-10 text-red-700"
                  onClick={() => setCancelling(r)}
                >
                  <X size={15} /> Cancel
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <QuoteDialog req={quoting} onClose={() => setQuoting(null)} />
      <IssueDialog req={issuing} onClose={() => setIssuing(null)} />
      <CancelDialog req={cancelling} onClose={() => setCancelling(null)} />
    </>
  );
}

function QuoteDialog({ req, onClose }: { req: TicketRequest | null; onClose: () => void }) {
  const [price, setPrice] = useState("");
  const [service, setService] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!req) return;
    setPrice(req.ticket_price_cents ? String(req.ticket_price_cents / 100) : "");
    setService(req.service_cents ? String(req.service_cents / 100) : "");
    setNote(req.staff_note);
  }, [req]);
  const p = parseTaka(price);
  const s = service.trim() === "" || Number(service) === 0 ? 0 : parseTaka(service);
  const run = usePosAction(() =>
    rpc(
      supabase.rpc("pos_ticket_quote", {
        p_id: req!.id,
        p_ticket_cents: p!,
        p_service_cents: s ?? 0,
        p_note: note.trim(),
      }),
    ),
  );
  return (
    <Dialog open={Boolean(req)} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        {req && (
          <>
            <DialogHeader>
              <DialogTitle>Price for {req.request_no}</DialogTitle>
              <DialogDescription>
                {kindLabel(req.kind)}, {req.passengers} people, {shortDate(req.travel_date)}. Save
                what you told {req.guest_name} on the phone.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="tq-price">Ticket price, all people (৳)</Label>
                <Input
                  id="tq-price"
                  autoFocus
                  inputMode="decimal"
                  className="h-11 text-base tabular-nums"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="tq-service">Our service charge (৳)</Label>
                <Input
                  id="tq-service"
                  inputMode="decimal"
                  placeholder="0"
                  className="h-11 text-base tabular-nums"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                />
              </div>
            </div>
            <p className="text-sm">
              Guest pays{" "}
              <span className="font-semibold tabular-nums">{taka((p ?? 0) + (s ?? 0))}</span>
            </p>
            <Input
              aria-label="Note"
              placeholder="Note (ship name, time, seats…)"
              className="h-11 text-base sm:text-sm"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              className="h-11 bg-pos-ocean text-white hover:bg-pos-ocean/90"
              disabled={!p || s === null || run.isPending}
              onClick={() =>
                run.mutate(undefined, {
                  onSuccess: () => {
                    toast.success("Price saved");
                    onClose();
                  },
                  onError: (e) => toast.error(posError(e)),
                })
              }
            >
              {run.isPending ? <LoaderCircle size={16} className="animate-spin" /> : "Save price"}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function IssueDialog({ req, onClose }: { req: TicketRequest | null; onClose: () => void }) {
  const drawer = useDrawerOpen(Boolean(req));
  const [ref, setRef] = useState("");
  const [record, setRecord] = useState(true);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [payRef, setPayRef] = useState("");
  const [fromDrawer, setFromDrawer] = useState(false);
  useEffect(() => {
    if (!req) return;
    setRef("");
    setRecord(true);
    setMethod("cash");
    setPayRef("");
    setFromDrawer(false);
  }, [req]);
  const m = paymentMethods.find((x) => x.id === method)!;
  const run = usePosAction(() =>
    rpc(
      supabase.rpc("pos_ticket_issue", {
        p_id: req!.id,
        p_ticket_ref: ref.trim(),
        p_record_cost: record,
        p_method: method,
        p_reference: payRef.trim(),
        p_from_drawer: record && method === "cash" && fromDrawer && drawer.data === true,
      }),
    ),
  );
  return (
    <Dialog open={Boolean(req)} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        {req && (
          <>
            <DialogHeader>
              <DialogTitle>Ticket given · {req.request_no}</DialogTitle>
              <DialogDescription>
                Save the ticket number so anyone at the desk can find it.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="ti-ref">Ticket / PNR number</Label>
              <Input
                id="ti-ref"
                autoFocus
                className="h-11 text-base"
                value={ref}
                maxLength={120}
                onChange={(e) => setRef(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={record}
                onChange={(e) => setRecord(e.target.checked)}
              />
              Save the {taka(req.ticket_price_cents)} we paid for it as a Transport expense
            </label>
            {record && (
              <>
                <div className="grid grid-cols-5 gap-1.5">
                  {paymentMethods.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      aria-pressed={method === x.id}
                      onClick={() => setMethod(x.id)}
                      className={`h-10 rounded-lg text-[12.5px] font-medium ${method === x.id ? "bg-pos-ocean text-white" : "border border-pos-line"}`}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
                {method === "cash" ? (
                  drawer.data ? (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={fromDrawer}
                        onChange={(e) => setFromDrawer(e.target.checked)}
                      />
                      Paid from the cash drawer
                    </label>
                  ) : null
                ) : (
                  <Input
                    aria-label={m.refLabel}
                    placeholder={m.refLabel}
                    className="h-11 text-base sm:text-sm"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                  />
                )}
              </>
            )}
            <Button
              className="h-11 bg-pos-ocean text-white hover:bg-pos-ocean/90"
              disabled={ref.trim().length < 2 || run.isPending}
              onClick={() =>
                run.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(`${req.request_no} done`);
                    onClose();
                  },
                  onError: (e) => toast.error(posError(e)),
                })
              }
            >
              {run.isPending ? <LoaderCircle size={16} className="animate-spin" /> : "Save"}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({ req, onClose }: { req: TicketRequest | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [req]);
  const run = usePosAction(() =>
    rpc(supabase.rpc("pos_ticket_cancel", { p_id: req!.id, p_reason: reason.trim() })),
  );
  return (
    <Dialog open={Boolean(req)} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        {req && (
          <>
            <DialogHeader>
              <DialogTitle>Cancel {req.request_no}?</DialogTitle>
              <DialogDescription>
                {req.status === "billed"
                  ? "It is on the guest's bill. Remove the ticket line from the bill first, then cancel."
                  : "The guest did not want it, or no seats were left."}
              </DialogDescription>
            </DialogHeader>
            <Input
              aria-label="Reason"
              placeholder="Reason"
              className="h-11 text-base sm:text-sm"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Button
              className="h-11 bg-red-700 text-white hover:bg-red-800"
              disabled={reason.trim().length < 3 || run.isPending}
              onClick={() =>
                run.mutate(undefined, {
                  onSuccess: () => {
                    toast.success(`${req.request_no} cancelled`);
                    onClose();
                  },
                  onError: (e) => toast.error(posError(e)),
                })
              }
            >
              Cancel request
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const STEPS: { s: TicketStatus; label: string }[] = [
  { s: "new", label: "Call guest" },
  { s: "quoted", label: "Price told" },
  { s: "billed", label: "Paid on bill" },
  { s: "issued", label: "Ticket given" },
];

/** Where this request is: call → price → bill → ticket. */
function Progress({ status }: { status: TicketStatus }) {
  const at = STEPS.findIndex((x) => x.s === status);
  return (
    <ol className="mt-3 grid grid-cols-4 gap-1" aria-label="Progress">
      {STEPS.map((x, i) => (
        <li key={x.s} className="grid gap-1">
          <span className={`h-1.5 rounded-full ${i <= at ? "bg-pos-ocean" : "bg-pos-line"}`} />
          <span
            className={`text-[11px] ${i === at ? "font-semibold text-pos-ocean" : "text-pos-muted"}`}
          >
            {x.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
