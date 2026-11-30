import { useEffect, useState } from "react";
import { toast } from "sonner";
import { HandCoins, LoaderCircle, Pencil, Phone, Plus, Undo2 } from "lucide-react";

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
  taka,
  usePosAction,
  type PaymentMethod,
} from "@/lib/pos";
import { useDrawerOpen } from "@/lib/pos-cash";
import { useSupplierLedger, useSuppliers, type SupplierRow } from "@/lib/pos-inventory";
import { LoadState, Panel, usePos } from "./pos-shell";

export function SuppliersTab() {
  const q = useSuppliers();
  const [editing, setEditing] = useState<SupplierRow | "new" | null>(null);
  const [paying, setPaying] = useState<SupplierRow | null>(null);
  const [open, setOpen] = useState<SupplierRow | null>(null);
  const [search, setSearch] = useState("");
  const rows = (q.data?.rows ?? []).filter(
    (s) =>
      !search.trim() ||
      s.name.toLowerCase().includes(search.trim().toLowerCase()) ||
      s.phone.includes(search.trim()),
  );
  const totalDue = (q.data?.rows ?? []).reduce((s, r) => s + Math.max(0, r.due_cents), 0);
  const owing = (q.data?.rows ?? []).filter((r) => r.due_cents > 0).length;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          aria-label="Search suppliers"
          placeholder="Search name or mobile"
          className="h-11 max-w-xs text-base sm:text-sm"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button
          onClick={() => setEditing("new")}
          className="h-11 gap-2 bg-pos-ocean px-5 font-semibold text-white hover:bg-pos-ocean/90"
        >
          <Plus size={18} /> New supplier
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-pos-line bg-white p-4">
          <p className="text-xs text-pos-muted">We owe suppliers</p>
          <p
            className={`mt-1 text-2xl font-semibold tabular-nums ${totalDue > 0 ? "text-red-700" : ""}`}
          >
            {taka(totalDue)}
          </p>
          <p className="text-xs text-pos-muted">
            {owing} {owing === 1 ? "supplier" : "suppliers"}
          </p>
        </div>
        <div className="rounded-xl border border-pos-line bg-white p-4">
          <p className="text-xs text-pos-muted">Suppliers</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{q.data?.rows.length ?? 0}</p>
          <p className="text-xs text-pos-muted">added by hand or from a purchase</p>
        </div>
      </div>
      <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
      {q.data && rows.length === 0 && (
        <Panel>
          <p className="py-6 text-center text-sm text-pos-muted">
            {search
              ? "No supplier matches."
              : "No suppliers yet. Add one, or type a supplier name on a purchase."}
          </p>
        </Panel>
      )}
      {rows.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((s) => (
            <li
              key={s.id}
              className={`flex flex-col rounded-xl border bg-white p-4 ${s.due_cents > 0 ? "border-red-200" : "border-pos-line"} ${s.is_active ? "" : "opacity-60"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(s)}
                  className="min-w-0 text-left hover:underline"
                >
                  <p className="truncate text-base font-semibold">{s.name}</p>
                  <p className="truncate text-xs text-pos-muted">
                    {s.phone || "No mobile"}
                    {s.address ? ` · ${s.address}` : ""}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label={`Edit ${s.name}`}
                  onClick={() => setEditing(s)}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-pos-muted hover:bg-pos-ground"
                >
                  <Pencil size={15} />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <span>
                  <span className="block text-xs text-pos-muted">Bought</span>
                  <span className="font-medium tabular-nums">{taka(s.bought_cents)}</span>
                </span>
                <span>
                  <span className="block text-xs text-pos-muted">We owe</span>
                  <span
                    className={`text-lg font-semibold tabular-nums ${s.due_cents > 0 ? "text-red-700" : "text-pos-teal"}`}
                  >
                    {taka(Math.max(0, s.due_cents))}
                  </span>
                </span>
              </div>
              <p className="mt-1 text-xs text-pos-muted">
                {s.purchases} {s.purchases === 1 ? "purchase" : "purchases"}
                {s.last_purchase ? ` · last ${shortDate(s.last_purchase)}` : ""}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="outline" className="h-10" onClick={() => setOpen(s)}>
                  History
                </Button>
                <Button
                  className="h-10 gap-1.5 bg-pos-ocean text-white hover:bg-pos-ocean/90"
                  disabled={s.due_cents <= 0}
                  onClick={() => setPaying(s)}
                >
                  <HandCoins size={15} /> Pay
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <SupplierDialog supplier={editing} onClose={() => setEditing(null)} />
      <PayDialog supplier={paying} onClose={() => setPaying(null)} />
      <LedgerDialog
        supplier={open}
        onClose={() => setOpen(null)}
        onPay={(s) => {
          setOpen(null);
          setPaying(s);
        }}
      />
    </div>
  );
}

function SupplierDialog({
  supplier,
  onClose,
}: {
  supplier: SupplierRow | "new" | null;
  onClose: () => void;
}) {
  const existing = supplier && supplier !== "new" ? supplier : null;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [active, setActive] = useState(true);
  useEffect(() => {
    if (!supplier) return;
    setName(existing?.name ?? "");
    setPhone(existing?.phone ?? "");
    setAddress(existing?.address ?? "");
    setNote(existing?.note ?? "");
    setActive(existing?.is_active ?? true);
  }, [supplier, existing]);
  const run = usePosAction(() =>
    rpc(
      supabase.rpc("pos_save_supplier", {
        p_id: existing?.id ?? null,
        p_name: name.trim(),
        p_phone: phone.trim(),
        p_address: address.trim(),
        p_note: note.trim(),
        p_active: active,
      }),
    ),
  );
  return (
    <Dialog open={Boolean(supplier)} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{existing ? `Edit ${existing.name}` : "New supplier"}</DialogTitle>
          <DialogDescription>Who you buy stock from.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="su-name">Name</Label>
          <Input
            id="su-name"
            className="h-11 text-base sm:text-sm"
            placeholder="Teknaf Traders"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="su-phone">Mobile</Label>
          <Input
            id="su-phone"
            inputMode="tel"
            className="h-11 text-base tabular-nums sm:text-sm"
            value={phone}
            maxLength={30}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="su-address">Address (optional)</Label>
          <Input
            id="su-address"
            className="h-11 text-base sm:text-sm"
            value={address}
            maxLength={200}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="su-note">Note (optional)</Label>
          <Input
            id="su-note"
            className="h-11 text-base sm:text-sm"
            placeholder="What they supply, bKash number…"
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        {existing && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />{" "}
            Still buying from them
          </label>
        )}
        <Button
          className="h-11 bg-pos-ocean text-white hover:bg-pos-ocean/90"
          disabled={name.trim().length < 2 || run.isPending}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: () => {
                toast.success(`${name.trim()} saved`);
                onClose();
              },
              onError: (e) => toast.error(posError(e)),
            })
          }
        >
          Save
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function PayDialog({ supplier, onClose }: { supplier: SupplierRow | null; onClose: () => void }) {
  const drawer = useDrawerOpen(Boolean(supplier));
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [fromDrawer, setFromDrawer] = useState(true);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (!supplier) return;
    setAmount(String(Math.max(0, supplier.due_cents) / 100));
    setMethod("cash");
    setRef("");
    setNote("");
    setFromDrawer(true);
    setProblem("");
  }, [supplier]);
  const cents = parseTaka(amount);
  const m = paymentMethods.find((p) => p.id === method)!;
  const run = usePosAction(() =>
    rpc(
      supabase.rpc("pos_pay_supplier", {
        p_supplier: supplier!.id,
        p_amount_cents: cents!,
        p_method: method,
        p_reference: ref.trim(),
        p_from_drawer: method === "cash" && fromDrawer && drawer.data === true,
        p_note: note.trim(),
      }),
    ),
  );
  function save() {
    setProblem("");
    if (!supplier) return;
    if (cents === null) return setProblem("Enter the amount");
    if (cents > supplier.due_cents)
      return setProblem(`That is more than the ${taka(supplier.due_cents)} owed`);
    if (m.needsRef && ref.trim().length < 4) return setProblem(`Enter the ${m.refLabel}`);
    run.mutate(undefined, {
      onSuccess: () => {
        toast.success(`Paid ${taka(cents)} to ${supplier.name}`);
        onClose();
      },
      onError: (e) => setProblem(posError(e)),
    });
  }
  return (
    <Dialog open={Boolean(supplier)} onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="font-sans sm:max-w-sm">
        {supplier && (
          <>
            <DialogHeader>
              <DialogTitle>Pay {supplier.name}</DialogTitle>
              <DialogDescription>
                We owe {taka(supplier.due_cents)}. Pay all of it or part.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-amount">Amount (৳)</Label>
              <Input
                id="sp-amount"
                autoFocus
                inputMode="decimal"
                className="h-12 text-lg tabular-nums"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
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
            <Input
              aria-label="Note"
              placeholder="Note (optional)"
              className="h-11 text-base sm:text-sm"
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
            />
            <p className="text-xs text-pos-muted">Saved as a Market expense too.</p>
            {problem && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                {problem}
              </p>
            )}
            <Button
              className="h-12 bg-pos-ocean font-semibold text-white hover:bg-pos-ocean/90"
              disabled={run.isPending}
              onClick={save}
            >
              {run.isPending ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                `Pay ${cents ? taka(cents) : ""}`
              )}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function LedgerDialog({
  supplier,
  onClose,
  onPay,
}: {
  supplier: SupplierRow | null;
  onClose: () => void;
  onPay: (s: SupplierRow) => void;
}) {
  const q = useSupplierLedger(supplier?.id ?? null);
  const { isAdmin } = usePos();
  const [undo, setUndo] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const voidPay = usePosAction(() =>
    rpc(supabase.rpc("pos_void_supplier_payment", { p_payment: undo!, p_reason: reason.trim() })),
  );
  useEffect(() => {
    setUndo(null);
    setReason("");
  }, [supplier]);
  return (
    <Dialog open={Boolean(supplier)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col font-sans sm:max-w-lg">
        {supplier && (
          <>
            <DialogHeader>
              <DialogTitle>{supplier.name}</DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-x-3">
                {supplier.phone && (
                  <a href={`tel:${supplier.phone}`} className="inline-flex items-center gap-1">
                    <Phone size={13} /> {supplier.phone}
                  </a>
                )}
                <span>
                  We owe{" "}
                  <span
                    className={`font-semibold ${supplier.due_cents > 0 ? "text-red-700" : "text-pos-teal"}`}
                  >
                    {taka(Math.max(0, supplier.due_cents))}
                  </span>
                </span>
              </DialogDescription>
            </DialogHeader>
            <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
            <ul className="min-h-0 flex-1 divide-y divide-pos-line overflow-y-auto rounded-lg border border-pos-line">
              {q.data?.length === 0 && (
                <li className="p-3 text-sm text-pos-muted">No purchases or payments yet.</li>
              )}
              {q.data?.map((r) => (
                <li
                  key={r.id}
                  className={`flex items-center justify-between gap-3 px-3 py-2.5 ${r.voided ? "opacity-50" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {r.title}
                      {r.voided && " (undone)"}
                    </span>
                    <span className="block truncate text-xs text-pos-muted">
                      {shortDate(r.date)}
                      {r.detail ? ` · ${r.detail}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-right">
                    <span>
                      <span
                        className={`block text-sm font-semibold tabular-nums ${r.kind === "payment" ? "text-pos-teal" : ""}`}
                      >
                        {r.kind === "payment" ? "−" : "+"}
                        {taka(r.amount_cents)}
                      </span>
                      <span className="block text-[11px] text-pos-muted tabular-nums">
                        owe {taka(r.due_after)}
                      </span>
                    </span>
                    {isAdmin && r.kind === "payment" && !r.voided && (
                      <button
                        type="button"
                        aria-label="Undo payment"
                        onClick={() => setUndo(r.id)}
                        className="grid size-8 place-items-center rounded-md text-pos-muted hover:bg-pos-ground"
                      >
                        <Undo2 size={14} />
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {undo && (
              <div className="grid gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                <Label htmlFor="sp-reason" className="text-sm">
                  Why undo this payment?
                </Label>
                <Input
                  id="sp-reason"
                  className="h-10 bg-white"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button variant="outline" className="h-10 flex-1" onClick={() => setUndo(null)}>
                    Keep
                  </Button>
                  <Button
                    className="h-10 flex-1 bg-red-700 text-white hover:bg-red-800"
                    disabled={reason.trim().length < 3 || voidPay.isPending}
                    onClick={() =>
                      voidPay.mutate(undefined, {
                        onSuccess: () => {
                          toast.success("Payment undone");
                          setUndo(null);
                          onClose();
                        },
                        onError: (e) => toast.error(posError(e)),
                      })
                    }
                  >
                    Undo payment
                  </Button>
                </div>
              </div>
            )}
            <Button
              className="h-11 gap-1.5 bg-pos-ocean text-white hover:bg-pos-ocean/90"
              disabled={supplier.due_cents <= 0}
              onClick={() => onPay(supplier)}
            >
              <HandCoins size={16} /> Pay {supplier.name}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
