-- POS counter, like the Pet Care POS: discount, split payment, returns and best sellers.
-- Run after pos-shop-sales.sql, pos-purchases.sql and pos-stock-kinds.sql. (Applied as pos_counter.)
--
-- Discount: an amount off the whole order (never more than the order).
--   Paid now: the guest pays the order minus the discount.
--   On a customer's bill: the dishes go on the bill at full price and the discount goes on as an
--   approved bill discount, so the bill shows both.
-- Split payment: one order paid with several methods (part bKash, part cash).
-- Return (admin, within 15 days of a paid order): money goes back as a negative payment row, so
--   the cash drawer, payments page and reports all net it out; shop items go back into stock.

ALTER TABLE public.restaurant_tickets
  ADD COLUMN IF NOT EXISTS discount_cents bigint NOT NULL DEFAULT 0 CHECK (discount_cents >= 0);
ALTER TABLE public.restaurant_ticket_items
  ADD COLUMN IF NOT EXISTS returned_qty integer NOT NULL DEFAULT 0 CHECK (returned_qty >= 0);
ALTER TABLE public.restaurant_ticket_items DROP CONSTRAINT IF EXISTS restaurant_ticket_items_returned_check;
ALTER TABLE public.restaurant_ticket_items ADD CONSTRAINT restaurant_ticket_items_returned_check CHECK (returned_qty <= quantity);

ALTER TABLE public.restaurant_payments DROP CONSTRAINT IF EXISTS restaurant_payments_amount_cents_check;
ALTER TABLE public.restaurant_payments ADD CONSTRAINT restaurant_payments_amount_cents_check CHECK (amount_cents <> 0);
ALTER TABLE public.restaurant_payments
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment', 'refund')),
  ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
ALTER TABLE public.restaurant_payments DROP CONSTRAINT IF EXISTS restaurant_payments_sign_check;
ALTER TABLE public.restaurant_payments ADD CONSTRAINT restaurant_payments_sign_check
  CHECK ((kind = 'payment' AND amount_cents > 0) OR (kind = 'refund' AND amount_cents < 0));

