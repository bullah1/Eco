import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { nights } from "./pos";

export type DueApproval = {
  id: string;
  account_id: string;
  guest_phone: string;
  amount_cents: number;
  reason: string;
  promised_date: string;
  note: string;
  approved_by_name: string;
  created_at: string;
};

export const dueReasonLabel: Record<string, string> = {
  corporate_billing: "Corporate billing",
  regular_guest: "Regular guest",
  owner_approved: "Owner approved",
  emergency: "Emergency",
  other: "Other",
};

export function dueAgeLabel(promisedDate: string, today: string): string {
  const overdue = nights(promisedDate, today);
  if (promisedDate >= today) return `promised ${promisedDate}`;
  return `${overdue} day${overdue === 1 ? "" : "s"} overdue`;
}

// pos_due_approvals is not in generated types until the SQL is applied.
const db = supabase as unknown as {
  from: (table: string) => {
    select: (cols: string) => {
      order: (
        col: string,
        opts: { ascending: boolean },
      ) => Promise<{ data: DueApproval[] | null; error: { message: string } | null }>;
    };
  };
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};

export function useDueApprovals(enabled = true) {
  return useQuery({
    queryKey: ["pos", "due-approvals"],
    enabled,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await db
        .from("pos_due_approvals")
        .select(
          "id, account_id, guest_phone, amount_cents, reason, promised_date, note, approved_by_name, created_at",
        )
        .order("created_at", { ascending: false });
      if (error) {
        if (/pos_due_approvals|schema cache|does not exist/i.test(error.message))
          return { rows: [] as DueApproval[], notSetUp: true };
        throw new Error(error.message);
      }
      return { rows: data ?? [], notSetUp: false };
    },
  });
}

export async function approveDue(args: {
  accountId: string;
  reason: string;
  promisedDate: string;
  note: string;
}) {
  const { error } = await db.rpc("pos_approve_due", {
    p_account: args.accountId,
    p_reason: args.reason,
    p_promised_date: args.promisedDate,
    p_note: args.note,
  });
  if (error) throw new Error(error.message);
}
