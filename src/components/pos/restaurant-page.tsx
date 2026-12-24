import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ChefHat,
  LayoutGrid,
  List,
  PauseCircle,
  Undo2,
  LoaderCircle,
  Minus,
  MoreHorizontal,
  Plus,
  Printer,
  Search,
  StickyNote,
  UserRound,
  Wallet,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  changeDue,
  parseTaka,
  paymentMethods,
  phoneKey,
  phoneOk,
  posError,
  rpc,
  shortDateTime,
  taka,
  useAccounts,
  usePosAction,
  type AccountRow,
  type PaymentMethod,
} from "@/lib/pos";
import {
  groupMenu,
  ticketPlace,
  ticketTotal,
  lineKey,
  goesToKitchen,
  ticketDue,
  sortByBest,
  useBestSellers,
  useKnownCustomers,
  useRestaurant,
  type MenuEntry,
  type Ticket,
  type TicketItem,
} from "@/lib/pos-restaurant";
import { LoadState, PageTitle, usePos } from "./pos-shell";

type Selection =
  { kind: "new" } | { kind: "table"; tableId: string } | { kind: "ticket"; id: string } | null;
const NEW_SALE: Selection = { kind: "new" };
type PrintDoc =
  | {
      type: "kot";
      kot: string;
      place: string;
      note: string;
      items: { name: string; qty: number }[];
      at: string;
    }
  | {
      type: "receipt";
      ticketNo: string;
      place: string;
      items: TicketItem[];
      total: number;
      method: string;
      at: string;
    }
  | null;

const AUTO_PRINT_KEY = "pos-auto-print-kot";

