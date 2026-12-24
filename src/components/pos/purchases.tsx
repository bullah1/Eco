import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { LoaderCircle, Plus, Trash2, Undo2 } from "lucide-react";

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
  parseTaka,
  paymentMethods,
  posError,
  resortToday,
  rpc,
  shortDate,
  taka,
  usePosAction,
  type PaymentMethod,
} from "@/lib/pos";
import { useDrawerOpen } from "@/lib/pos-cash";
import { qty, type StockItem } from "@/lib/pos-extras";
import {
  itemValue,
  stockReport,
  supplierNames,
  usePurchases,
  useSuppliers,
  useStockMovesBetween,
  type Purchase,
} from "@/lib/pos-inventory";
import { dhakaStart } from "@/lib/pos-reports";
import { LoadState, Panel, usePos } from "./pos-shell";

const PERIODS = [
  { id: "today", label: "Today", days: 0 },
  { id: "7", label: "7 days", days: 6 },
  { id: "30", label: "30 days", days: 29 },
  { id: "month", label: "This month", days: -1 },
] as const;
type PeriodId = (typeof PERIODS)[number]["id"];

function periodRange(id: PeriodId, today: string) {
  const p = PERIODS.find((x) => x.id === id)!;
  const from = p.days === -1 ? `${today.slice(0, 8)}01` : addDays(today, -p.days);
  return { from, to: addDays(today, 1) };
}

