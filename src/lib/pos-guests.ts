// Guest profiles keyed by mobile number (supabase-setup/pos-guests.sql).
// The directory combines saved profiles with visit and money history from bills.
// Hooks return `notSetUp` instead of failing before that SQL has been applied,
// so the existing Customers bills screen keeps working.

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { phoneKey, phoneOk, rpc } from "./pos";
import { isNotSetUp } from "./pos-extras";

// guest_profiles is not in the generated Database types until pos-guests.sql is
// applied in Supabase and Lovable regenerates them. Keep the cast in one place.
type GuestDbResult<T> = PromiseLike<{ data: T; error: unknown }>;
const guestDb = supabase as unknown as {
  rpc: (name: string, args: Record<string, unknown>) => GuestDbResult<unknown>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => { maybeSingle: () => GuestDbResult<GuestProfile | null> };
    };
  };
};

export const guestTags = [
  { id: "vip", label: "VIP" },
  { id: "regular", label: "Regular" },
  { id: "family", label: "Family" },
  { id: "corporate", label: "Corporate" },
  { id: "do_not_book", label: "Do not book" },
] as const;

export type GuestTag = (typeof guestTags)[number]["id"];
export type GuestIdType = "" | "nid" | "passport" | "driving" | "other";

export const guestIdTypes: { id: GuestIdType; label: string }[] = [
  { id: "", label: "No ID saved" },
  { id: "nid", label: "NID" },
  { id: "passport", label: "Passport" },
  { id: "driving", label: "Driving licence" },
  { id: "other", label: "Other ID" },
];

export type GuestProfile = {
  phone_key: string;
  name: string;
  phone: string;
  email: string;
  id_type: GuestIdType;
  id_number: string;
  address: string;
  tags: GuestTag[];
  preferences: string;
  updated_at: string;
  updated_by_name: string;
};

export type GuestDirectoryRow = {
  phone_key: string;
  name: string;
  phone: string;
  visits: number;
  nights: number;
  spent_cents: number;
  due_cents: number;
  first_visit: string | null;
  last_visit: string | null;
  upcoming: number;
  tags: GuestTag[];
  has_profile: boolean;
};

export type GuestProfileInput = {
  name: string;
  phone: string;
  email: string;
  idType: GuestIdType;
  idNumber: string;
  address: string;
  tags: GuestTag[];
  preferences: string;
};

export function guestTagLabel(tag: string): string {
  return guestTags.find((t) => t.id === tag)?.label ?? tag;
}

export function cleanGuestTags(tags: readonly string[] | null | undefined): GuestTag[] {
  const allowed = new Set<string>(guestTags.map((t) => t.id));
  return [...new Set(tags ?? [])].filter((tag): tag is GuestTag => allowed.has(tag));
}

export type GuestWarning = {
  level: "stop" | "vip";
  title: string;
  detail: string;
};

/** The warning staff must see before a booking or check-in is saved. */
export function guestWarning(tags: readonly string[] | null | undefined): GuestWarning | null {
  const clean = cleanGuestTags(tags);
  if (clean.includes("do_not_book")) {
    return {
      level: "stop",
      title: "Do not book this guest",
      detail: "This mobile number is marked “Do not book”. Check with an admin before continuing.",
    };
  }
  if (clean.includes("vip")) {
    return {
      level: "vip",
      title: "VIP guest",
      detail: "This guest is marked VIP. Check their saved preferences before confirming.",
    };
  }
  return null;
}

export function guestProfileProblem(input: GuestProfileInput): string | null {
  if (!phoneOk(input.phone) || phoneKey(input.phone).length < 7) {
    return "Enter a valid mobile number";
  }
  if (input.name.trim().length < 2) return "Enter the guest's name";
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return "Enter a valid email, or leave it empty";
  }
  if (input.idNumber.trim() && !input.idType) return "Choose the ID type";
  if (input.idType && input.idNumber.trim().length < 3) return "Enter the ID number";
  return null;
}

/** Every known guest, newest visit first. Search is handled by the database. */
export function useGuestDirectory(search = "", enabled = true) {
  return useQuery({
    queryKey: ["pos", "guest-directory", search.trim()],
    enabled,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await guestDb.rpc("pos_guest_directory", {
        p_search: search.trim(),
        p_limit: 300,
      });
      if (error) {
        if (isNotSetUp(error)) return { notSetUp: true, rows: [] as GuestDirectoryRow[] };
        throw error;
      }
      const rows = ((data ?? []) as GuestDirectoryRow[]).map((row) => ({
        ...row,
        tags: cleanGuestTags(row.tags),
      }));
      return { notSetUp: false, rows };
    },
  });
}

/** The saved profile for one mobile number, if staff have created one. */
export function useGuestProfile(phone: string, enabled = true) {
  const key = phoneKey(phone);
  return useQuery({
    queryKey: ["pos", "guest-profile", key],
    enabled: enabled && key.length >= 7,
    queryFn: async () => {
      const { data, error } = await guestDb
        .from("guest_profiles")
        .select(
          "phone_key, name, phone, email, id_type, id_number, address, tags, preferences, updated_at, updated_by_name",
        )
        .eq("phone_key", key)
        .maybeSingle();
      if (error) {
        if (isNotSetUp(error)) return { notSetUp: true, profile: null as GuestProfile | null };
        throw error;
      }
      const profile = data ? ({ ...data, tags: cleanGuestTags(data.tags) } as GuestProfile) : null;
      return { notSetUp: false, profile };
    },
  });
}

/** Create or update the profile for a mobile number. Returns its phone key. */
export function saveGuestProfile(input: GuestProfileInput): Promise<string> {
  return rpc(
    guestDb.rpc("pos_guest_save", {
      p_phone: input.phone.trim(),
      p_name: input.name.trim(),
      p_email: input.email.trim(),
      p_id_type: input.idType,
      p_id_number: input.idNumber.trim(),
      p_address: input.address.trim(),
      p_tags: input.tags,
      p_preferences: input.preferences.trim(),
    }) as GuestDbResult<string>,
  );
}
