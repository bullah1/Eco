import { describe, expect, it } from "vitest";
import { itemValue, stockReport, supplierNames, type MoveForReport } from "./pos-inventory";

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