function PeriodPicker({ value, onChange }: { value: PeriodId; onChange: (v: PeriodId) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Period">
      {PERIODS.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={value === p.id}
          onClick={() => onChange(p.id)}
          className={`h-9 rounded-full px-3.5 text-sm ${value === p.id ? "bg-pos-ocean text-white" : "border border-pos-line bg-white"}`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------ Purchases ------------------------------ */

export function PurchasesTab({ items }: { items: StockItem[] }) {
  const today = resortToday();
  const [period, setPeriod] = useState<PeriodId>("30");
  const range = periodRange(period, today);
  const q = usePurchases(range.from, range.to);
  const all = usePurchases(addDays(today, -365), range.to);
  const suppliers = useSuppliers();
  const [creating, setCreating] = useState(false);
  const [undoing, setUndoing] = useState<Purchase | null>(null);
  const { isAdmin } = usePos();
  const nameOf = (id: string) => items.find((i) => i.id === id);
  const rows = q.data?.rows ?? [];
  const live = rows.filter((p) => !p.voided_at);
  const total = live.reduce((s, p) => s + p.total_cents, 0);
  const unpaid = live.filter((p) => p.paid === "not_paid").reduce((s, p) => s + p.total_cents, 0);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodPicker value={period} onChange={setPeriod} />
        <Button
          onClick={() => setCreating(true)}
          disabled={items.length === 0}
          className="h-11 gap-2 bg-pos-ocean px-5 font-semibold text-white hover:bg-pos-ocean/90"
        >
          <Plus size={18} /> New purchase
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Bought" value={taka(total)} sub={`${live.length} purchases`} />
        <Stat label="Not paid yet" value={taka(unpaid)} sub="to suppliers" warn={unpaid > 0} />
      </div>
      <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
      {q.data && rows.length === 0 && (
        <Panel>
          <p className="py-6 text-center text-sm text-pos-muted">
            No purchases in this period. Record what you buy with “New purchase”.
          </p>
        </Panel>
      )}
      {rows.length > 0 && (
        <ul className="grid gap-2">
          {rows.map((p) => (
            <li
              key={p.id}
              className={`rounded-xl border border-pos-line bg-white p-4 ${p.voided_at ? "opacity-60" : ""}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {p.purchase_no} · {p.supplier || "No supplier"}
                    {p.invoice_ref && (
                      <span className="font-normal text-pos-muted"> · Invoice {p.invoice_ref}</span>
                    )}
                  </p>
                  <p className="text-xs text-pos-muted">
                    {shortDate(p.purchase_date)} · by {p.created_by_name || "staff"}
                    {p.note ? ` · ${p.note}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {p.voided_at ? (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">
                      Undone{p.void_reason ? `: ${p.void_reason}` : ""}
                    </span>
                  ) : (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.paid === "paid" ? "bg-pos-teal-soft text-pos-ocean" : "bg-amber-50 text-amber-900"}`}
                    >
                      {p.paid === "paid" ? "Paid" : "Not paid"}
                    </span>
                  )}
                  <span className="text-lg font-semibold tabular-nums">{taka(p.total_cents)}</span>
                  {isAdmin && !p.voided_at && (
                    <button
                      type="button"
                      aria-label={`Undo ${p.purchase_no}`}
                      onClick={() => setUndoing(p)}
                      className="grid size-8 place-items-center rounded-md text-pos-muted hover:bg-pos-ground"
                    >
                      <Undo2 size={15} />
                    </button>
                  )}
                </div>
              </div>
              <ul className="mt-2 grid gap-0.5 text-sm">
                {p.lines.map((l) => {
                  const it = nameOf(l.item_id);
                  return (
                    <li key={l.item_id} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {it?.name ?? "Item"}{" "}
                        <span className="text-pos-muted">
                          {qty(l.quantity)} {it?.unit} ×{" "}
                          {taka(Math.round(l.cost_cents / l.quantity))}
                        </span>
                      </span>
                      <span className="tabular-nums">{taka(l.cost_cents)}</span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <PurchaseDialog
        open={creating}
        onClose={() => setCreating(false)}
        items={items}
        suppliers={[
          ...(suppliers.data?.rows ?? []).filter((x) => x.is_active).map((x) => x.name),
          ...supplierNames(all.data?.rows ?? []),
        ].filter((n, i, arr) => arr.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i)}
      />
      <UndoDialog purchase={undoing} onClose={() => setUndoing(null)} />
    </div>
  );
}

type Line = { key: number; item: string; qty: string; cost: string };

function PurchaseDialog({
  open,
  onClose,
  items,
  suppliers,
}: {
  open: boolean;
  onClose: () => void;
  items: StockItem[];
  suppliers: string[];
}) {
  const today = resortToday();
  const drawer = useDrawerOpen(open);
  const [supplier, setSupplier] = useState("");
  const [invoice, setInvoice] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [paid, setPaid] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [ref, setRef] = useState("");
  const [fromDrawer, setFromDrawer] = useState(true);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!open) return;
    setSupplier("");
    setInvoice("");
    setDate(today);
    setNote("");
    setLines([{ key: 1, item: "", qty: "", cost: "" }]);
    setPaid(false);
    setMethod("cash");
    setRef("");
    setFromDrawer(true);
    setProblem("");
  }, [open, today]);

  const active = useMemo(
    () => items.filter((i) => i.is_active).sort((a, b) => a.name.localeCompare(b.name)),
    [items],
  );
  // Each line: quantity × purchase price per unit.
  const parsed = lines.map((l) => {
    const n = Number(l.qty);
    const unitCents = l.cost.trim() === "" ? null : parseTaka(l.cost);
    return {
      ...l,
      n,
      unitCents,
      cents: unitCents !== null && Number.isFinite(n) && n > 0 ? Math.round(n * unitCents) : null,
    };
  });
  const filled = parsed.filter((l) => l.item || l.qty || l.cost);
  const total = filled.reduce((s, l) => s + (l.cents ?? 0), 0);
  const m = paymentMethods.find((p) => p.id === method)!;

  function update(key: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  const run = usePosAction(() =>
    rpc(
      supabase.rpc("pos_stock_purchase", {
        p_supplier: supplier.trim(),
        p_invoice_ref: invoice.trim(),
        p_date: date,
        p_note: note.trim(),
        p_lines: filled.map((l) => ({ item: l.item, qty: l.n, cost_cents: l.cents ?? 0 })),
        p_pay: paid ? "paid" : "not_paid",
        p_method: method,
        p_reference: ref.trim(),
        p_from_drawer: paid && method === "cash" && fromDrawer && drawer.data === true,
      }),
    ),
  );

  function save() {
    setProblem("");
    if (filled.length === 0) return setProblem("Add at least one item");
    for (const l of filled) {
      if (!l.item) return setProblem("Choose the item on every line");
      if (!Number.isFinite(l.n) || l.n <= 0) return setProblem("Enter the quantity on every line");
      if (l.unitCents === null) return setProblem("Enter the purchase price on every line");
    }
    if (new Set(filled.map((l) => l.item)).size !== filled.length)
      return setProblem("An item is on the list twice. Put it on one line");
    if (paid && m.needsRef && ref.trim().length < 4) return setProblem(`Enter the ${m.refLabel}`);
    run.mutate(undefined, {
      onSuccess: (no) => {
        toast.success(`${no} saved · ${taka(total)}`);
        onClose();
      },
      onError: (e) => setProblem(posError(e)),
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto font-sans sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New purchase</DialogTitle>
          <DialogDescription>
            Everything on one supplier invoice. Stock goes up and the average cost is updated.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5 sm:col-span-1">
            <Label htmlFor="pu-supplier">Supplier</Label>
            <Input
              id="pu-supplier"
              list="pu-suppliers"
              className="h-11 text-base sm:text-sm"
              placeholder="Teknaf Traders"
              value={supplier}
              maxLength={80}
              onChange={(e) => setSupplier(e.target.value)}
            />
            <datalist id="pu-suppliers">
              {suppliers.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pu-invoice">Invoice no. (optional)</Label>
            <Input
              id="pu-invoice"
              className="h-11 text-base sm:text-sm"
              value={invoice}
              maxLength={60}
              onChange={(e) => setInvoice(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pu-date">Date</Label>
            <Input
              id="pu-date"
              type="date"
              max={today}
              min={addDays(today, -120)}
              className="h-11 text-base sm:text-sm"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <div className="hidden grid-cols-[minmax(0,1fr)_96px_120px_80px_36px] gap-2 px-1 text-xs text-pos-muted sm:grid">
            <span>Item</span>
            <span>Quantity</span>
            <span>Purchase price / unit (৳)</span>
            <span className="text-right">Line total</span>
            <span />
          </div>
          {parsed.map((l, idx) => {
            const it = active.find((i) => i.id === l.item);
            const unit = l.cents !== null ? taka(l.cents) : "–";
            return (
              <div
                key={l.key}
                className="grid grid-cols-2 gap-2 rounded-lg border border-pos-line p-2 sm:grid-cols-[minmax(0,1fr)_96px_120px_80px_36px] sm:items-center sm:border-0 sm:p-0"
              >
                <select
                  aria-label={`Item on line ${idx + 1}`}
                  className="col-span-2 h-11 rounded-md border border-pos-line bg-white px-2 text-base sm:col-span-1 sm:text-sm"
                  value={l.item}
                  onChange={(e) => {
                    const pick = active.find((i) => i.id === e.target.value);
                    update(l.key, {
                      item: e.target.value,
                      // Start from the last purchase price; it can be changed.
                      ...(pick && pick.buy_price_cents > 0 && !l.cost
                        ? { cost: String(pick.buy_price_cents / 100) }
                        : {}),
                    });
                  }}
                >
                  <option value="">Choose item…</option>
                  {(
                    [
                      ["shop", "Shop products"],
                      ["kitchen", "Kitchen items"],
                    ] as const
                  ).map(([k, label]) => (
                    <optgroup key={k} label={label}>
                      {active
                        .filter((i) => i.kind === k)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.unit})
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
                <Input
                  aria-label={`Quantity on line ${idx + 1}`}
                  inputMode="decimal"
                  placeholder={it ? it.unit : "Qty"}
                  className="h-11 text-base tabular-nums sm:text-sm"
                  value={l.qty}
                  onChange={(e) => update(l.key, { qty: e.target.value })}
                />
                <Input
                  aria-label={`Purchase price per unit on line ${idx + 1}`}
                  inputMode="decimal"
                  placeholder={it ? `৳ / ${it.unit}` : "৳ / unit"}
                  className="h-11 text-base tabular-nums sm:text-sm"
                  value={l.cost}
                  onChange={(e) => update(l.key, { cost: e.target.value })}
                />
                <span className="self-center text-left text-xs text-pos-muted tabular-nums sm:text-right sm:text-sm">
                  <span className="sm:hidden">Total </span>
                  {unit}
                </span>
                <button
                  type="button"
                  aria-label={`Remove line ${idx + 1}`}
                  disabled={lines.length === 1}
                  onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  className="grid size-9 place-items-center justify-self-end rounded-md text-pos-muted hover:bg-pos-ground disabled:opacity-30 sm:col-span-1 sm:size-9"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-1.5"
              onClick={() =>
                setLines((ls) => [
                  ...ls,
                  { key: Math.max(0, ...ls.map((x) => x.key)) + 1, item: "", qty: "", cost: "" },
                ])
              }
            >
              <Plus size={15} /> Add line
            </Button>
            <p className="text-sm">
              Total{" "}
              <span className="font-sans text-2xl font-bold tabular-nums tracking-tight text-pos-ocean">
                {taka(total)}
              </span>
            </p>
          </div>
          <p className="text-xs text-pos-muted">
            Not in the list? Close this and add it under Shop products or Kitchen items first.
          </p>
        </div>

        <div className="grid gap-2 rounded-lg border border-pos-line p-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Payment">
            {[
              [false, "Not paid yet"],
              [true, "Paid now"],
            ].map(([v, label]) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={paid === v}
                onClick={() => setPaid(v as boolean)}
                className={`h-10 rounded-full px-4 text-sm ${paid === v ? "bg-pos-ocean text-white" : "border border-pos-line bg-white"}`}
              >
                {label as string}
              </button>
            ))}
          </div>
          {paid ? (
            <>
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
              {method === "cash" ? (
                drawer.data ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={fromDrawer}
                      onChange={(e) => setFromDrawer(e.target.checked)}
                    />{" "}
                    Paid from the cash drawer
                  </label>
                ) : null
              ) : (
                <Input
                  aria-label={m.refLabel}
                  placeholder={m.refLabel}
                  className="h-11 text-base sm:text-sm"
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                />
              )}
              <p className="text-xs text-pos-muted">Saved as a Market expense too.</p>
            </>
          ) : (
            <p className="text-xs text-pos-muted">
              Stock goes up now. Pay the supplier later and record it under Expenses.
            </p>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="pu-note">Note (optional)</Label>
          <Input
            id="pu-note"
            className="h-11 text-base sm:text-sm"
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {problem && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {problem}
          </p>
        )}
        <Button
          onClick={save}
          disabled={run.isPending}
          className="h-12 bg-pos-ocean font-semibold text-white hover:bg-pos-ocean/90"
        >
          {run.isPending ? (
            <LoaderCircle size={16} className="animate-spin" />
          ) : (
            `Save purchase · ${taka(total)}`
          )}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function UndoDialog({ purchase, onClose }: { purchase: Purchase | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [purchase]);
  const run = usePosAction(() =>
    rpc(supabase.rpc("pos_void_purchase", { p_purchase: purchase!.id, p_reason: reason.trim() })),
  );
  return (
    <Dialog open={Boolean(purchase)} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Undo {purchase?.purchase_no}?</DialogTitle>
          <DialogDescription>
            The stock goes back down
            {purchase?.paid === "paid" ? " and its expense is removed" : ""}. Use this only for a
            purchase entered by mistake.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="pu-reason">Reason</Label>
          <Input
            id="pu-reason"
            className="h-11 text-base"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <Button
          className="h-11 bg-red-700 text-white hover:bg-red-800"
          disabled={run.isPending || reason.trim().length < 3}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: () => {
                toast.success(`${purchase!.purchase_no} undone`);
                onClose();
              },
              onError: (e) => toast.error(posError(e)),
            })
          }
        >
          Undo purchase
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Report ------------------------------ */

export function StockReportTab({ items }: { items: StockItem[] }) {
  const today = resortToday();
  const [period, setPeriod] = useState<PeriodId>("month");
  const range = periodRange(period, today);
  const moves = useStockMovesBetween(dhakaStart(range.from), dhakaStart(range.to));
  const report = useMemo(() => stockReport(moves.data?.rows ?? []), [moves.data]);
  const byId = new Map(items.map((i) => [i.id, i]));
  const worth = items.reduce((s, i) => s + itemValue(i), 0);
  const boughtBy = (k: StockItem["kind"]) =>
    report.rows
      .filter((r) => byId.get(r.item_id)?.kind === k)
      .reduce((s, r) => s + r.boughtCents, 0);
  const sold = report.rows.filter((r) => r.sold > 0).sort((a, b) => b.salesCents - a.salesCents);
  const used = report.rows.filter((r) => r.used > 0).sort((a, b) => b.usedCents - a.usedCents);
  const stockList = items
    .filter((i) => i.is_active)
    .map((i) => ({ i, value: itemValue(i) }))
    .sort((a, b) => b.value - a.value);
  const margin =
    report.totals.salesCents > 0
      ? Math.round((report.totals.profitCents / report.totals.salesCents) * 100)
      : null;

  return (
    <div className="grid gap-4">
      <PeriodPicker value={period} onChange={setPeriod} />
      <LoadState
        isLoading={moves.isLoading}
        error={moves.error}
        retry={() => void moves.refetch()}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Stock worth now" value={taka(worth)} sub="at average cost" />
        <Stat
          label="Bought"
          value={taka(report.totals.boughtCents)}
          sub={`Shop ${taka(boughtBy("shop"))} · Kitchen ${taka(boughtBy("kitchen"))}`}
        />
        <Stat label="Shop sales" value={taka(report.totals.salesCents)} sub="paid or on a bill" />
        <Stat
          label="Shop profit"
          value={taka(report.totals.profitCents)}
          sub={margin === null ? "sales minus cost" : `${margin}% of sales`}
          warn={report.totals.profitCents < 0}
        />
        <Stat label="Kitchen used" value={taka(report.totals.usedCents)} sub="at cost" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Shop sales by item">
          {sold.length === 0 ? (
            <p className="py-4 text-sm text-pos-muted">
              Nothing sold from the shop in this period.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-pos-muted">
                <tr>
                  <th className="py-1 font-normal">Item</th>
                  <th className="py-1 text-right font-normal">Sold</th>
                  <th className="py-1 text-right font-normal">Sales</th>
                  <th className="py-1 text-right font-normal">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pos-line">
                {sold.map((r) => {
                  const it = byId.get(r.item_id);
                  const profit = r.salesCents - r.costCents;
                  return (
                    <tr key={r.item_id}>
                      <td className="py-1.5">{it?.name ?? "Item"}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {qty(r.sold)} {it?.unit}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{taka(r.salesCents)}</td>
                      <td
                        className={`py-1.5 text-right tabular-nums ${profit < 0 ? "text-red-700" : ""}`}
                      >
                        {taka(profit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Kitchen used">
          {used.length === 0 ? (
            <p className="py-4 text-sm text-pos-muted">Nothing marked as used in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-pos-line">
                {used.map((r) => {
                  const it = byId.get(r.item_id);
                  return (
                    <tr key={r.item_id}>
                      <td className="py-1.5">{it?.name ?? "Item"}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {qty(Math.round(r.used * 1000) / 1000)} {it?.unit}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{taka(r.usedCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <Panel title="Stock on hand">
        <p className="-mt-1 mb-2 text-xs text-pos-muted">
          Shop {taka(items.filter((i) => i.kind === "shop").reduce((s, i) => s + itemValue(i), 0))}{" "}
          · Kitchen{" "}
          {taka(items.filter((i) => i.kind === "kitchen").reduce((s, i) => s + itemValue(i), 0))}
        </p>
        {stockList.length === 0 ? (
          <p className="py-4 text-sm text-pos-muted">No items yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-pos-muted">
              <tr>
                <th className="py-1 font-normal">Item</th>
                <th className="py-1 text-right font-normal">In stock</th>
                <th className="hidden py-1 text-right font-normal sm:table-cell">Avg. cost</th>
                <th className="py-1 text-right font-normal">Worth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pos-line">
              {stockList.map(({ i, value }) => (
                <tr key={i.id}>
                  <td className="py-1.5">
                    {i.name}{" "}
                    <span className="text-xs text-pos-muted">
                      {i.kind === "shop" ? "shop" : "kitchen"}
                    </span>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {qty(i.quantity)} {i.unit}
                  </td>
                  <td className="hidden py-1.5 text-right tabular-nums sm:table-cell">
                    {i.avg_cost_cents > 0 ? taka(Math.round(i.avg_cost_cents)) : "–"}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{taka(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  warn,
}: {
  label: string;
  value: string;
  sub?: string;
  warn?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-pos-line bg-white p-4">
      <p className="text-xs text-pos-muted">{label}</p>
      <p
        className={`mt-1 truncate text-2xl font-semibold tabular-nums ${warn ? "text-red-700" : ""}`}
      >
        {value}
      </p>
      {sub && <p className="text-xs text-pos-muted">{sub}</p>}
    </div>
  );
}