-- What the guest pays: the dishes minus the discount.
CREATE OR REPLACE FUNCTION public.pos_ticket_total(p_ticket uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT GREATEST(
    COALESCE((SELECT SUM(quantity::bigint * unit_price_cents) FROM public.restaurant_ticket_items WHERE ticket_id = p_ticket), 0)
    - COALESCE((SELECT discount_cents FROM public.restaurant_tickets WHERE id = p_ticket), 0), 0)
$$;

CREATE OR REPLACE FUNCTION public.pos_ticket_set_discount(p_ticket uuid, p_discount_cents bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_sub bigint;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  IF p_discount_cents IS NULL OR p_discount_cents < 0 THEN RAISE EXCEPTION 'Check the discount' USING ERRCODE = 'P0001'; END IF;
  SELECT COALESCE(SUM(quantity::bigint * unit_price_cents), 0) INTO v_sub FROM public.restaurant_ticket_items WHERE ticket_id = p_ticket;
  IF p_discount_cents > v_sub THEN RAISE EXCEPTION 'The discount is more than the order' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.restaurant_tickets SET discount_cents = p_discount_cents WHERE id = p_ticket;
END $$;

-- Taking dishes off can leave the discount bigger than the order: keep it no bigger.
CREATE OR REPLACE FUNCTION public.pos_ticket_clamp_discount()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_ticket uuid := COALESCE(NEW.ticket_id, OLD.ticket_id); v_sub bigint;
BEGIN
  SELECT COALESCE(SUM(quantity::bigint * unit_price_cents), 0) INTO v_sub FROM public.restaurant_ticket_items WHERE ticket_id = v_ticket;
  UPDATE public.restaurant_tickets SET discount_cents = v_sub WHERE id = v_ticket AND status = 'open' AND discount_cents > v_sub;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS restaurant_ticket_items_clamp_discount ON public.restaurant_ticket_items;
CREATE TRIGGER restaurant_ticket_items_clamp_discount AFTER UPDATE OF quantity OR DELETE ON public.restaurant_ticket_items
  FOR EACH ROW EXECUTE FUNCTION public.pos_ticket_clamp_discount();

-- Pay with one or more methods: p_parts = [{"method":"bkash","amount_cents":50000,"reference":"8H.."}, ...]
-- The parts must add up to the order total.
CREATE OR REPLACE FUNCTION public.pos_ticket_pay_parts(p_ticket uuid, p_parts jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_total bigint; v_sum bigint := 0; x jsonb; v_m text; v_a bigint; v_r text; v_n int := 0;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  IF jsonb_typeof(p_parts) <> 'array' OR jsonb_array_length(p_parts) = 0 OR jsonb_array_length(p_parts) > 5 THEN
    RAISE EXCEPTION 'Choose how the guest paid' USING ERRCODE = 'P0001';
  END IF;
  v_total := public.pos_ticket_total(p_ticket);
  IF NOT EXISTS (SELECT 1 FROM public.restaurant_ticket_items WHERE ticket_id = p_ticket AND quantity > 0) THEN
    RAISE EXCEPTION 'Add an item before taking payment' USING ERRCODE = 'P0001';
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(p_parts) LOOP
    v_m := x->>'method';
    v_r := btrim(COALESCE(x->>'reference', ''));
    BEGIN v_a := (x->>'amount_cents')::bigint; EXCEPTION WHEN OTHERS THEN v_a := NULL; END;
    IF v_m NOT IN ('cash', 'bkash', 'nagad', 'card', 'bank') THEN RAISE EXCEPTION 'Choose how the guest paid' USING ERRCODE = 'P0001'; END IF;
    IF v_a IS NULL OR v_a <= 0 THEN RAISE EXCEPTION 'Enter each amount' USING ERRCODE = 'P0001'; END IF;
    IF v_m IN ('bkash', 'nagad', 'bank') AND char_length(v_r) < 4 THEN
      RAISE EXCEPTION 'Enter the transaction ID' USING ERRCODE = 'P0001';
    END IF;
    v_sum := v_sum + v_a;
  END LOOP;
  IF v_sum <> v_total THEN
    RAISE EXCEPTION 'The payments add up to % but the bill is %', to_char(v_sum / 100.0, 'FM999,999,990.##'),
      to_char(v_total / 100.0, 'FM999,999,990.##') USING ERRCODE = 'P0001';
  END IF;
  PERFORM public.pos_ticket_take_stock(p_ticket);
  FOR x IN SELECT * FROM jsonb_array_elements(p_parts) LOOP
    INSERT INTO public.restaurant_payments (ticket_id, method, amount_cents, reference, received_by)
    VALUES (p_ticket, x->>'method', (x->>'amount_cents')::bigint, left(btrim(COALESCE(x->>'reference', '')), 80), auth.uid());
    v_n := v_n + 1;
  END LOOP;
  UPDATE public.restaurant_tickets SET status = 'paid', closed_at = now(), closed_by = auth.uid() WHERE id = p_ticket;
  RETURN v_total;
END $$;

-- Single-method payment keeps working, through the same rules (a fully discounted order is free).
CREATE OR REPLACE FUNCTION public.pos_ticket_pay(p_ticket uuid, p_method text, p_reference text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_total bigint;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  v_total := public.pos_ticket_total(p_ticket);
  IF v_total = 0 AND EXISTS (SELECT 1 FROM public.restaurant_ticket_items WHERE ticket_id = p_ticket AND quantity > 0) THEN
    PERFORM public.pos_ticket_take_stock(p_ticket);
    UPDATE public.restaurant_tickets SET status = 'paid', closed_at = now(), closed_by = auth.uid() WHERE id = p_ticket;
    RETURN 0;
  END IF;
  RETURN public.pos_ticket_pay_parts(p_ticket,
    jsonb_build_array(jsonb_build_object('method', p_method, 'amount_cents', v_total, 'reference', COALESCE(p_reference, ''))));
END $$;

-- On a customer's bill: dishes at full price, the discount as an approved bill discount.
CREATE OR REPLACE FUNCTION public.pos_ticket_charge_room(p_ticket uuid, p_account uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_total bigint; v_where text; v_disc bigint; v_no text;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  PERFORM public.pos_lock_open_account(p_account);
  IF NOT EXISTS (SELECT 1 FROM public.restaurant_ticket_items WHERE ticket_id = p_ticket AND quantity > 0) THEN
    RAISE EXCEPTION 'Add an item before charging the bill' USING ERRCODE = 'P0001';
  END IF;
  v_total := public.pos_ticket_total(p_ticket);
  PERFORM public.pos_ticket_take_stock(p_ticket);
  SELECT COALESCE(NULLIF(t.label, ''), rt.name, t.ticket_no), t.discount_cents, t.ticket_no INTO v_where, v_disc, v_no
  FROM public.restaurant_tickets t LEFT JOIN public.restaurant_tables rt ON rt.id = t.table_id WHERE t.id = p_ticket;
  INSERT INTO public.account_charges (account_id, kind, source, description, quantity, unit_price_cents, created_by)
  SELECT p_account, CASE WHEN i.stock_item_id IS NULL THEN 'food' ELSE 'other' END, 'restaurant',
         left(i.name || ' · ' || v_where, 300), i.quantity, i.unit_price_cents, auth.uid()
  FROM public.restaurant_ticket_items i WHERE i.ticket_id = p_ticket AND i.quantity > 0
  ORDER BY i.created_at;
  IF v_disc > 0 THEN
    INSERT INTO public.account_discounts (account_id, amount_cents, reason, status, requested_by, decided_by, decided_at, decision_note)
    VALUES (p_account, v_disc, 'POS discount on ' || v_no, 'approved', auth.uid(), auth.uid(), now(), 'Given at the POS');
  END IF;
  UPDATE public.restaurant_tickets SET status = 'charged', account_id = p_account, closed_at = now(), closed_by = auth.uid()
   WHERE id = p_ticket;
  RETURN v_total;
END $$;

-- Return items from a paid order (admin, within 15 days). p_lines = [{"line": uuid, "qty": 1}, ...]
-- The refund for a line is its share of what was actually paid (discount spread over the order).
CREATE OR REPLACE FUNCTION public.pos_ticket_return(p_ticket uuid, p_lines jsonb, p_method text, p_reason text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t record; l jsonb; i record; s record; v_qty int; v_sub bigint; v_paid bigint; v_refunded bigint;
  v_amount bigint := 0; v_line bigint;
BEGIN
  PERFORM public.pos_require_admin();
  IF char_length(btrim(COALESCE(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'Write why it is returned' USING ERRCODE = 'P0001'; END IF;
  IF p_method NOT IN ('cash', 'bkash', 'nagad', 'card', 'bank') THEN RAISE EXCEPTION 'Choose how the money goes back' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO t FROM public.restaurant_tickets WHERE id = p_ticket FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0001'; END IF;
  IF t.status <> 'paid' THEN
    RAISE EXCEPTION 'Only a paid order can be returned here. For an order on a bill, remove it from the bill' USING ERRCODE = 'P0001';
  END IF;
  IF t.closed_at < now() - interval '15 days' THEN RAISE EXCEPTION 'Returns are allowed within 15 days' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN RAISE EXCEPTION 'Choose what is returned' USING ERRCODE = 'P0001'; END IF;
  SELECT COALESCE(SUM(quantity::bigint * unit_price_cents), 0) INTO v_sub FROM public.restaurant_ticket_items WHERE ticket_id = t.id;
  SELECT COALESCE(SUM(amount_cents) FILTER (WHERE kind = 'payment'), 0), COALESCE(-SUM(amount_cents) FILTER (WHERE kind = 'refund'), 0)
    INTO v_paid, v_refunded FROM public.restaurant_payments WHERE ticket_id = t.id AND voided_at IS NULL;

  FOR l IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    BEGIN v_qty := (l->>'qty')::int; EXCEPTION WHEN OTHERS THEN v_qty := NULL; END;
    IF v_qty IS NULL OR v_qty <= 0 THEN CONTINUE; END IF;
    SELECT * INTO i FROM public.restaurant_ticket_items WHERE id = (l->>'line')::uuid AND ticket_id = t.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item not on this order' USING ERRCODE = 'P0001'; END IF;
    IF i.returned_qty + v_qty > i.quantity THEN
      RAISE EXCEPTION 'Only % × % can still be returned', i.quantity - i.returned_qty, i.name USING ERRCODE = 'P0001';
    END IF;
    v_line := CASE WHEN v_sub = 0 THEN 0
                   ELSE round(v_qty::numeric * i.unit_price_cents * (v_sub - t.discount_cents) / v_sub)::bigint END;
    v_amount := v_amount + v_line;
    UPDATE public.restaurant_ticket_items SET returned_qty = returned_qty + v_qty WHERE id = i.id;
    IF i.stock_item_id IS NOT NULL THEN
      SELECT * INTO s FROM public.stock_items WHERE id = i.stock_item_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.stock_items SET quantity = quantity + v_qty, updated_at = now() WHERE id = s.id;
        INSERT INTO public.stock_moves (item_id, kind, change, quantity_after, note, created_by, cost_cents, sale_cents)
        VALUES (s.id, 'sale', v_qty, s.quantity + v_qty, 'Returned · ' || t.ticket_no, auth.uid(),
                round(v_qty * s.avg_cost_cents)::bigint, -v_line);
      END IF;
    END IF;
  END LOOP;
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Choose what is returned' USING ERRCODE = 'P0001'; END IF;
  IF v_refunded + v_amount > v_paid THEN v_amount := v_paid - v_refunded; END IF;
  IF v_amount > 0 THEN
    INSERT INTO public.restaurant_payments (ticket_id, method, amount_cents, reference, received_by, kind, note)
    VALUES (t.id, p_method, -v_amount, 'Return', auth.uid(), 'refund', left(btrim(p_reason), 300));
  END IF;
  RETURN v_amount;
END $$;

-- Best sellers: what sold most in the last p_days days (paid or put on a bill).
CREATE OR REPLACE FUNCTION public.pos_best_sellers(p_days int DEFAULT 30)
RETURNS TABLE (menu_item_id uuid, stock_item_id uuid, sold bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.pos_require_staff();
  RETURN QUERY
  SELECT i.menu_item_id, i.stock_item_id, SUM(i.quantity - i.returned_qty)::bigint
    FROM public.restaurant_ticket_items i JOIN public.restaurant_tickets t ON t.id = i.ticket_id
   WHERE t.status IN ('paid', 'charged') AND t.closed_at >= now() - make_interval(days => GREATEST(1, LEAST(p_days, 365)))
   GROUP BY 1, 2
  HAVING SUM(i.quantity - i.returned_qty) > 0
   ORDER BY 3 DESC
   LIMIT 40;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'pos_ticket_set_discount(uuid,bigint)',
    'pos_ticket_pay_parts(uuid,jsonb)',
    'pos_ticket_pay(uuid,text,text)',
    'pos_ticket_charge_room(uuid,uuid)',
    'pos_ticket_return(uuid,jsonb,text,text)',
    'pos_best_sellers(integer)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
  REVOKE ALL ON FUNCTION public.pos_ticket_clamp_discount() FROM PUBLIC, anon, authenticated;
END $$;