export function RestaurantPage() {
  const { isAdmin } = usePos();
  const queryClient = useQueryClient();
  const q = useRestaurant();
  const [sel, setSel] = useState<Selection>(NEW_SALE);
  // The customer for this sale, by mobile number (optional for a walk-in cash sale).
  const [custPhone, setCustPhone] = useState("");
  const [custName, setCustName] = useState("");
  const accounts = useAccounts();
  const searchRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const best = useBestSellers();
  const known = useKnownCustomers(phoneKey);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [hideOut, setHideOut] = useState(false);
  const [discText, setDiscText] = useState("");
  const [custOpen, setCustOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"pay" | "room" | "cancel" | "note" | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [pendingEnd, setPendingEnd] = useState<"pay" | "room" | "charge" | null>(null);
  const [charging, setCharging] = useState(false);
  const [showDiscount, setShowDiscount] = useState(false);
  const [printDoc, setPrintDoc] = useState<PrintDoc>(null);
  const [autoPrint, setAutoPrint] = useState(true);
  const [kitchenSend, setKitchenSend] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const ticketRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      setAutoPrint(window.localStorage.getItem(AUTO_PRINT_KEY) !== "0");
      setKitchenSend(window.localStorage.getItem("pos-kitchen-send") === "1");
      const v = window.localStorage.getItem("pos-view");
      if (v === "list" || v === "grid") setView(v);
      setHideOut(window.localStorage.getItem("pos-hide-out") === "1");
    } catch {
      /* storage unavailable */
    }
  }, []);
  useEffect(() => {
    if (!printDoc) return;
    const done = () => setPrintDoc(null);
    window.addEventListener("afterprint", done, { once: true });
    const t = window.setTimeout(() => window.print(), 60);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printDoc]);

  const tables = q.data?.tables ?? [];
  const tickets = q.data?.tickets ?? [];
  const menu = q.data?.menu ?? [];
  const ticket: Ticket | null =
    sel?.kind === "ticket"
      ? (tickets.find((t) => t.id === sel.id) ?? null)
      : sel?.kind === "table"
        ? (tickets.find((t) => t.table_id === sel.tableId) ?? null)
        : null;
  ticketRef.current = ticket?.id ?? (sel?.kind === "ticket" ? sel.id : null);

  // Reset local edits when switching orders.
  const selKey = sel
    ? sel.kind === "table"
      ? `t:${sel.tableId}`
      : sel.kind === "ticket"
        ? `k:${sel.id}`
        : "new"
    : "";
  useEffect(() => setLocal({}), [selKey]);
  // Show the customer of the order that is open.
  const ticketId = ticket?.id ?? null;
  useEffect(() => {
    if (sel?.kind === "new") return;
    setCustPhone(ticket?.guest_phone ?? "");
    setCustName(ticket?.label ?? "");
    setDiscText(ticket?.discount_cents ? String(ticket.discount_cents / 100) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId, selKey]);

  const custKey = phoneKey(custPhone);
  const custBill =
    custKey.length >= 10
      ? (accounts.data ?? []).find(
          (a) => a.status === "open" && phoneKey(a.guest_phone) === custKey,
        )
      : undefined;

  function newSale() {
    setSel(NEW_SALE);
    setGuestMode(false);
    setCustPhone("");
    setCustName("");
    setDiscText("");
    setSearch("");
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }

  function startTable(tableId: string) {
    const open = tickets.find((t) => t.table_id === tableId);
    setGuestMode(false);
    setSel(open ? { kind: "ticket", id: open.id } : { kind: "table", tableId });
    setCustPhone(open?.guest_phone ?? "");
    setCustName(open?.label ?? "");
    setDiscText(open?.discount_cents ? String(open.discount_cents / 100) : "");
  }

  function startGuest() {
    setSel(NEW_SALE);
    setGuestMode(true);
    window.setTimeout(() => phoneRef.current?.focus(), 0);
  }

  function startCounter() {
    setSel(NEW_SALE);
    setGuestMode(false);
    setCustPhone("");
    setCustName("");
  }

  /** Save the mobile number and name on the open order. */
  async function saveCustomer() {
    const id = ticketRef.current;
    if (!id) return;
    const t = tickets.find((x) => x.id === id);
    const phone = custPhone.trim();
    const name = custName.trim();
    try {
      if (phone !== (t?.guest_phone ?? "")) {
        if (phone && !phoneOk(phone)) return;
        await rpc(supabase.rpc("pos_ticket_set_phone", { p_ticket: id, p_phone: phone }));
      }
      if (name !== (t?.label ?? ""))
        await rpc(
          supabase.rpc("pos_ticket_set_note", {
            p_ticket: id,
            p_label: name,
            p_note: t?.note ?? "",
          }),
        );
      void queryClient.invalidateQueries({ queryKey: ["pos", "restaurant"] });
    } catch (e) {
      toast.error(posError(e));
    }
  }

  // A ticket that closed elsewhere (another device) drops the selection.
  useEffect(() => {
    if (
      sel?.kind === "ticket" &&
      q.data &&
      !tickets.some((t) => t.id === sel.id) &&
      pending.current === 0
    )
      newSale();
  }, [q.data, sel, tickets]);

  const lines = useMemo(() => {
    const byMenu = new Map<string, TicketItem>();
    for (const i of ticket?.items ?? []) {
      const k = lineKey(i);
      if (k) byMenu.set(k, i);
    }
    const out: (TicketItem & { localOnly?: boolean })[] = [];
    for (const i of ticket?.items ?? []) {
      const k = lineKey(i);
      const qty = k && k in local ? local[k]! : i.quantity;
      if (qty > 0 || i.sent_qty > 0) out.push({ ...i, quantity: qty });
    }
    for (const [menuId, qty] of Object.entries(local)) {
      if (byMenu.has(menuId) || qty <= 0) continue;
      const m = menu.find((x) => x.id === menuId);
      if (m)
        out.push({
          id: `local-${menuId}`,
          menu_item_id: m.stock ? null : menuId,
          stock_item_id: m.stock ? menuId : null,
          name: m.name,
          unit_price_cents: m.price_cents,
          quantity: qty,
          sent_qty: 0,
          created_at: new Date().toISOString(),
          localOnly: true,
        });
    }
    return out;
  }, [ticket, local, menu]);

  const subtotal = ticketTotal(lines);
  const discount = Math.min(ticket?.discount_cents ?? 0, subtotal);
  const total = Math.max(0, subtotal - discount);
  const knownCust = custKey.length >= 7 ? known.data?.find((c) => c.key === custKey) : undefined;
  const custQuery = custPhone.trim() || custName.trim();
  const suggestions =
    custOpen && custQuery.length >= 2
      ? (known.data ?? [])
          .filter((c) => {
            const d = custPhone.replace(/\D/g, "");
            return (
              (d.length >= 3 && c.key.includes(phoneKey(custPhone))) ||
              (!custPhone.trim() &&
                custName.trim().length >= 2 &&
                c.name.toLowerCase().includes(custName.trim().toLowerCase()))
            );
          })
          .filter((c) => c.key !== custKey)
          .slice(0, 6)
      : [];

  async function saveDiscount() {
    const id = ticketRef.current;
    if (!id) return;
    const t = tickets.find((x) => x.id === id);
    const cents = discText.trim() === "" || Number(discText) === 0 ? 0 : parseTaka(discText);
    if (cents === null) {
      toast.error("Check the discount");
      return;
    }
    if (cents === (t?.discount_cents ?? 0)) return;
    try {
      await queue.current;
      await rpc(supabase.rpc("pos_ticket_set_discount", { p_ticket: id, p_discount_cents: cents }));
      await queryClient.invalidateQueries({ queryKey: ["pos", "restaurant"] });
    } catch (e) {
      toast.error(posError(e));
      setDiscText(t?.discount_cents ? String(t.discount_cents / 100) : "");
    }
  }

  function holdSale() {
    if (!ticket) return newSale();
    toast.success(`${ticket.ticket_no} is on hold. Open it again from the top row.`);
    newSale();
  }

  async function openPay() {
    if (!ticket || subtotal <= 0) return;
    await saveCustomer();
    await saveDiscount();
    await afterQueue();
    setDialog("pay");
  }

  async function chargeKnownGuest() {
    if (!ticket || !custBill || subtotal <= 0 || charging) return;
    setCharging(true);
    try {
      await saveCustomer();
      await saveDiscount();
      await afterQueue();
      await rpc(
        supabase.rpc("pos_ticket_charge_room", { p_ticket: ticket.id, p_account: custBill.id }),
      );
      toast.success(`${taka(total)} added to ${custBill.guest_name}'s bill`);
      newSale();
    } catch (e) {
      toast.error(posError(e));
    } finally {
      setCharging(false);
    }
  }

  async function proceedEnd(action: "pay" | "room" | "charge") {
    if (action === "pay") return openPay();
    if (action === "charge") return chargeKnownGuest();
    await saveCustomer();
    await saveDiscount();
    await afterQueue();
    setDialog("room");
  }

  function requestEnd(action: "pay" | "room" | "charge") {
    if (!ticket || subtotal <= 0) return;
    if (kitchenSend && newCount > 0) {
      setPendingEnd(action);
      return;
    }
    void proceedEnd(action);
  }

  // Keyboard: F2 search, F4 customer, F9 pay.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog || returning) return;
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        phoneRef.current?.focus();
      } else if (e.key === "F9") {
        e.preventDefault();
        void openPay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const newCount = lines
    .filter((l) => goesToKitchen(l, menu))
    .reduce((s, l) => s + Math.max(0, l.quantity - l.sent_qty), 0);
  const place = ticket
    ? ticketPlace(ticket, tables)
    : sel?.kind === "table"
      ? (tables.find((t) => t.id === sel.tableId)?.name ?? "")
      : "";
  const qtyOf = (menuId: string) => lines.find((l) => lineKey(l) === menuId)?.quantity ?? 0;
  const sentOf = (menuId: string) => lines.find((l) => lineKey(l) === menuId)?.sent_qty ?? 0;

  function setQty(m: Pick<MenuEntry, "id" | "name">, qty: number) {
    if (!sel) return;
    const shopItem = menu.find((x) => x.id === m.id)?.stock;
    if (shopItem && qty > shopItem.left) {
      toast.error(`Only ${shopItem.left} ${shopItem.unit} of ${m.name} is in stock`);
      return;
    }
    const sent = sentOf(m.id);
    if (qty < sent && !isAdmin) {
      toast.error(`${m.name} × ${sent} already went to the kitchen. Only an admin can take it off`);
      return;
    }
    setLocal((l) => ({ ...l, [m.id]: qty }));
    pending.current += 1;
    const tableId = sel.kind === "table" ? sel.tableId : null;
    queue.current = queue.current
      .then(async () => {
        let id = ticketRef.current;
        if (!id) {
          id = await rpc(
            tableId
              ? supabase.rpc("pos_open_ticket", { p_table: tableId, p_label: "" })
              : supabase.rpc("pos_open_counter_ticket", {
                  p_label: custName.trim(),
                  p_phone: phoneOk(custPhone) ? custPhone.trim() : "",
                }),
          );
          ticketRef.current = id;
          setSel({ kind: "ticket", id: id! });
        }
        await rpc(
          shopItem
            ? supabase.rpc("pos_ticket_set_stock_item", {
                p_ticket: id!,
                p_item: m.id,
                p_quantity: qty,
              })
            : supabase.rpc("pos_ticket_set_item", {
                p_ticket: id!,
                p_menu_item: m.id,
                p_quantity: qty,
              }),
        );
      })
      .catch((e) => {
        toast.error(posError(e));
        setLocal((l) => {
          const next = { ...l };
          delete next[m.id];
          return next;
        });
      })
      .finally(async () => {
        pending.current -= 1;
        if (pending.current === 0) {
          await queryClient.invalidateQueries({ queryKey: ["pos", "restaurant"] });
          setLocal({});
        }
      });
  }

  async function afterQueue() {
    await queue.current;
    await queryClient.invalidateQueries({ queryKey: ["pos", "restaurant"] });
  }

  async function sendKot() {
    if (!ticketRef.current) return;
    setBusy(true);
    try {
      await afterQueue();
      const fresh = queryClient.getQueryData<ReturnType<typeof useRestaurant>["data"]>([
        "pos",
        "restaurant",
      ]);
      const t = fresh?.tickets.find((x) => x.id === ticketRef.current);
      const items = (t?.items ?? [])
        .filter((i) => goesToKitchen(i, menu) && i.quantity > i.sent_qty)
        .map((i) => ({ name: i.name, qty: i.quantity - i.sent_qty }));
      const kot = await rpc(supabase.rpc("pos_send_kot", { p_ticket: ticketRef.current }));
      toast.success(`Sent to the kitchen (${kot})`);
      if (autoPrint && kot)
        setPrintDoc({
          type: "kot",
          kot,
          place: t ? ticketPlace(t, fresh?.tables ?? []) : place,
          note: t?.note ?? "",
          items,
          at: new Date().toISOString(),
        });
    } catch (e) {
      toast.error(posError(e));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["pos"] });
    }
  }

  const categories = useMemo(() => groupMenu(menu).map(([c]) => c), [menu]);
  const shownMenu = useMemo(() => {
    const groups = groupMenu(menu, search);
    let list = (category && !search ? groups.filter(([c]) => c === category) : groups).flatMap(
      ([, l]) => l,
    );
    if (hideOut) list = list.filter((m) => !m.stock || m.stock.left > 0);
    // Best sellers first on "All", like a shop counter.
    if (!category && !search && best.data) list = sortByBest(list, best.data);
    return list;
  }, [menu, search, category, hideOut, best.data]);

  const counterTickets = tickets.filter((t) => !t.table_id);

  return (
    <>
      <div className="print:hidden">
        <PageTitle
          title="Restaurant"
          sub="Choose table, room guest or counter. Pay now, or add it to the guest bill."
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="h-10 gap-1.5">
                  <MoreHorizontal size={16} /> More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="font-sans">
                {isAdmin && (
                  <DropdownMenuItem onClick={() => setReturning(true)}>
                    <Undo2 size={15} /> Return item
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    const next = !autoPrint;
                    setAutoPrint(next);
                    try {
                      window.localStorage.setItem(AUTO_PRINT_KEY, next ? "1" : "0");
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  {autoPrint ? "✓ " : ""}Print kitchen slip when sending
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
        <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />

        {q.data && (
          <>
            <section
              aria-label="Start an order"
              className="mb-3 rounded-xl border border-pos-line bg-white p-3"
            >
              <p className="mb-2 text-sm font-semibold">Who is this order for?</p>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant={sel?.kind === "table" ? "default" : "outline"}
                  className={`h-11 ${sel?.kind === "table" ? "bg-pos-ocean text-white hover:bg-pos-ocean/90" : ""}`}
                  onClick={() => {
                    const firstFree = tables.find(
                      (t) => !tickets.some((ticketRow) => ticketRow.table_id === t.id),
                    );
                    if (firstFree) startTable(firstFree.id);
                  }}
                >
                  Table
                </Button>
                <Button
                  type="button"
                  variant={guestMode ? "default" : "outline"}
                  className={`h-11 ${guestMode ? "bg-pos-ocean text-white hover:bg-pos-ocean/90" : ""}`}
                  onClick={startGuest}
                >
                  Room / guest
                </Button>
                <Button
                  type="button"
                  variant={sel?.kind === "new" && !guestMode ? "default" : "outline"}
                  className={`h-11 ${sel?.kind === "new" && !guestMode ? "bg-pos-ocean text-white hover:bg-pos-ocean/90" : ""}`}
                  onClick={startCounter}
                >
                  Counter
                </Button>
              </div>
              {(sel?.kind === "table" || ticket?.table_id) && (
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Tables">
                  {tables.map((t) => {
                    const open = tickets.find((ticketRow) => ticketRow.table_id === t.id);
                    const active =
                      (sel?.kind === "table" && sel.tableId === t.id) || ticket?.table_id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => startTable(t.id)}
                        className={`h-10 shrink-0 rounded-lg border px-3 text-sm font-medium ${
                          active
                            ? "border-pos-ocean bg-pos-ocean text-white"
                            : open
                              ? "border-pos-gold bg-[#fbf6ec] text-pos-ink"
                              : "border-pos-line bg-white hover:bg-pos-ground"
                        }`}
                      >
                        {t.name}
                        {open
                          ? ` · ${taka(ticketDue(open.items, open.discount_cents))}`
                          : " · free"}
                      </button>
                    );
                  })}
                </div>
              )}
              {guestMode && !ticket && (
                <p className="mt-2 text-sm text-pos-muted">
                  Enter the guest mobile number in the order panel, then tap the food. The bill will
                  be identified before you charge it.
                </p>
              )}
            </section>

            {/* Open sales: orders waiting for payment (food in the kitchen, guest still eating…) */}
            <div
              className="mb-3 flex items-center gap-2 overflow-x-auto pb-1"
              aria-label="Open sales"
            >
              <Button
                onClick={newSale}
                className={`h-10 shrink-0 gap-1.5 px-4 font-semibold ${sel?.kind === "new" ? "bg-pos-ocean text-white hover:bg-pos-ocean/90" : "border border-pos-ocean bg-white text-pos-ocean hover:bg-pos-ground"}`}
              >
                <Plus size={16} /> New sale
              </Button>
              {tickets.length === 0 ? (
                <span className="shrink-0 text-xs text-pos-muted">No open sales</span>
              ) : (
                tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSel({ kind: "ticket", id: t.id })}
                    aria-pressed={ticket?.id === t.id}
                    className={`flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-[13px] ${
                      ticket?.id === t.id
                        ? "border-pos-ocean bg-pos-ocean text-white"
                        : "border-pos-line bg-white hover:bg-pos-ground"
                    }`}
                  >
                    <span className="max-w-[160px] truncate font-medium">
                      {ticketPlace(t, tables)}
                    </span>
                    <span className="tabular-nums opacity-80">
                      {taka(ticketDue(t.items, t.discount_cents))}
                    </span>
                    <span className="opacity-70">
                      {t.items.some((i) => i.quantity > i.sent_qty && !i.stock_item_id)
                        ? "· not in kitchen"
                        : "· kitchen sent"}
                    </span>
                  </button>
                ))
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 pb-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0">
              {/* Menu */}
              <section
                aria-label="Menu"
                className="min-w-0 rounded-xl border border-pos-line bg-white p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-pos-line px-3 text-pos-muted sm:max-w-xs">
                    <Search size={16} />
                    <input
                      ref={searchRef}
                      aria-label="Search items"
                      placeholder="Search items"
                      className="min-w-0 flex-1 bg-transparent text-base text-pos-ink outline-none sm:text-sm"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && search.trim() && shownMenu[0]) {
                          e.preventDefault();
                          const m = shownMenu[0];
                          setQty(m, qtyOf(m.id) + 1);
                          setSearch("");
                        } else if (e.key === "Escape") setSearch("");
                      }}
                    />
                  </label>
                  <span className="hidden text-[11px] text-pos-muted md:inline"></span>
                  <div className="ml-auto flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-pos-muted">
                      <input
                        type="checkbox"
                        checked={hideOut}
                        onChange={(e) => {
                          setHideOut(e.target.checked);
                          try {
                            window.localStorage.setItem(
                              "pos-hide-out",
                              e.target.checked ? "1" : "0",
                            );
                          } catch {
                            /* ignore */
                          }
                        }}
                      />
                      Hide out of stock
                    </label>
                    <div
                      className="flex rounded-lg border border-pos-line p-0.5"
                      role="radiogroup"
                      aria-label="View"
                    >
                      {(
                        [
                          ["grid", LayoutGrid, "Grid"],
                          ["list", List, "List"],
                        ] as const
                      ).map(([v, Icon, label]) => (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={view === v}
                          aria-label={label}
                          onClick={() => {
                            setView(v);
                            try {
                              window.localStorage.setItem("pos-view", v);
                            } catch {
                              /* ignore */
                            }
                          }}
                          className={`grid size-8 place-items-center rounded-md ${view === v ? "bg-pos-ocean text-white" : "text-pos-muted"}`}
                        >
                          <Icon size={15} />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div
                  className="mt-3 flex gap-1.5 overflow-x-auto pb-1"
                  role="tablist"
                  aria-label="Menu sections"
                >
                  {[null, ...categories].map((c) => (
                    <button
                      key={c ?? "all"}
                      type="button"
                      role="tab"
                      aria-selected={category === c}
                      onClick={() => setCategory(c)}
                      className={`h-9 shrink-0 rounded-full px-3.5 text-[13px] ${category === c ? "bg-pos-ocean text-white" : "border border-pos-line hover:bg-pos-ground"}`}
                    >
                      {c ?? "All"}
                    </button>
                  ))}
                </div>
                {menu.length === 0 ? (
                  <p className="mt-4 text-sm text-pos-muted">
                    No dishes on the menu. Add them in the admin panel under Menu.
                  </p>
                ) : view === "list" ? (
                  <ul className="mt-3 divide-y divide-pos-line rounded-lg border border-pos-line">
                    {!category && !search && (best.data?.size ?? 0) > 0 && (
                      <li className="bg-pos-ground/60 px-3 py-1.5 text-[11px] text-pos-muted">
                        Best sellers first
                      </li>
                    )}
                    {shownMenu.map((m) => {
                      const qty = qtyOf(m.id);
                      const out = m.stock ? m.stock.left - qty <= 0 : false;
                      return (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => setQty(m, qty + 1)}
                            className={`flex w-full items-center gap-3 px-3 py-2 text-left ${qty > 0 ? "bg-pos-teal-soft/50" : "hover:bg-pos-ground"}`}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13.5px] font-medium">
                                {m.name}
                              </span>
                              <span className="text-[11px] text-pos-muted">{m.category}</span>
                            </span>
                            {m.stock && (
                              <span
                                className={`text-xs tabular-nums ${out ? "text-red-700" : "text-pos-muted"}`}
                              >
                                {Math.max(0, m.stock.left - qty)} {m.stock.unit}
                              </span>
                            )}
                            <span className="w-16 text-right text-sm font-semibold tabular-nums text-pos-ocean">
                              {taka(m.price_cents)}
                            </span>
                            {qty > 0 && (
                              <span className="grid h-6 min-w-6 place-items-center rounded-full bg-pos-ocean px-1.5 text-xs font-semibold text-white">
                                {qty}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                    {!category && !search && (best.data?.size ?? 0) > 0 && (
                      <p className="col-span-full -mb-1 text-[11px] text-pos-muted">
                        Best sellers first
                      </p>
                    )}
                    {shownMenu.map((m) => {
                      const qty = qtyOf(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!sel}
                          onClick={() => setQty(m, qty + 1)}
                          className={`relative flex min-h-[68px] flex-col justify-between gap-2 rounded-lg border p-3 text-left transition-colors disabled:opacity-50 ${
                            qty > 0
                              ? "border-pos-ocean bg-pos-teal-soft/50"
                              : "border-pos-line bg-white hover:bg-pos-ground"
                          }`}
                        >
                          <span className="pr-6 text-sm font-semibold leading-snug">{m.name}</span>
                          <span className="text-sm font-bold tabular-nums text-pos-ocean">
                            {taka(m.price_cents)}
                            {m.stock && (
                              <span
                                className={`ml-1.5 text-[11px] font-normal ${m.stock.left - qty <= 0 ? "text-red-700" : "text-pos-muted"}`}
                              >
                                · {Math.max(0, m.stock.left - qty)} left
                              </span>
                            )}
                          </span>
                          {qty > 0 && (
                            <span className="absolute right-2 top-2 grid h-6 min-w-6 place-items-center rounded-full bg-pos-ocean px-1.5 text-xs font-semibold text-white">
                              {qty}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Current order */}
              <section
                id="current-order"
                aria-label="Current order"
                className={`${sel ? "flex" : "hidden lg:flex"} min-h-[420px] flex-col rounded-xl border border-pos-line bg-white p-4 lg:sticky lg:top-6 lg:max-h-[calc(100svh-48px)]`}
              >
                {!sel ? (
                  <div className="m-auto text-center text-sm text-pos-muted">
                    <ChefHat className="mx-auto mb-2" size={26} strokeWidth={1.5} />
                    No order selected
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate text-lg font-semibold">
                          {ticket ? ticket.ticket_no : "New sale"}
                        </h2>
                        <p className="text-xs text-pos-muted">
                          {ticket
                            ? `Started ${shortDateTime(ticket.opened_at)}`
                            : "Tap or search an item to start"}
                        </p>
                        {ticket?.note && (
                          <p className="mt-1 rounded bg-pos-sand px-2 py-1 text-xs">
                            {ticket.note}
                          </p>
                        )}
                      </div>
                      {ticket && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label="More"
                              className="grid size-9 place-items-center rounded-md hover:bg-pos-ground"
                            >
                              <MoreHorizontal size={18} />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="font-sans">
                            <DropdownMenuItem onSelect={() => setDialog("note")}>
                              <StickyNote size={15} /> Name and note
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() =>
                                setPrintDoc({
                                  type: "receipt",
                                  ticketNo: ticket.ticket_no,
                                  place,
                                  items: lines,
                                  total,
                                  method: "Not paid yet",
                                  at: new Date().toISOString(),
                                })
                              }
                            >
                              <Printer size={15} /> Print bill
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-red-700"
                              onSelect={() => setDialog("cancel")}
                            >
                              <X size={15} /> Cancel order
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>

                    <div className="mt-3 grid gap-2 rounded-lg border border-pos-line bg-pos-ground/50 p-2.5">
                      <p className="text-xs font-medium text-pos-muted">
                        Guest bill (optional for counter sale)
                      </p>
                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                        <Input
                          ref={phoneRef}
                          aria-label="Customer mobile number"
                          placeholder="Guest mobile"
                          inputMode="tel"
                          className="h-10 bg-white text-base tabular-nums sm:text-sm"
                          value={custPhone}
                          onFocus={() => setCustOpen(true)}
                          onChange={(e) => {
                            setCustPhone(e.target.value);
                            setCustOpen(true);
                          }}
                          onBlur={() => {
                            window.setTimeout(() => setCustOpen(false), 150);
                            void saveCustomer();
                          }}
                        />
                        <Input
                          aria-label="Customer name"
                          placeholder={
                            custBill ? custBill.guest_name : knownCust?.name || "Guest name"
                          }
                          className="h-10 bg-white text-base sm:text-sm"
                          value={custName}
                          maxLength={60}
                          onFocus={() => setCustOpen(true)}
                          onChange={(e) => {
                            setCustName(e.target.value);
                            setCustOpen(true);
                          }}
                          onBlur={() => {
                            window.setTimeout(() => setCustOpen(false), 150);
                            void saveCustomer();
                          }}
                        />
                      </div>
                      {suggestions.length > 0 && (
                        <ul className="divide-y divide-pos-line overflow-hidden rounded-md border border-pos-line bg-white">
                          {suggestions.map((c) => (
                            <li key={c.key}>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setCustPhone(c.phone);
                                  setCustName(c.name);
                                  setCustOpen(false);
                                  window.setTimeout(() => void saveCustomer(), 0);
                                }}
                                className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-pos-ground"
                              >
                                <span className="min-w-0 truncate">
                                  <span className="font-medium tabular-nums">{c.phone}</span>{" "}
                                  <span className="text-pos-muted">{c.name}</span>
                                </span>
                                <span className="shrink-0 rounded-full bg-pos-gold/25 px-1.5 py-0.5 text-[10.5px] font-medium text-pos-gold-deep">
                                  {c.visits} {c.visits === 1 ? "visit" : "visits"}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {custBill ? (
                        <p className="flex items-center gap-1.5 text-xs text-pos-teal">
                          <UserRound size={13} />
                          <span className="truncate">
                            {custBill.guest_name} ·{" "}
                            {custBill.rooms.length ? custBill.rooms.join(", ") : "no room"} · bill{" "}
                            {custBill.account_no} open
                          </span>
                        </p>
                      ) : knownCust ? (
                        <p className="flex items-center gap-1.5 text-xs text-pos-teal">
                          <UserRound size={13} />
                          <span className="truncate">
                            {knownCust.name || "Known customer"} · {knownCust.visits}{" "}
                            {knownCust.visits === 1 ? "visit" : "visits"} · last{" "}
                            {shortDateTime(knownCust.last)}
                          </span>
                        </p>
                      ) : custPhone.replace(/\D/g, "").length >= 11 && !phoneOk(custPhone) ? (
                        <p className="text-xs text-red-700">Check the mobile number</p>
                      ) : (
                        <p className="text-xs text-pos-muted">
                          {custPhone.trim()
                            ? "New customer"
                            : "Walk-in. Add a number to put it on a bill."}
                        </p>
                      )}
                    </div>

                    <ul className="mt-3 min-h-0 flex-1 divide-y divide-pos-line overflow-y-auto">
                      {lines.length === 0 && (
                        <li className="py-8 text-center text-sm text-pos-muted">
                          Tap dishes on the menu
                        </li>
                      )}
                      {lines.map((l) => (
                        <li key={l.id} className="flex items-center gap-2 py-2">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-medium">
                              {l.name}
                            </span>
                            <span className="text-xs text-pos-muted tabular-nums">
                              {taka(l.unit_price_cents)}
                              {l.sent_qty > 0 && (
                                <span className="ml-1.5 text-pos-teal">
                                  · {l.sent_qty} in kitchen
                                </span>
                              )}
                              {l.stock_item_id && (
                                <span className="ml-1.5 text-pos-muted">· shop</span>
                              )}
                              {!l.stock_item_id && l.quantity > l.sent_qty && (
                                <span className="ml-1.5 text-pos-gold-deep">
                                  · {l.quantity - l.sent_qty} new
                                </span>
                              )}
                            </span>
                          </span>
                          <button
                            type="button"
                            aria-label={`One less ${l.name}`}
                            onClick={() =>
                              setQty({ id: lineKey(l)!, name: l.name }, l.quantity - 1)
                            }
                            disabled={!lineKey(l) || l.quantity <= 0}
                            className="grid size-9 place-items-center rounded-md border border-pos-line disabled:opacity-30"
                          >
                            <Minus size={14} />
                          </button>
                          <span className="w-6 text-center text-sm tabular-nums">{l.quantity}</span>
                          <button
                            type="button"
                            aria-label={`One more ${l.name}`}
                            onClick={() =>
                              setQty({ id: lineKey(l)!, name: l.name }, l.quantity + 1)
                            }
                            disabled={!lineKey(l)}
                            className="grid size-9 place-items-center rounded-md border border-pos-line disabled:opacity-30"
                          >
                            <Plus size={14} />
                          </button>
                          <span className="w-16 text-right text-sm font-medium tabular-nums">
                            {taka(l.quantity * l.unit_price_cents)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3 border-t border-pos-line pt-3">
                      <p className="flex items-baseline justify-between text-sm">
                        <span className="text-pos-muted">Subtotal</span>
                        <span className="tabular-nums">{taka(subtotal)}</span>
                      </p>
                      {!showDiscount && !discText ? (
                        <button
                          type="button"
                          className="mt-1 text-sm text-pos-teal underline"
                          onClick={() => setShowDiscount(true)}
                        >
                          Add discount
                        </button>
                      ) : (
                        <div className="mt-1 flex items-center justify-between gap-2 text-sm">
                          <label htmlFor="pos-discount" className="text-pos-muted">
                            Discount (৳)
                          </label>
                          <Input
                            id="pos-discount"
                            inputMode="decimal"
                            placeholder="0"
                            disabled={!ticket}
                            className="h-9 w-28 bg-white text-right text-base tabular-nums sm:text-sm"
                            value={discText}
                            onChange={(e) => setDiscText(e.target.value)}
                            onBlur={() => void saveDiscount()}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                            }}
                          />
                        </div>
                      )}
                      <p className="mt-1 flex items-baseline justify-between">
                        <span className="text-sm text-pos-muted">Total</span>
                        <span className="font-sans text-[30px] font-bold leading-tight tracking-tight tabular-nums text-pos-ocean">
                          {taka(total)}
                        </span>
                      </p>
                      <label className="mt-2 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-pos-line bg-pos-ground px-3 py-2 text-sm">
                        <span>
                          <span className="font-medium">Send to kitchen</span>
                          <span className="block text-xs text-pos-muted">
                            Optional — off means direct sale
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={kitchenSend}
                          onChange={(e) => {
                            setKitchenSend(e.target.checked);
                            try {
                              window.localStorage.setItem(
                                "pos-kitchen-send",
                                e.target.checked ? "1" : "0",
                              );
                            } catch {
                              /* ignore */
                            }
                          }}
                          className="size-5 accent-[#073b47]"
                        />
                      </label>
                      <div
                        className={`mt-2 grid gap-2 ${kitchenSend ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1"}`}
                      >
                        {kitchenSend && (
                          <Button
                            onClick={() => void sendKot()}
                            disabled={busy || newCount === 0}
                            className="h-11 w-full gap-2 border border-pos-ocean bg-white font-semibold text-pos-ocean hover:bg-pos-ground"
                          >
                            {busy ? (
                              <LoaderCircle size={16} className="animate-spin" />
                            ) : (
                              <ChefHat size={16} />
                            )}
                            {newCount > 0 ? `Send ${newCount} to kitchen` : "Kitchen is up to date"}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          onClick={holdSale}
                          disabled={!ticket}
                          className="h-11 gap-1.5"
                        >
                          <PauseCircle size={16} /> Hold
                        </Button>
                      </div>
                      <div
                        className={`mt-2 grid gap-2 ${custBill ? "grid-cols-1" : "grid-cols-2"}`}
                      >
                        <Button
                          onClick={() => requestEnd("pay")}
                          disabled={!ticket || subtotal <= 0 || charging}
                          className="h-12 gap-1.5 bg-pos-ocean font-semibold text-white hover:bg-pos-ocean/90"
                        >
                          <Wallet size={16} /> Pay now (F9)
                        </Button>
                        <Button
                          onClick={() => requestEnd(custBill ? "charge" : "room")}
                          disabled={!ticket || subtotal <= 0 || charging}
                          className="min-h-12 gap-1.5 whitespace-normal bg-pos-gold py-2 font-semibold leading-tight text-pos-ocean hover:bg-pos-gold/85"
                        >
                          {charging ? (
                            <LoaderCircle size={16} className="animate-spin" />
                          ) : (
                            <UserRound size={16} />
                          )}{" "}
                          {custBill
                            ? `Add ${taka(total)} to ${custBill.guest_name}'s bill`
                            : "To customer bill"}
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </div>
          </>
        )}

        {/* Phone: quick jump to the order */}
        {sel && (
          <a
            href="#current-order"
            className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+72px)] z-20 flex items-center justify-between rounded-xl bg-pos-ocean px-4 py-3 text-white shadow-lg lg:hidden"
          >
            <span className="truncate text-sm">
              {place || "New order"} · {lines.reduce((s, l) => s + l.quantity, 0)} items
            </span>
            <span className="font-semibold tabular-nums">{taka(total)}</span>
          </a>
        )}
      </div>

      <Dialog open={pendingEnd !== null} onOpenChange={(o) => !o && setPendingEnd(null)}>
        <DialogContent className="font-sans sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {newCount} item{newCount === 1 ? "" : "s"} not in the kitchen yet
            </DialogTitle>
            <DialogDescription>
              Send the new items to the kitchen first, or continue if the guest is taking them
              without kitchen preparation.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Button
              className="h-12 bg-pos-ocean font-semibold text-white hover:bg-pos-ocean/90"
              disabled={busy}
              onClick={() => {
                const action = pendingEnd;
                setPendingEnd(null);
                void sendKot().then(() => action && proceedEnd(action));
              }}
            >
              Send to kitchen, then continue
            </Button>
            <Button
              variant="outline"
              className="h-11"
              onClick={() => {
                const action = pendingEnd;
                setPendingEnd(null);
                if (action) void proceedEnd(action);
              }}
            >
              Continue anyway
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setPendingEnd(null)}>
              Go back
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <PrintArea doc={printDoc} />

      {ticket && (
        <>
          <PayDialog
            open={dialog === "pay"}
            onClose={() => setDialog(null)}
            ticket={ticket}
            total={ticketDue(ticket.items, ticket.discount_cents)}
            onPaid={(method) => {
              setPrintDoc({
                type: "receipt",
                ticketNo: ticket.ticket_no,
                place,
                items: ticket.items,
                total: ticketDue(ticket.items, ticket.discount_cents),
                method,
                at: new Date().toISOString(),
              });
              newSale();
            }}
          />
          <RoomDialog
            open={dialog === "room"}
            onClose={() => setDialog(null)}
            ticket={ticket}
            total={ticketDue(ticket.items, ticket.discount_cents)}
            onDone={newSale}
          />
          <CancelDialog
            open={dialog === "cancel"}
            onClose={() => setDialog(null)}
            ticket={ticket}
            onDone={newSale}
          />
          <NoteDialog open={dialog === "note"} onClose={() => setDialog(null)} ticket={ticket} />
        </>
      )}
      <ReturnDialog open={returning} onClose={() => setReturning(false)} />
    </>
  );
}

function PayDialog({
  open,
  onClose,
  ticket,
  total,
  onPaid,
}: {
  open: boolean;
  onClose: () => void;
  ticket: Ticket;
  total: number;
  onPaid: (method: string) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [ref, setRef] = useState("");
  const [given, setGiven] = useState("");
  const [problem, setProblem] = useState("");
  // Split payment: several methods that add up to the bill.
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<{ method: PaymentMethod; amount: string; ref: string }[]>([]);
  useEffect(() => {
    if (open) {
      setMethod("cash");
      setRef("");
      setGiven("");
      setProblem("");
      setSplit(false);
      setParts([
        { method: "bkash", amount: "", ref: "" },
        { method: "cash", amount: "", ref: "" },
      ]);
    }
  }, [open]);
  const m = paymentMethods.find((p) => p.id === method)!;
  const change = method === "cash" ? changeDue(parseTaka(given), total) : 0;
  const givenShort = !split && method === "cash" && given && (parseTaka(given) ?? 0) < total;
  const partCents = parts.map((p) => (p.amount.trim() ? parseTaka(p.amount) : null));
  const splitSum = partCents.reduce<number>((s, c) => s + (c ?? 0), 0);
  const splitLeft = total - splitSum;
  const pay = usePosAction(() =>
    split
      ? rpc(
          supabase.rpc("pos_ticket_pay_parts", {
            p_ticket: ticket.id,
            p_parts: parts
              .map((p, i) => ({
                method: p.method,
                amount_cents: partCents[i],
                reference: p.ref.trim(),
              }))
              .filter((p) => p.amount_cents),
          }),
        )
      : rpc(
          supabase.rpc("pos_ticket_pay", {
            p_ticket: ticket.id,
            p_method: method,
            p_reference: ref.trim(),
          }),
        ),
  );
  const label = split
    ? parts
        .filter((_, i) => partCents[i])
        .map((p) => paymentMethods.find((x) => x.id === p.method)!.label)
        .join(" + ")
    : m.label;
  function submit() {
    setProblem("");
    if (split) {
      for (const [i, p] of parts.entries()) {
        if (!partCents[i]) continue;
        const pm = paymentMethods.find((x) => x.id === p.method)!;
        if (pm.needsRef && p.ref.trim().length < 4) return setProblem(`Enter the ${pm.refLabel}`);
      }
      if (splitLeft !== 0)
        return setProblem(
          splitLeft > 0
            ? `${taka(splitLeft)} is still not covered`
            : `${taka(-splitLeft)} too much`,
        );
    } else if (m.needsRef && ref.trim().length < 4) return setProblem(`Enter the ${m.refLabel}`);
    pay.mutate(undefined, {
      onSuccess: () => {
        toast.success(`${taka(total)} received by ${label}`);
        onClose();
        onPaid(label);
      },
      onError: (e) => setProblem(posError(e)),
    });
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pay.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Take {taka(total)}</DialogTitle>
          <DialogDescription>
            {ticket.ticket_no}
            {ticket.discount_cents > 0 ? ` · discount ${taka(ticket.discount_cents)}` : ""} · the
            order closes after payment
          </DialogDescription>
        </DialogHeader>
        {!split ? (
          <>
            <div className="grid grid-cols-5 gap-1.5">
              {paymentMethods.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={method === p.id}
                  onClick={() => setMethod(p.id)}
                  className={`h-11 rounded-lg text-[12.5px] font-medium ${method === p.id ? "bg-pos-ocean text-white" : "border border-pos-line"}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {method === "cash" ? (
              <div className="grid gap-1.5">
                <Label htmlFor="rp-given">Received (৳)</Label>
                <Input
                  id="rp-given"
                  autoFocus
                  inputMode="decimal"
                  className="h-11 text-base tabular-nums"
                  value={given}
                  onChange={(e) => setGiven(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !givenShort) submit();
                  }}
                  placeholder={String(total / 100)}
                />
                {change > 0 && (
                  <p className="text-base font-semibold text-pos-teal">Give back {taka(change)}</p>
                )}
                {givenShort && <p className="text-sm text-red-700">That's less than the bill</p>}
              </div>
            ) : (
              <div className="grid gap-1.5">
                <Label htmlFor="rp-ref">{m.refLabel}</Label>
                <Input
                  id="rp-ref"
                  className="h-11 text-base"
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  autoComplete="off"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setSplit(true)}
              className="justify-self-start text-sm font-medium text-pos-gold-deep hover:underline"
            >
              + Split payment (part bKash, part cash)
            </button>
          </>
        ) : (
          <div className="grid gap-2">
            {parts.map((p, i) => {
              const pm = paymentMethods.find((x) => x.id === p.method)!;
              return (
                <div key={i} className="grid gap-1.5 rounded-lg border border-pos-line p-2">
                  <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-2">
                    <select
                      aria-label={`Method ${i + 1}`}
                      className="h-10 rounded-md border border-pos-line bg-white px-2 text-sm"
                      value={p.method}
                      onChange={(e) =>
                        setParts((ps) =>
                          ps.map((x, j) =>
                            j === i ? { ...x, method: e.target.value as PaymentMethod } : x,
                          ),
                        )
                      }
                    >
                      {paymentMethods.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                    <Input
                      aria-label={`Amount ${i + 1}`}
                      inputMode="decimal"
                      placeholder={
                        i === parts.length - 1 && splitLeft > 0 && !p.amount
                          ? String(splitLeft / 100)
                          : "৳"
                      }
                      className="h-10 text-right text-base tabular-nums sm:text-sm"
                      value={p.amount}
                      onFocus={() => {
                        // Fill the rest of the bill once another part has an amount.
                        if (!p.amount && splitLeft > 0 && splitLeft < total)
                          setParts((ps) =>
                            ps.map((x, j) =>
                              j === i ? { ...x, amount: String(splitLeft / 100) } : x,
                            ),
                          );
                      }}
                      onChange={(e) =>
                        setParts((ps) =>
                          ps.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)),
                        )
                      }
                    />
                  </div>
                  {pm.needsRef && (
                    <Input
                      aria-label={`${pm.refLabel} ${i + 1}`}
                      placeholder={pm.refLabel}
                      className="h-10 text-base sm:text-sm"
                      value={p.ref}
                      onChange={(e) =>
                        setParts((ps) =>
                          ps.map((x, j) => (j === i ? { ...x, ref: e.target.value } : x)),
                        )
                      }
                    />
                  )}
                </div>
              );
            })}
            <div className="flex items-center justify-between text-sm">
              {parts.length < 4 ? (
                <button
                  type="button"
                  onClick={() => setParts((ps) => [...ps, { method: "cash", amount: "", ref: "" }])}
                  className="font-medium text-pos-gold-deep hover:underline"
                >
                  + Add another
                </button>
              ) : (
                <span />
              )}
              <span className={splitLeft === 0 ? "text-pos-teal" : "text-red-700"}>
                {splitLeft === 0
                  ? "Adds up"
                  : splitLeft > 0
                    ? `${taka(splitLeft)} left`
                    : `${taka(-splitLeft)} too much`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSplit(false)}
              className="justify-self-start text-sm text-pos-muted hover:underline"
            >
              Pay with one method
            </button>
          </div>
        )}
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        <Button
          className="h-12 bg-pos-gold text-[15px] font-semibold text-pos-ocean hover:bg-pos-gold/85"
          disabled={pay.isPending || Boolean(givenShort)}
          onClick={submit}
        >
          {pay.isPending ? (
            <LoaderCircle size={16} className="animate-spin" />
          ) : (
            `Paid ${taka(total)}${label ? ` by ${label}` : ""}`
          )}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

type ReturnTicket = {
  id: string;
  ticket_no: string;
  label: string;
  guest_phone: string;
  closed_at: string;
  discount_cents: number;
  items: {
    id: string;
    name: string;
    quantity: number;
    returned_qty: number;
    unit_price_cents: number;
  }[];
};

/** Admin: take items back from a paid order (last 15 days) and give the money back. */
function ReturnDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ReturnTicket | null>(null);
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<ReturnTicket[] | null>(null);
  useEffect(() => {
    if (!open) return;
    setSearch("");
    setPicked(null);
    setQtys({});
    setMethod("cash");
    setReason("");
    setRows(null);
    const since = new Date(Date.now() - 15 * 86_400_000).toISOString();
    void supabase
      .from("restaurant_tickets")
      .select(
        "id, ticket_no, label, guest_phone, closed_at, discount_cents, restaurant_ticket_items(id, name, quantity, returned_qty, unit_price_cents)",
      )
      .eq("status", "paid")
      .gte("closed_at", since)
      .order("closed_at", { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (error) {
          toast.error(posError(error));
          setRows([]);
          return;
        }
        setRows(
          (data ?? []).map(({ restaurant_ticket_items, ...t }) => ({
            ...t,
            closed_at: t.closed_at ?? "",
            discount_cents: Number(t.discount_cents ?? 0),
            items: (restaurant_ticket_items ?? []).filter((i) => i.quantity > 0),
          })),
        );
      });
  }, [open]);
  const q = search.trim().toLowerCase();
  const list = (rows ?? []).filter(
    (t) =>
      !q ||
      t.ticket_no.toLowerCase().includes(q) ||
      t.label.toLowerCase().includes(q) ||
      (q.replace(/\D/g, "").length >= 3 && phoneKey(t.guest_phone).includes(phoneKey(q))),
  );
  const sub = picked ? picked.items.reduce((s, i) => s + i.quantity * i.unit_price_cents, 0) : 0;
  const refund = picked
    ? picked.items.reduce(
        (s, i) =>
          s +
          (sub
            ? Math.round(
                ((qtys[i.id] ?? 0) * i.unit_price_cents * (sub - picked.discount_cents)) / sub,
              )
            : 0),
        0,
      )
    : 0;
  const run = usePosAction(() =>
    rpc(
      supabase.rpc("pos_ticket_return", {
        p_ticket: picked!.id,
        p_lines: Object.entries(qtys)
          .filter(([, n]) => n > 0)
          .map(([line, qty]) => ({ line, qty })),
        p_method: method,
        p_reason: reason.trim(),
      }),
    ),
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col font-sans sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{picked ? `Return from ${picked.ticket_no}` : "Return"}</DialogTitle>
          <DialogDescription>
            Paid orders from the last 15 days. Shop items go back into stock.
          </DialogDescription>
        </DialogHeader>
        {!picked ? (
          <>
            <Input
              autoFocus
              aria-label="Find the order"
              placeholder="Order no., name or mobile"
              className="h-11 text-base sm:text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ul className="min-h-0 flex-1 divide-y divide-pos-line overflow-y-auto rounded-lg border border-pos-line">
              {rows === null && <li className="p-3 text-sm text-pos-muted">Loading</li>}
              {rows && list.length === 0 && (
                <li className="p-3 text-sm text-pos-muted">No paid order matches.</li>
              )}
              {list.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setPicked(t)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-pos-ground"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {t.ticket_no}{" "}
                        {t.label && <span className="text-pos-muted">· {t.label}</span>}
                      </span>
                      <span className="block truncate text-xs text-pos-muted">
                        {shortDateTime(t.closed_at)}
                        {t.guest_phone ? ` · ${t.guest_phone}` : ""} ·{" "}
                        {t.items.map((i) => `${i.name} ×${i.quantity}`).join(", ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm tabular-nums">
                      {taka(ticketDue(t.items, t.discount_cents))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <ul className="divide-y divide-pos-line rounded-lg border border-pos-line">
              {picked.items.map((i) => {
                const left = i.quantity - i.returned_qty;
                const n = qtys[i.id] ?? 0;
                return (
                  <li key={i.id} className="flex items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{i.name}</span>
                      <span className="text-xs text-pos-muted">
                        {taka(i.unit_price_cents)} · bought {i.quantity}
                        {i.returned_qty ? ` · ${i.returned_qty} returned` : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`One less ${i.name}`}
                      disabled={n <= 0}
                      onClick={() => setQtys((x) => ({ ...x, [i.id]: n - 1 }))}
                      className="grid size-8 place-items-center rounded-md border border-pos-line disabled:opacity-30"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="w-5 text-center text-sm tabular-nums">{n}</span>
                    <button
                      type="button"
                      aria-label={`One more ${i.name}`}
                      disabled={n >= left}
                      onClick={() => setQtys((x) => ({ ...x, [i.id]: n + 1 }))}
                      className="grid size-8 place-items-center rounded-md border border-pos-line disabled:opacity-30"
                    >
                      <Plus size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="grid grid-cols-5 gap-1.5">
              {paymentMethods.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={method === p.id}
                  onClick={() => setMethod(p.id)}
                  className={`h-10 rounded-lg text-[12.5px] font-medium ${method === p.id ? "bg-pos-ocean text-white" : "border border-pos-line"}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Input
              aria-label="Why is it returned?"
              placeholder="Why is it returned?"
              className="h-11 text-base sm:text-sm"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="outline" className="h-11" onClick={() => setPicked(null)}>
                Back
              </Button>
              <Button
                className="h-11 flex-1 bg-red-700 font-semibold text-white hover:bg-red-800"
                disabled={refund <= 0 || reason.trim().length < 3 || run.isPending}
                onClick={() =>
                  run.mutate(undefined, {
                    onSuccess: (amt) => {
                      toast.success(`Returned · give back ${taka(Number(amt))}`);
                      onClose();
                    },
                    onError: (e) => toast.error(posError(e)),
                  })
                }
              >
                {run.isPending ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  `Give back ${taka(refund)}`
                )}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RoomDialog({
  open,
  onClose,
  ticket,
  total,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  ticket: Ticket;
  total: number;
  onDone: () => void;
}) {
  const accounts = useAccounts(open);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const openList = (accounts.data ?? []).filter((a) => a.status === "open");

  useEffect(() => {
    if (!open) return;
    setSearch(ticket.guest_phone);
    setNewName(ticket.label);
    setPicked(null);
  }, [open, ticket.guest_phone, ticket.label]);
  // The order was started with a mobile number: pick that customer's bill.
  const linked = ticket.guest_phone
    ? openList.find((a) => phoneKey(a.guest_phone) === phoneKey(ticket.guest_phone))
    : undefined;
  useEffect(() => {
    if (open && linked && picked === null) setPicked(linked.id);
  }, [open, linked, picked]);

  const s = search.trim().toLowerCase();
  const key = phoneKey(search);
  const list = openList.filter(
    (a) =>
      !s ||
      a.guest_name.toLowerCase().includes(s) ||
      a.account_no.toLowerCase() === s ||
      (key.length >= 4 && phoneKey(a.guest_phone).includes(key)) ||
      a.rooms.some((r) => r.toLowerCase().includes(s)),
  );
  const newCustomer = phoneOk(search) && key.length >= 11 && list.length === 0;

  const charge = usePosAction(() =>
    rpc(supabase.rpc("pos_ticket_charge_room", { p_ticket: ticket.id, p_account: picked! })),
  );
  const chargeNew = usePosAction(() =>
    rpc(
      supabase.rpc("pos_ticket_charge_phone", {
        p_ticket: ticket.id,
        p_phone: search.trim(),
        p_name: newName.trim(),
      }),
    ),
  );
  const busy = charge.isPending || chargeNew.isPending;
  const chosen = list.find((a) => a.id === picked);
  const who = (a: AccountRow) => (a.rooms.length ? a.rooms.join(", ") : a.guest_name);
  const done = (text: string) => {
    toast.success(text);
    onClose();
    onDone();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col font-sans sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Put {taka(total)} on the customer's bill</DialogTitle>
          <DialogDescription>
            Find the customer by mobile number. They pay it with everything else at the end.
          </DialogDescription>
        </DialogHeader>
        <label className="flex h-11 items-center gap-2 rounded-lg border border-pos-line px-3 text-pos-muted">
          <Search size={16} />
          <input
            aria-label="Mobile number, name or room"
            placeholder="Mobile number, name or room"
            inputMode="search"
            autoFocus
            className="min-w-0 flex-1 bg-transparent text-base text-pos-ink outline-none sm:text-sm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPicked(null);
            }}
          />
        </label>

        {newCustomer ? (
          <form
            className="grid gap-2 rounded-lg border border-pos-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              chargeNew.mutate(undefined, {
                onSuccess: () => done(`${taka(total)} added to a new bill for ${newName.trim()}`),
                onError: (err) => toast.error(posError(err)),
              });
            }}
          >
            <p className="text-sm">
              No open bill for <span className="font-medium">{search.trim()}</span>. Open one now:
            </p>
            <Label htmlFor="nc-name" className="text-xs text-pos-muted">
              Customer name
            </Label>
            <Input
              id="nc-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="h-11 text-base sm:text-sm"
              autoComplete="off"
            />
            <Button
              type="submit"
              disabled={busy || newName.trim().length < 2}
              className="h-12 bg-pos-ocean font-semibold text-white hover:bg-pos-ocean/90"
            >
              {chargeNew.isPending ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                "Open bill and add the order"
              )}
            </Button>
          </form>
        ) : (
          <>
            <ul className="min-h-0 flex-1 divide-y divide-pos-line overflow-y-auto rounded-lg border border-pos-line">
              {accounts.isLoading && <li className="p-3 text-sm text-pos-muted">Loading</li>}
              {accounts.data && list.length === 0 && (
                <li className="p-3 text-sm text-pos-muted">
                  No open bill matches. Type the full mobile number to open a new one.
                </li>
              )}
              {list.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    aria-pressed={picked === a.id}
                    onClick={() => setPicked(a.id)}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left ${picked === a.id ? "bg-pos-ocean text-white" : "hover:bg-pos-ground"}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{a.guest_name}</span>
                      <span
                        className={`block truncate text-xs ${picked === a.id ? "text-white/75" : "text-pos-muted"}`}
                      >
                        {a.guest_phone || "No number"} ·{" "}
                        {a.rooms.length ? a.rooms.join(", ") : "No room"}
                      </span>
                    </span>
                    <span className="text-xs tabular-nums">{a.account_no}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Button
              className="h-12 bg-pos-ocean font-semibold text-white hover:bg-pos-ocean/90"
              disabled={!chosen || busy}
              onClick={() =>
                charge.mutate(undefined, {
                  onSuccess: () =>
                    done(`${taka(total)} added to ${chosen!.guest_name}'s bill (${who(chosen!)})`),
                  onError: (e) => toast.error(posError(e)),
                })
              }
            >
              {charge.isPending ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : chosen ? (
                `Add to ${chosen.guest_name}'s bill`
              ) : (
                "Choose a customer"
              )}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({
  open,
  onClose,
  ticket,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  ticket: Ticket;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [open]);
  const sent = ticket.items.some((i) => i.sent_qty > 0);
  const run = usePosAction(() =>
    rpc(supabase.rpc("pos_cancel_ticket", { p_ticket: ticket.id, p_reason: reason })),
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Cancel {ticket.ticket_no}?</DialogTitle>
          <DialogDescription>
            {sent
              ? "Some food already went to the kitchen. Only an admin can cancel, with a reason."
              : "Nothing was sent to the kitchen yet."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="cancel-reason">Reason {sent ? "" : "(optional)"}</Label>
          <Input
            id="cancel-reason"
            className="h-11 text-base"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11 flex-1" onClick={onClose}>
            Keep order
          </Button>
          <Button
            className="h-11 flex-1 bg-red-700 text-white hover:bg-red-800"
            disabled={run.isPending || (sent && reason.trim().length < 3)}
            onClick={() =>
              run.mutate(undefined, {
                onSuccess: () => {
                  toast.success(`${ticket.ticket_no} cancelled`);
                  onClose();
                  onDone();
                },
                onError: (e) => toast.error(posError(e)),
              })
            }
          >
            Cancel order
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NoteDialog({
  open,
  onClose,
  ticket,
}: {
  open: boolean;
  onClose: () => void;
  ticket: Ticket;
}) {
  const [label, setLabel] = useState(ticket.label);
  const [note, setNote] = useState(ticket.note);
  useEffect(() => {
    if (open) {
      setLabel(ticket.label);
      setNote(ticket.note);
    }
  }, [open, ticket.label, ticket.note]);
  const run = usePosAction(() =>
    rpc(supabase.rpc("pos_ticket_set_note", { p_ticket: ticket.id, p_label: label, p_note: note })),
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Name and note</DialogTitle>
          <DialogDescription>The note prints on the kitchen slip.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="t-label">Guest name</Label>
          <Input
            id="t-label"
            className="h-11 text-base"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={60}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="t-note">Note for the kitchen</Label>
          <Input
            id="t-note"
            className="h-11 text-base"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. less spicy, no onion"
            maxLength={300}
          />
        </div>
        <Button
          className="h-11 bg-pos-ocean text-white hover:bg-pos-ocean/90"
          disabled={run.isPending}
          onClick={() =>
            run.mutate(undefined, { onSuccess: onClose, onError: (e) => toast.error(posError(e)) })
          }
        >
          Save
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function PrintArea({ doc }: { doc: PrintDoc }) {
  if (!doc) return null;
  const at = new Date(doc.at).toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <article className="hidden w-[72mm] font-sans text-[12px] text-black print:block">
      {doc.type === "kot" ? (
        <>
          <p className="text-center text-[15px] font-bold">KITCHEN · {doc.kot}</p>
          <p className="text-center text-[14px] font-semibold">{doc.place}</p>
          <p className="text-center">{at}</p>
          <hr className="my-2 border-black" />
          <ul className="grid gap-1">
            {doc.items.map((i, k) => (
              <li key={k} className="flex gap-2 text-[15px]">
                <span className="w-8 font-bold">{i.qty}×</span>
                <span>{i.name}</span>
              </li>
            ))}
          </ul>
          {doc.note && (
            <>
              <hr className="my-2 border-black" />
              <p className="font-semibold">Note: {doc.note}</p>
            </>
          )}
        </>
      ) : (
        <>
          <p className="text-center font-display text-[16px] tracking-[0.08em]">SANTA MONICA</p>
          <p className="text-center">Eco Beach Resort · Restaurant</p>
          <p className="mt-1 text-center">
            {doc.ticketNo} · {doc.place} · {at}
          </p>
          <hr className="my-2 border-black" />
          <table className="w-full">
            <tbody>
              {doc.items
                .filter((i) => i.quantity > 0)
                .map((i) => (
                  <tr key={i.id}>
                    <td className="py-0.5 pr-1">
                      {i.quantity} × {i.name}
                    </td>
                    <td className="py-0.5 text-right">{taka(i.quantity * i.unit_price_cents)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <hr className="my-2 border-black" />
          <p className="flex justify-between text-[14px] font-bold">
            <span>Total</span>
            <span>{taka(doc.total)}</span>
          </p>
          <p className="mt-1">
            {doc.method === "Not paid yet" ? "Not paid yet" : `Paid by ${doc.method}`}
          </p>
          <p className="mt-3 text-center">Thank you</p>
        </>
      )}
    </article>
  );
}
