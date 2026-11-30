-- Travel desk: guests ask for bus, air, ship, speedboat, boat or jetty pick-up tickets on the
-- website; staff check, call the guest, put the ticket on the guest's bill, take payment there and
-- hand over the ticket. Run after pos-customer-accounts.sql. (Applied as pos_tickets.)
--
-- Status: new -> quoted (price told on the phone) -> billed (on the guest's bill, paid there)
--         -> issued (ticket handed over); or cancelled.
-- Money goes through the guest's bill (stay_accounts), so payments, the cash drawer and reports
-- already count it. What the transport company was paid can be saved as a Transport expense.

CREATE SEQUENCE IF NOT EXISTS public.ticket_request_seq START 1;
CREATE TABLE IF NOT EXISTS public.ticket_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no text NOT NULL UNIQUE DEFAULT ('TK' || lpad(nextval('public.ticket_request_seq')::text, 4, '0')),
  kind text NOT NULL CHECK (kind IN ('bus', 'air', 'ship', 'speedboat', 'boat', 'jetty')),
  from_place text NOT NULL DEFAULT '' CHECK (char_length(from_place) <= 80),
  to_place text NOT NULL DEFAULT '' CHECK (char_length(to_place) <= 80),
  travel_date date NOT NULL,
  return_date date,
  passengers int NOT NULL CHECK (passengers BETWEEN 1 AND 60),
  seat_class text NOT NULL DEFAULT '' CHECK (char_length(seat_class) <= 60),
  guest_name text NOT NULL CHECK (char_length(guest_name) BETWEEN 2 AND 100),
  guest_phone text NOT NULL CHECK (char_length(guest_phone) BETWEEN 7 AND 30),
  guest_email text NOT NULL DEFAULT '' CHECK (char_length(guest_email) <= 120),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  booking_ref text NOT NULL DEFAULT '' CHECK (char_length(booking_ref) <= 40),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'quoted', 'billed', 'issued', 'cancelled')),
  ticket_price_cents bigint NOT NULL DEFAULT 0 CHECK (ticket_price_cents >= 0),
  service_cents bigint NOT NULL DEFAULT 0 CHECK (service_cents >= 0),
  account_id uuid REFERENCES public.stay_accounts(id) ON DELETE SET NULL,
  charge_id uuid,
  ticket_ref text NOT NULL DEFAULT '' CHECK (char_length(ticket_ref) <= 120),
  staff_note text NOT NULL DEFAULT '' CHECK (char_length(staff_note) <= 500),
  expense_id uuid REFERENCES public.expenses(id) ON DELETE SET NULL,
  handled_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_requests_status_idx ON public.ticket_requests (status, travel_date);
CREATE INDEX IF NOT EXISTS ticket_requests_created_idx ON public.ticket_requests (created_at DESC);

ALTER TABLE public.ticket_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff read ticket requests" ON public.ticket_requests;
CREATE POLICY "staff read ticket requests" ON public.ticket_requests
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
REVOKE ALL ON public.ticket_requests FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.ticket_requests FROM authenticated;
GRANT SELECT ON public.ticket_requests TO authenticated;

-- Website: anyone can ask for tickets (no sign-in), with basic checks and a per-number limit.
CREATE OR REPLACE FUNCTION public.request_tickets(p_requests jsonb, p_name text, p_phone text, p_email text, p_booking_ref text)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := btrim(COALESCE(p_name, ''));
  v_phone text := regexp_replace(btrim(COALESCE(p_phone, '')), '\s+', '', 'g');
  v_out text[] := '{}'; r jsonb; v_no text; v_date date; v_ret date; v_pax int; v_kind text;
