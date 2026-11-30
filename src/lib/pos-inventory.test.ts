import { describe, expect, it } from "vitest";
import {
  itemValue,
  stockReport,
  supplierLedger,
  supplierNames,
  type MoveForReport,
} from "./pos-inventory";

const mv = (extra: Partial<MoveForReport>): MoveForReport => ({
  item_id: "water",
  kind: "in",
  change: 0,
  cost_cents: 0,
  sale_cents: 0,
  purchase_id: null,
  ...extra,
});

describe("inventory report", () => {
  it("adds up purchases, sales, cost and profit", () => {
    const { rows, totals } = stockReport([
      mv({ change: 20, cost_cents: 80000, purchase_id: "p1" }),
      mv({ kind: "sale", change: -5, cost_cents: -20000, sale_cents: 30000 }),
      mv({ item_id: "rice", kind: "out", change: -2.5, cost_cents: -20000 }),
      // an undone purchase cancels out
      mv({ item_id: "rice", change: 10, cost_cents: 50000, purchase_id: "p2" }),
      mv({ item_id: "rice", kind: "out", change: -10, cost_cents: -50000, purchase_id: "p2" }),
    ]);
    const water = rows.find((r) => r.item_id === "water")!;
    expect(water).toMatchObject({
      bought: 20,
      boughtCents: 80000,
      sold: 5,
      salesCents: 30000,
      costCents: 20000,
    });
    const rice = rows.find((r) => r.item_id === "rice")!;
    expect(rice).toMatchObject({ bought: 0, boughtCents: 0, used: 2.5, usedCents: 20000 });
    expect(totals).toEqual({
      boughtCents: 80000,
      salesCents: 30000,
      costCents: 20000,
      usedCents: 20000,
      profitCents: 10000,
    });
  });
  it("values stock at average cost and never below zero", () => {
    expect(itemValue({ quantity: 15, avg_cost_cents: 4000 })).toBe(60000);
    expect(itemValue({ quantity: -1, avg_cost_cents: 4000 })).toBe(0);
  });
  it("lists each supplier once", () => {
    expect(
      supplierNames([
        { supplier: "Teknaf Traders" },
        { supplier: "teknaf traders" },
        { supplier: "" },
        { supplier: "Cox Bazar Fish" },
      ]),
    ).toEqual(["Teknaf Traders", "Cox Bazar Fish"]);
  });
});

describe("supplier ledger", () => {
  it("runs what is owed through purchases and payments", () => {
    const l = supplierLedger(
      [
        {
          id: "p1",
          purchase_no: "P0001",
          purchase_date: "2026-11-28",
          created_at: "2026-11-28T04:00:00Z",
          total_cents: 50000,
          paid: "not_paid",
          invoice_ref: "",
          voided_at: null,
        },
        {
          id: "p2",
          purchase_no: "P0002",
          purchase_date: "2026-11-29",
          created_at: "2026-11-29T04:00:00Z",
          total_cents: 9000,
          paid: "paid",
          invoice_ref: "A1",
          voided_at: null,
        },
        {
          id: "p3",
          purchase_no: "P0003",
          purchase_date: "2026-11-30",
          created_at: "2026-11-30T04:00:00Z",
          total_cents: 20000,
          paid: "not_paid",
          invoice_ref: "",
          voided_at: null,
        },
      ],
      [
        {
          id: "y1",
          amount_cents: 30000,
          method: "cash",
          reference: "",
          note: "",
          created_at: "2026-11-29T10:00:00Z",
          created_by_name: "Rakib",
          voided_at: null,
        },
        {
          id: "y2",
          amount_cents: 5000,
          method: "cash",
          reference: "",
          note: "",
          created_at: "2026-11-30T10:00:00Z",
          created_by_name: "Rakib",
          voided_at: "2026-11-30T11:00:00Z",
        },
      ],
    );
    expect(l.map((r) => [r.id, r.due_after])).toEqual([
      ["y2", 40000],
      ["p3", 40000],
      ["y1", 20000],
      ["p2", 50000],
      ["p1", 50000],
    ]);
  });
});
