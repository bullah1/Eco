// Stock purchases and the inventory report (tables from supabase-setup/pos-purchases.sql).

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isNotSetUp, type StockItem } from "./pos-extras";

export type Purchase = {
  id: string;
  purchase_no: string;
  supplier: string;
  invoice_ref: string;
  purchase_date: string;
  total_cents: number;
  paid: "paid" | "not_paid";
  note: string;
  created_by_name: string;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
  lines: { item_id: string; quantity: number; cost_cents: number }[];
};

/** Purchases dated in [from, to), newest first, with their lines. */
export function usePurchases(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ["pos", "purchases", from, to],
    enabled,
    queryFn: async () => {
      const head = await supabase
        .from("stock_purchases")
        .select(
          "id, purchase_no, supplier, invoice_ref, purchase_date, total_cents, paid, note, created_by_name, created_at, voided_at, void_reason",
        )
        .gte("purchase_date", from)
        .lt("purchase_date", to)
        .order("purchase_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(500);
      if (head.error) {
        if (isNotSetUp(head.error)) return { notSetUp: true, rows: [] as Purchase[] };
        throw head.error;
      }
      const ids = (head.data ?? []).map((p) => p.id);
      const lines = ids.length
        ? await supabase
            .from("stock_purchase_items")
            .select("purchase_id, item_id, quantity, cost_cents")
            .in("purchase_id", ids)
        : { data: [], error: null };
      if (lines.error) throw lines.error;
      const byPurchase = new Map<string, Purchase["lines"]>();
      for (const l of lines.data ?? [])
        byPurchase.set(l.purchase_id, [
          ...(byPurchase.get(l.purchase_id) ?? []),
          { item_id: l.item_id, quantity: Number(l.quantity), cost_cents: Number(l.cost_cents) },
        ]);
      return {
        notSetUp: false,
        rows: (head.data ?? []).map((p) => ({
          ...p,
          paid: p.paid as Purchase["paid"],
          total_cents: Number(p.total_cents),
          lines: byPurchase.get(p.id) ?? [],
        })) as Purchase[],
      };
    },
  });
}

/** Supplier names used before, most recent first, for the supplier box. */
export function supplierNames(rows: Pick<Purchase, "supplier">[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    const s = r.supplier.trim();
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out;
}

export type MoveForReport = {
  item_id: string;
  kind: "in" | "out" | "count" | "sale";
  change: number;
  cost_cents: number;
  sale_cents: number;
  purchase_id: string | null;
};

export function useStockMovesBetween(fromIso: string, toIso: string, enabled = true) {
  return useQuery({
    queryKey: ["pos", "stock-moves", fromIso, toIso],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_moves")
        .select("item_id, kind, change, cost_cents, sale_cents, purchase_id")
        .gte("created_at", fromIso)
        .lt("created_at", toIso)
        .limit(20000);
      if (error) {
        if (isNotSetUp(error)) return { notSetUp: true, rows: [] as MoveForReport[] };
        throw error;
      }
      return {
        notSetUp: false,
        rows: (data ?? []).map((m) => ({
          ...m,
          kind: m.kind as MoveForReport["kind"],
          change: Number(m.change),
          cost_cents: Number(m.cost_cents),
          sale_cents: Number(m.sale_cents),
        })),
      };
    },
  });
}

/** What the stock on hand is worth at average cost. */
export const itemValue = (i: Pick<StockItem, "quantity" | "avg_cost_cents">) =>
  Math.round(Math.max(0, i.quantity) * i.avg_cost_cents);

export const stockValue = (items: Pick<StockItem, "quantity" | "avg_cost_cents" | "is_active">[]) =>
  items.reduce((s, i) => s + itemValue(i), 0);

export type ItemReport = {
  item_id: string;
  bought: number;
  boughtCents: number;
  sold: number;
  salesCents: number;
  costCents: number;
  used: number;
  usedCents: number;
};

/**
 * Per item for a period: what came in from purchases, what was sold (sales, cost, profit)
 * and what the kitchen used. Undone purchases cancel their own lines out.
 */
export function stockReport(moves: MoveForReport[]) {
  const by = new Map<string, ItemReport>();
  const get = (id: string) => {
    let r = by.get(id);
    if (!r) {
      r = {
        item_id: id,
        bought: 0,
        boughtCents: 0,
        sold: 0,
        salesCents: 0,
        costCents: 0,
        used: 0,
        usedCents: 0,
      };
      by.set(id, r);
    }
    return r;
  };
  for (const m of moves) {
    const r = get(m.item_id);
    if (m.purchase_id) {
      // A purchase (in) or its undo (out with negative amounts).
      r.bought += m.change;
      r.boughtCents += m.cost_cents;
    } else if (m.kind === "in") {
      r.bought += m.change;
      r.boughtCents += m.cost_cents;
    } else if (m.kind === "sale") {
      r.sold += -m.change;
      r.salesCents += m.sale_cents;
      r.costCents += -m.cost_cents;
    } else if (m.kind === "out") {
      r.used += -m.change;
      r.usedCents += -m.cost_cents;
    }
  }
  const rows = [...by.values()];
  const totals = rows.reduce(
    (t, r) => ({
      boughtCents: t.boughtCents + r.boughtCents,
      salesCents: t.salesCents + r.salesCents,
      costCents: t.costCents + r.costCents,
      usedCents: t.usedCents + r.usedCents,
    }),
    { boughtCents: 0, salesCents: 0, costCents: 0, usedCents: 0 },
  );
  return { rows, totals: { ...totals, profitCents: totals.salesCents - totals.costCents } };
}