BEGIN
  IF char_length(v_name) < 2 OR char_length(v_name) > 100 THEN RAISE EXCEPTION 'Please enter your name.' USING ERRCODE = 'P0001'; END IF;
  IF v_phone !~ '^\+?[0-9-]{7,20}$' THEN RAISE EXCEPTION 'Please enter a valid mobile number.' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(p_requests) <> 'array' OR jsonb_array_length(p_requests) = 0 THEN
    RAISE EXCEPTION 'Choose at least one ticket.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_array_length(p_requests) > 6 THEN RAISE EXCEPTION 'Please ask for at most 6 tickets at once.' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.ticket_requests t WHERE public.pos_phone_key(t.guest_phone) = public.pos_phone_key(v_phone)
        AND t.status = 'new' AND t.created_at > now() - interval '1 day') >= 12 THEN
    RAISE EXCEPTION 'There are already many requests for this number. Please call the resort.' USING ERRCODE = 'P0001';
  END IF;
  FOR r IN SELECT * FROM jsonb_array_elements(p_requests) LOOP
    v_kind := r->>'kind';
    IF v_kind NOT IN ('bus', 'air', 'ship', 'speedboat', 'boat', 'jetty') THEN
      RAISE EXCEPTION 'Choose the kind of ticket.' USING ERRCODE = 'P0001';
    END IF;
    BEGIN
      v_date := (r->>'travel_date')::date;
      v_ret := NULLIF(r->>'return_date', '')::date;
      v_pax := (r->>'passengers')::int;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Check the dates and the number of travellers.' USING ERRCODE = 'P0001';
    END;
    IF v_date IS NULL OR v_date < public.resort_today() OR v_date > public.resort_today() + 365 THEN
      RAISE EXCEPTION 'Choose a travel date from today.' USING ERRCODE = 'P0001';
    END IF;
    IF v_ret IS NOT NULL AND v_ret < v_date THEN RAISE EXCEPTION 'The return date is before the travel date.' USING ERRCODE = 'P0001'; END IF;
    IF v_pax IS NULL OR v_pax < 1 OR v_pax > 60 THEN RAISE EXCEPTION 'Enter how many people travel (1 to 60).' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.ticket_requests (kind, from_place, to_place, travel_date, return_date, passengers, seat_class,
                                        guest_name, guest_phone, guest_email, note, booking_ref)
    VALUES (v_kind, left(btrim(COALESCE(r->>'from', '')), 80), left(btrim(COALESCE(r->>'to', '')), 80), v_date, v_ret, v_pax,
            left(btrim(COALESCE(r->>'class', '')), 60), v_name, v_phone, left(btrim(COALESCE(p_email, '')), 120),
            left(btrim(COALESCE(r->>'note', '')), 500), upper(left(btrim(COALESCE(p_booking_ref, '')), 40)))
    RETURNING request_no INTO v_no;
    v_out := v_out || v_no;
  END LOOP;
  RETURN v_out;
END $$;

