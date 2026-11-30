// Restaurant and kitchen data for the POS. Writes go through pos_* functions.

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type TicketItem = {
  id: string;
  menu_item_id: string | null;
  /** Set for shop items sold from stock; these never go to the kitchen. */
  stock_item_id?: string | null;
  name: string;
  unit_price_cents: number;
  quantity: number;
  sent_qty: number;
  created_at: string;
};

export type Ticket = {
  id: string;
  ticket_no: string;
  table_id: string | null;
  label: string;
  note: string;
  guest_phone: string;
  status: "open" | "paid" | "charged" | "cancelled";
  opened_at: string;
  /** Amount off the whole order. */
  discount_cents: number;
  items: TicketItem[];
};

export type RestTable = { id: string; name: string; sort_order: number; is_active: boolean };
export type MenuEntry = {
  id: string;
  name: string;
  category: string;
  price_cents: number;
  sort_order: number;
  /** Shop item sold from stock: how many are left. */
  stock?: { left: number; unit: string };
};

export const SHOP_CATEGORY = "Shop";

/** Menu sections that are not cooked: they never go to the kitchen. */
const NOT_KITCHEN = new Set(["service", "services", "activity", "activities"]);
export const kitchenCategory = (category: string) =>
  category !== SHOP_CATEGORY && !NOT_KITCHEN.has(category.trim().toLowerCase());

/** Does this order line go to the kitchen? Unknown dishes do, to be safe. */
export function goesToKitchen(
  line: Pick<TicketItem, "menu_item_id" | "stock_item_id">,
  menu: Pick<MenuEntry, "id" | "category">[],
) {
  if (line.stock_item_id) return false;
  const m = menu.find((x) => x.id === line.menu_item_id);
  return m ? kitchenCategory(m.category) : true;
}

/** The id a line is keyed by: the dish, or the stock item for shop lines. */
export const lineKey = (i: Pick<TicketItem, "menu_item_id" | "stock_item_id">) =>
  i.menu_item_id ?? i.stock_item_id ?? null;

export const ticketTotal = (items: Pick<TicketItem, "quantity" | "unit_price_cents">[]) =>
  items.reduce((s, i) => s + i.quantity * i.unit_price_cents, 0);

/** Dishes added since the last time the order went to the kitchen. */
export const unsentCount = (
  items: (Pick<TicketItem, "quantity" | "sent_qty"> & { stock_item_id?: string | null })[],
) => items.reduce((s, i) => s + (i.stock_item_id ? 0 : Math.max(0, i.quantity - i.sent_qty)), 0);

export function minutesSince(iso: string, now: number = Date.now()) {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
}

export function ticketPlace(
  t: Pick<Ticket, "table_id" | "label" | "ticket_no"> & { guest_phone?: string },
  tables: RestTable[],
) {
  const table = t.table_id ? tables.find((x) => x.id === t.table_id) : undefined;
  return table
    ? t.label
      ? `${table.name} · ${t.label}`
      : table.name
    : t.label || t.guest_phone || `Counter ${t.ticket_no}`;
}

/** Menu grouped by category in menu order, optionally filtered by a search word. */
export function groupMenu(menu: MenuEntry[], search = "") {
  const q = search.trim().toLowerCase();
  const list = q
    ? menu.filter((m) => m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q))
    : menu;
  const groups = new Map<string, MenuEntry[]>();
  for (const m of [...list].sort((a, b) => a.sort_order - b.sort_order))
    groups.set(m.category, [...(groups.get(m.category) ?? []), m]);
  return [...groups.entries()];
}

export function useRestaurant(enabled = true) {
  return useQuery({
    queryKey: ["pos", "restaurant"],
    enabled,
    refetchInterval: 15_000,
    queryFn: async () => {
      const [tables, tickets, menu, shop] = await Promise.all([
        supabase
          .from("restaurant_tables")
          .select("id, name, sort_order, is_active")
          .eq("is_active", true)
          .order("sort_order"),
        supabase
          .from("restaurant_tickets")
          .select(
            "id, ticket_no, table_id, label, note, guest_phone, status, opened_at, discount_cents, restaurant_ticket_items(id, menu_item_id, stock_item_id, name, unit_price_cents, quantity, sent_qty, created_at)",
          )
          .eq("status", "open")
          .order("opened_at"),
        supabase
          .from("menu_items")
          .select("id, name, category, price_cents, sort_order")
          .eq("is_available", true)
          .order("sort_order"),
        supabase
          .from("stock_items")
          .select("id, name, unit, quantity, sell_price_cents")
          .eq("for_sale", true)
          .eq("is_active", true)
          .order("name"),
      ]);
      for (const r of [tables, tickets, menu]) if (r.error) throw r.error;
      // Shop items are optional: older databases without the columns just show no shop.
      const shopItems: MenuEntry[] = shop.error
        ? []
        : (shop.data ?? []).map((s, k) => ({
            id: s.id,
            name: s.name,
            category: SHOP_CATEGORY,
            price_cents: s.sell_price_cents,
            sort_order: 1_000_000 + k,
            stock: { left: Number(s.quantity), unit: s.unit },
          }));
      return {
        tables: (tables.data ?? []) as RestTable[],
        tickets: (tickets.data ?? []).map(({ restaurant_ticket_items, ...t }) => ({
          ...t,
          status: t.status as Ticket["status"],
          discount_cents: Number(t.discount_cents ?? 0),
          items: ((restaurant_ticket_items ?? []) as TicketItem[])
            .slice()
            .sort((a, b) => a.created_at.localeCompare(b.created_at)),
        })) as Ticket[],
        menu: [...((menu.data ?? []) as MenuEntry[]), ...shopItems],
      };
    },
  });
}

