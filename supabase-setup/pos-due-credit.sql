-- NOT APPLIED YET: run in Supabase SQL Editor before using Approve due.
-- POS Phase 4: strict credit/due approval.
-- Rules: admin-only approval, promised date within 7 days, due cap ৳20,000
-- unless reason is owner_approved, and no new approval while an older
-- approval for the same mobile number is overdue.

CREATE TABLE IF NOT EXISTS public.pos_due_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.stay_accounts(id),
  guest_phone text NOT NULL DEFAULT '',
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  reason text NOT NULL CHECK (reason IN ('corporate_billing', 'regular_guest', 'owner_approved', 'emergency', 'other')),
  promised_date date NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  approved_by uuid,
  approved_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pos_due_approvals_account_idx ON public.pos_due_approvals (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.pos_due_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.stay_accounts(id),
  kind text NOT NULL CHECK (kind IN ('called', 'whatsapp', 'promised', 'disputed', 'no_answer')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  promised_date date,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pos_due_followups_account_idx ON public.pos_due_followups (account_id, created_at DESC);

ALTER TABLE public.pos_due_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_due_followups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff read due approvals" ON public.pos_due_approvals;
CREATE POLICY "staff read due approvals" ON public.pos_due_approvals
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
DROP POLICY IF EXISTS "staff read due followups" ON public.pos_due_followups;
CREATE POLICY "staff read due followups" ON public.pos_due_followups
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
REVOKE ALL ON public.pos_due_approvals, public.pos_due_followups FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.pos_due_approvals, public.pos_due_followups FROM authenticated;
GRANT SELECT ON public.pos_due_approvals, public.pos_due_followups TO authenticated;

CREATE OR REPLACE FUNCTION public.pos_approve_due(
  p_account uuid, p_reason text, p_promised_date date, p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance bigint;
  v_phone text;
  v_key text;
  v_id uuid;
BEGIN
  PERFORM public.pos_require_admin();
  PERFORM public.pos_lock_open_account(p_account);
  SELECT guest_phone INTO v_phone FROM public.stay_accounts WHERE id = p_account;
  v_key := public.pos_phone_key(COALESCE(v_phone, ''));
  IF char_length(v_key) < 10 THEN
    RAISE EXCEPTION 'A valid mobile number is required for due approval' USING ERRCODE = 'P0001';
  END IF;
  IF p_reason NOT IN ('corporate_billing', 'regular_guest', 'owner_approved', 'emergency', 'other') THEN
    RAISE EXCEPTION 'Choose a due reason' USING ERRCODE = 'P0001';
  END IF;
  IF p_promised_date IS NULL OR p_promised_date < public.resort_today()
     OR p_promised_date > public.resort_today() + 7 THEN
    RAISE EXCEPTION 'Promised date must be within 7 days' USING ERRCODE = 'P0001';
  END IF;
  SELECT balance_cents INTO v_balance FROM public.stay_account_totals WHERE account_id = p_account;
  IF COALESCE(v_balance, 0) <= 0 THEN
    RAISE EXCEPTION 'There is no due balance to approve' USING ERRCODE = 'P0001';
  END IF;
  IF v_balance > 2000000 AND p_reason <> 'owner_approved' THEN
    RAISE EXCEPTION 'Due above ৳20,000 needs owner approval' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.pos_due_approvals d
    JOIN public.stay_accounts a ON a.id = d.account_id
    JOIN public.stay_account_totals t ON t.account_id = a.id
    WHERE public.pos_phone_key(a.guest_phone) = v_key
      AND d.account_id <> p_account
      AND d.promised_date < public.resort_today()
      AND t.balance_cents > 0
  ) THEN
    RAISE EXCEPTION 'This guest already has overdue due. Collect that first' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.pos_due_approvals
    (account_id, guest_phone, amount_cents, reason, promised_date, note, approved_by, approved_by_name)
  VALUES
    (p_account, v_phone, v_balance, p_reason, p_promised_date,
     left(btrim(COALESCE(p_note, '')), 500), auth.uid(), public.pos_actor_name())
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.pos_due_followup(
  p_account uuid, p_kind text, p_note text, p_promised_date date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM public.pos_require_staff();
  IF p_kind NOT IN ('called', 'whatsapp', 'promised', 'disputed', 'no_answer') THEN
    RAISE EXCEPTION 'Choose a follow-up type' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.pos_due_followups (account_id, kind, note, promised_date, created_by_name)
  VALUES (p_account, p_kind, left(btrim(COALESCE(p_note, '')), 500), p_promised_date, public.pos_actor_name())
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- Checkout with approved due: rooms are released, the bill stays open in the due queue.
CREATE OR REPLACE FUNCTION public.pos_check_out(p_account uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_balance bigint; v_order text; v_approved bigint;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_account(p_account);
  IF NOT EXISTS (SELECT 1 FROM public.reservations WHERE account_id = p_account AND stay_status = 'in_house') THEN
    RAISE EXCEPTION 'No rooms on this account are checked in' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.reservations WHERE account_id = p_account AND stay_status = 'in_house'
              AND check_out > GREATEST(public.resort_today(), check_in + 1)) THEN
    RAISE EXCEPTION 'The guest is leaving early. End the stay today first so the room charge is right' USING ERRCODE = 'P0003';
  END IF;
  SELECT o.order_number INTO v_order FROM public.service_orders o
   JOIN public.reservations r ON r.id = o.reservation_id
   WHERE r.account_id = p_account AND o.bill_status = 'unbilled' AND o.status <> 'cancelled'
     AND o.subtotal_cents > 0 LIMIT 1;
  IF v_order IS NOT NULL THEN
    RAISE EXCEPTION 'Website order % is not on the bill yet', v_order USING ERRCODE = 'P0001';
  END IF;
  SELECT balance_cents INTO v_balance FROM public.stay_account_totals WHERE account_id = p_account;
  SELECT COALESCE(MAX(amount_cents), 0) INTO v_approved
    FROM public.pos_due_approvals WHERE account_id = p_account;
  IF v_balance < 0 THEN
    RAISE EXCEPTION 'Advance is still held on this bill' USING ERRCODE = 'P0001';
  END IF;
  IF v_balance > 0 AND v_approved < v_balance THEN
    RAISE EXCEPTION 'Collect the balance, or get admin due approval, before check-out' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.room_units SET housekeeping = 'dirty'
   WHERE id IN (SELECT room_unit_id FROM public.reservations WHERE account_id = p_account AND stay_status = 'in_house');
  UPDATE public.reservations SET stay_status = 'checked_out', checked_out_at = now()
   WHERE account_id = p_account AND stay_status = 'in_house';
  IF v_balance = 0 THEN
    UPDATE public.stay_accounts SET status = 'closed', closed_at = now(), closed_by = auth.uid() WHERE id = p_account;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.pos_approve_due(uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_approve_due(uuid, text, date, text) TO authenticated;
REVOKE ALL ON FUNCTION public.pos_due_followup(uuid, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_due_followup(uuid, text, text, date) TO authenticated;
REVOKE ALL ON FUNCTION public.pos_check_out(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_check_out(uuid) TO authenticated;