-- Staff: save the price told to the guest (ticket price + our service charge) and a note.
CREATE OR REPLACE FUNCTION public.pos_ticket_quote(p_id uuid, p_ticket_cents bigint, p_service_cents bigint, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE t record;
BEGIN
  PERFORM public.pos_require_staff();
  SELECT * INTO t FROM public.ticket_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = 'P0001'; END IF;
  IF t.status NOT IN ('new', 'quoted') THEN RAISE EXCEPTION 'This request is already on a bill' USING ERRCODE = 'P0001'; END IF;
  IF COALESCE(p_ticket_cents, 0) <= 0 THEN RAISE EXCEPTION 'Enter the ticket price' USING ERRCODE = 'P0001'; END IF;
  IF COALESCE(p_service_cents, 0) < 0 THEN RAISE EXCEPTION 'Check the service charge' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ticket_requests
     SET status = 'quoted', ticket_price_cents = p_ticket_cents, service_cents = COALESCE(p_service_cents, 0),
         staff_note = left(btrim(COALESCE(p_note, '')), 500), handled_by_name = public.pos_actor_name(), updated_at = now()
   WHERE id = p_id;
END $$;

-- Staff: the guest agreed. Put ticket + service charge on the guest's bill (an open bill for
-- the same mobile, or a new one). Payment is taken on that bill.
CREATE OR REPLACE FUNCTION public.pos_ticket_bill(p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE t record; v_acc uuid; v_charge uuid; v_label text;
BEGIN
  PERFORM public.pos_require_staff();
  SELECT * INTO t FROM public.ticket_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = 'P0001'; END IF;
  IF t.status <> 'quoted' THEN RAISE EXCEPTION 'Save the price first' USING ERRCODE = 'P0001'; END IF;
  v_acc := public.pos_open_account_for_phone(t.guest_phone);
  IF v_acc IS NULL THEN
    v_acc := public.pos_open_account(t.guest_name, t.guest_phone, t.guest_email, 'Tickets ' || t.request_no);
  END IF;
  v_label := initcap(CASE t.kind WHEN 'air' THEN 'air' WHEN 'jetty' THEN 'jetty pick-up' ELSE t.kind END)
             || ' ticket ' || t.request_no
             || CASE WHEN t.from_place <> '' OR t.to_place <> '' THEN ' · ' || t.from_place || ' → ' || t.to_place ELSE '' END
             || ' · ' || to_char(t.travel_date, 'DD Mon') || ' · ' || t.passengers || ' pax';
  v_charge := public.pos_add_charge(v_acc, 'service', left(v_label, 300), 1,
                                    (t.ticket_price_cents + t.service_cents)::int, 'front_desk');
  UPDATE public.ticket_requests SET status = 'billed', account_id = v_acc, charge_id = v_charge,
         handled_by_name = public.pos_actor_name(), updated_at = now()
   WHERE id = p_id;
  RETURN v_acc;
END $$;

-- Staff: ticket bought and handed over. Optionally save what the transport company was paid
-- as a Transport expense.
CREATE OR REPLACE FUNCTION public.pos_ticket_issue(
  p_id uuid, p_ticket_ref text, p_record_cost boolean, p_method text, p_reference text, p_from_drawer boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE t record; v_exp uuid;
BEGIN
  PERFORM public.pos_require_staff();
  SELECT * INTO t FROM public.ticket_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = 'P0001'; END IF;
  IF t.status <> 'billed' THEN RAISE EXCEPTION 'Put the ticket on the guest''s bill first' USING ERRCODE = 'P0001'; END IF;
  IF char_length(btrim(COALESCE(p_ticket_ref, ''))) < 2 THEN
    RAISE EXCEPTION 'Enter the ticket or PNR number' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(p_record_cost, false) AND t.ticket_price_cents > 0 THEN
    v_exp := public.pos_record_expense(public.resort_today(), 'transport',
               left('Ticket ' || t.request_no || ' · ' || t.kind || ' · ' || t.guest_name, 300),
               t.ticket_price_cents, COALESCE(p_method, 'cash'), COALESCE(p_reference, ''), COALESCE(p_from_drawer, false));
  END IF;
  UPDATE public.ticket_requests SET status = 'issued', ticket_ref = left(btrim(p_ticket_ref), 120), expense_id = v_exp,
         handled_by_name = public.pos_actor_name(), updated_at = now()
   WHERE id = p_id;
END $$;

-- Staff: cancel a request that is not on a bill (for a billed one, remove the charge on the bill first).
CREATE OR REPLACE FUNCTION public.pos_ticket_cancel(p_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE t record;
BEGIN
  PERFORM public.pos_require_staff();
  SELECT * INTO t FROM public.ticket_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = 'P0001'; END IF;
  IF t.status IN ('issued', 'cancelled') THEN RAISE EXCEPTION 'This request is already closed' USING ERRCODE = 'P0001'; END IF;
  IF t.status = 'billed' AND EXISTS (SELECT 1 FROM public.account_charges c WHERE c.id = t.charge_id AND c.voided_at IS NULL) THEN
    RAISE EXCEPTION 'Remove the ticket from the guest''s bill first' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(btrim(COALESCE(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'Write why it is cancelled' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ticket_requests SET status = 'cancelled',
         staff_note = left(btrim(p_reason) || CASE WHEN staff_note <> '' THEN ' · ' || staff_note ELSE '' END, 500),
         handled_by_name = public.pos_actor_name(), updated_at = now()
   WHERE id = p_id;
END $$;

REVOKE ALL ON FUNCTION public.request_tickets(jsonb,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_tickets(jsonb,text,text,text,text) TO anon, authenticated;
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'pos_ticket_quote(uuid,bigint,bigint,text)',
    'pos_ticket_bill(uuid)',
    'pos_ticket_issue(uuid,text,boolean,text,text,boolean)',
    'pos_ticket_cancel(uuid,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