export type KitchenTicket = {
  id: string;
  kot_no: string;
  status: "new" | "preparing" | "ready" | "served";
  created_at: string;
  items: { name: string; qty: number }[];
  place: string;
  note: string;
};

export type WebKitchenOrder = {
  id: string;
  order_number: string;
  status: string;
  delivery: string;
  room_label: string;
  guest_name: string;
  note: string;
  created_at: string;
  items: { name: string; quantity: number }[];
};

export function useKitchen(enabled = true) {
  return useQuery({
    queryKey: ["pos", "kitchen"],
    enabled,
    refetchInterval: 10_000,
    queryFn: async () => {
      const [kots, web, tables] = await Promise.all([
        supabase
          .from("kitchen_tickets")
          .select(
            "id, kot_no, status, created_at, items, restaurant_tickets(ticket_no, table_id, label, note)",
          )
          .neq("status", "served")
          .order("created_at")
          .limit(100),
        supabase
          .from("service_orders")
          .select(
            "id, order_number, status, delivery, room_label, guest_name, note, created_at, service_order_items(name, quantity)",
          )
          .in("status", ["pending", "confirmed", "preparing"])
          .order("created_at")
          .limit(100),
        supabase.from("restaurant_tables").select("id, name, sort_order, is_active"),
      ]);
      for (const r of [kots, web, tables]) if (r.error) throw r.error;
      const tableList = (tables.data ?? []) as RestTable[];
      return {
        kots: (kots.data ?? []).map((k) => {
          const t = k.restaurant_tickets as {
            ticket_no: string;
            table_id: string | null;
            label: string;
            note: string;
          } | null;
          return {
            id: k.id,
            kot_no: k.kot_no,
            status: k.status as KitchenTicket["status"],
            created_at: k.created_at,
            items: (Array.isArray(k.items) ? k.items : []) as { name: string; qty: number }[],
            place: t ? ticketPlace(t, tableList) : "",
            note: t?.note ?? "",
          } satisfies KitchenTicket;
        }),
        web: (web.data ?? []).map(({ service_order_items, ...o }) => ({
          ...o,
          items: (service_order_items ?? []) as { name: string; quantity: number }[],
        })) as WebKitchenOrder[],
      };
    },
  });
}

/** What the guest pays: the items minus the discount, never below zero. */
export const ticketDue = (
  items: Pick<TicketItem, "quantity" | "unit_price_cents">[],
  discountCents: number,
) => Math.max(0, ticketTotal(items) - discountCents);

/** Rank of each dish or shop item by how much it sold in the last 30 days (0 = best). */
export function useBestSellers(enabled = true) {
  return useQuery({
    queryKey: ["pos", "best-sellers"],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("pos_best_sellers", { p_days: 30 });
      if (error) return new Map<string, number>();
      const rank = new Map<string, number>();
      (data ?? []).forEach((r, i) => {
        const k = r.menu_item_id ?? r.stock_item_id;
        if (k && !rank.has(k)) rank.set(k, i);
      });
      return rank;
    },
  });
}

/** Best sellers first, then the usual menu order. */
export function sortByBest<T extends { id: string; sort_order: number }>(
  list: T[],
  rank: Map<string, number>,
) {
  return [...list].sort(
    (a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) || a.sort_order - b.sort_order,
  );
}

export type KnownCustomer = {
  key: string;
  name: string;
  phone: string;
  visits: number;
  last: string;
};

/** Customers we have seen, by mobile number: bills opened plus POS orders paid with a number. */
export function knownCustomers(
  bills: { guest_name: string; guest_phone: string; opened_at: string }[],
  orders: { label: string; guest_phone: string; closed_at: string | null }[],
  keyOf: (phone: string) => string,
): KnownCustomer[] {
  const by = new Map<string, KnownCustomer>();
  const add = (name: string, phone: string, at: string) => {
    const key = keyOf(phone);
    if (key.length < 7) return;
    const c = by.get(key);
    if (!c) by.set(key, { key, name: name.trim(), phone: phone.trim(), visits: 1, last: at });
    else {
      c.visits += 1;
      if (at > c.last) {
        c.last = at;
        if (name.trim()) c.name = name.trim();
        c.phone = phone.trim();
      } else if (!c.name && name.trim()) c.name = name.trim();
    }
  };
  for (const b of bills) add(b.guest_name, b.guest_phone, b.opened_at);
  for (const o of orders) if (o.closed_at) add(o.label, o.guest_phone, o.closed_at);
  return [...by.values()].sort((a, b) => b.last.localeCompare(a.last));
}

export function useKnownCustomers(keyOf: (phone: string) => string, enabled = true) {
  return useQuery({
    queryKey: ["pos", "known-customers"],
    enabled,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const [bills, orders] = await Promise.all([
        supabase
          .from("stay_accounts")
          .select("guest_name, guest_phone, opened_at")
          .neq("guest_phone", "")
          .order("opened_at", { ascending: false })
          .limit(5000),
        supabase
          .from("restaurant_tickets")
          .select("label, guest_phone, closed_at")
          .eq("status", "paid")
          .neq("guest_phone", "")
          .order("closed_at", { ascending: false })
          .limit(5000),
      ]);
      if (bills.error) throw bills.error;
      if (orders.error) throw orders.error;
      return knownCustomers(bills.data ?? [], orders.data ?? [], keyOf);
    },
  });
}
