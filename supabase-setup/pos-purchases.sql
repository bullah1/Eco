-- POS: stock purchases, average cost and profit on shop sales.
-- Run after pos-extras.sql, pos-shop-sales.sql and pos-kitchen-lines.sql.
--
-- A purchase is one supplier invoice with many lines. Each line adds stock and moves the
-- item's average cost (weighted). It can be recorded as an expense (paid now, from the cash
-- drawer or another way) or left unpaid. Every stock move now carries its value at cost,
-- and shop sales also carry what they sold for, so profit is sale - cost.

ALTER TABLE public.stock_items
  ADD COLUMN IF NOT EXISTS avg_cost_cents numeric(16, 4) NOT NULL DEFAULT 0 CHECK (avg_cost_cents >= 0);

CREATE SEQUENCE IF NOT EXISTS public.stock_purchase_seq START 1;
CREATE TABLE IF NOT EXISTS public.stock_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_no text NOT NULL UNIQUE DEFAULT ('P' || lpad(nextval('public.stock_purchase_seq')::text, 4, '0')),
  supplier text NOT NULL DEFAULT '' CHECK (char_length(supplier) <= 80),
  invoice_ref text NOT NULL DEFAULT '' CHECK (char_length(invoice_ref) <= 60),
  purchase_date date NOT NULL,
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  paid text NOT NULL DEFAULT 'not_paid' CHECK (paid IN ('not_paid', 'paid')),
  expense_id uuid REFERENCES public.expenses(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  void_reason text
);
CREATE INDEX IF NOT EXISTS stock_purchases_date_idx ON public.stock_purchases (purchase_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.stock_purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid NOT NULL REFERENCES public.stock_purchases(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.stock_items(id) ON DELETE RESTRICT,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  cost_cents bigint NOT NULL CHECK (cost_cents >= 0)
);
CREATE INDEX IF NOT EXISTS stock_purchase_items_purchase_idx ON public.stock_purchase_items (purchase_id);

ALTER TABLE public.stock_moves
  ADD COLUMN IF NOT EXISTS cost_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sale_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS purchase_id uuid REFERENCES public.stock_purchases(id) ON DELETE SET NULL;

ALTER TABLE public.stock_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_purchase_items ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stock_purchases', 'stock_purchase_items'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "staff read %1$s" ON public.%1$s', t);
    EXECUTE format('CREATE POLICY "staff read %1$s" ON public.%1$s FOR SELECT TO authenticated USING (public.is_staff(auth.uid()))', t);
    EXECUTE format('REVOKE ALL ON public.%s FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%s FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%s TO authenticated', t);
  END LOOP;
END $$;

-- Record a purchase. p_lines: [{"item": uuid, "qty": number, "cost_cents": line total}].
-- p_pay: 'not_paid', or 'paid' with p_method (and p_from_drawer for cash out of the drawer).
CREATE OR REPLACE FUNCTION public.pos_stock_purchase(
  p_supplier text, p_invoice_ref text, p_date date, p_note text, p_lines jsonb,
  p_pay text, p_method text DEFAULT 'cash', p_reference text DEFAULT '', p_from_drawer boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  l jsonb; i record; v_qty numeric; v_cost bigint; v_total bigint := 0; v_id uuid; v_no text;
  v_expense uuid; v_after numeric; v_avg numeric; v_n int := 0; v_supplier text := left(btrim(COALESCE(p_supplier, '')), 80);
BEGIN
  PERFORM public.pos_require_staff();
  IF p_date IS NULL OR p_date > public.resort_today() OR p_date < public.resort_today() - 120 THEN
    RAISE EXCEPTION 'The date must be within the last 120 days' USING ERRCODE = 'P0001';
  END IF;
  IF p_pay NOT IN ('not_paid', 'paid') THEN RAISE EXCEPTION 'Choose if it is paid' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one item' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_array_length(p_lines) > 100 THEN RAISE EXCEPTION 'Too many lines' USING ERRCODE = 'P0001'; END IF;
  -- The same item twice would make the cost wrong.
  IF (SELECT count(DISTINCT x->>'item') FROM jsonb_array_elements(p_lines) x) <> jsonb_array_length(p_lines) THEN
    RAISE EXCEPTION 'An item is on the list twice. Put it on one line' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.stock_purchases (supplier, invoice_ref, purchase_date, total_cents, paid, note, created_by, created_by_name)
  VALUES (v_supplier, left(btrim(COALESCE(p_invoice_ref, '')), 60), p_date, 0, p_pay,
          left(btrim(COALESCE(p_note, '')), 300), auth.uid(), public.pos_actor_name())
  RETURNING id, purchase_no INTO v_id, v_no;

  FOR l IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    BEGIN
      v_qty := (l->>'qty')::numeric;
      v_cost := (l->>'cost_cents')::bigint;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Check the quantity and price on every line' USING ERRCODE = 'P0001';
    END;
    IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 1000000 THEN RAISE EXCEPTION 'Enter the quantity on every line' USING ERRCODE = 'P0001'; END IF;
    IF v_cost IS NULL OR v_cost < 0 OR v_cost > 10000000000 THEN RAISE EXCEPTION 'Check the price on every line' USING ERRCODE = 'P0001'; END IF;
    SELECT * INTO i FROM public.stock_items WHERE id = (l->>'item')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item not found' USING ERRCODE = 'P0001'; END IF;
    v_after := i.quantity + v_qty;
    v_avg := CASE WHEN i.quantity <= 0 THEN v_cost / v_qty
                  ELSE (i.quantity * i.avg_cost_cents + v_cost) / v_after END;
    UPDATE public.stock_items SET quantity = v_after, avg_cost_cents = round(v_avg, 4), updated_at = now() WHERE id = i.id;
    INSERT INTO public.stock_purchase_items (purchase_id, item_id, quantity, cost_cents) VALUES (v_id, i.id, v_qty, v_cost);
    INSERT INTO public.stock_moves (item_id, kind, change, quantity_after, note, created_by, cost_cents, purchase_id)
    VALUES (i.id, 'in', v_qty, v_after,
            left('Purchase ' || v_no || CASE WHEN v_supplier <> '' THEN ' · ' || v_supplier ELSE '' END, 200),
            auth.uid(), v_cost, v_id);
    v_total := v_total + v_cost;
    v_n := v_n + 1;
  END LOOP;

  IF p_pay = 'paid' AND v_total > 0 THEN
    v_expense := public.pos_record_expense(p_date, 'market',
      left('Purchase ' || v_no || CASE WHEN v_supplier <> '' THEN ' · ' || v_supplier ELSE '' END
           || ' (' || v_n || CASE WHEN v_n = 1 THEN ' item)' ELSE ' items)' END, 300),
      v_total, COALESCE(p_method, 'cash'), COALESCE(p_reference, ''), COALESCE(p_from_drawer, false));
  END IF;
  UPDATE public.stock_purchases SET total_cents = v_total, expense_id = v_expense WHERE id = v_id;
  RETURN v_no;
END $$;

-- Undo a purchase entered by mistake (admin). Takes the stock back out and voids its expense.
CREATE OR REPLACE FUNCTION public.pos_void_purchase(p_purchase uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p record; l record; i record; v_after numeric; v_avg numeric;
BEGIN
  PERFORM public.pos_require_staff();
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only an admin can undo a purchase' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(btrim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Write why this purchase is undone' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO p FROM public.stock_purchases WHERE id = p_purchase FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found' USING ERRCODE = 'P0001'; END IF;
  IF p.voided_at IS NOT NULL THEN RAISE EXCEPTION 'This purchase is already undone' USING ERRCODE = 'P0001'; END IF;
  FOR l IN SELECT * FROM public.stock_purchase_items WHERE purchase_id = p.id ORDER BY item_id LOOP
    SELECT * INTO i FROM public.stock_items WHERE id = l.item_id FOR UPDATE;
    IF i.quantity < l.quantity THEN
      RAISE EXCEPTION 'Only % % of % is left, so this purchase cannot be undone. Use Count instead',
        trim_scale(i.quantity), i.unit, i.name USING ERRCODE = 'P0001';
    END IF;
    v_after := i.quantity - l.quantity;
    v_avg := CASE WHEN v_after <= 0 THEN i.avg_cost_cents
                  ELSE GREATEST((i.quantity * i.avg_cost_cents - l.cost_cents) / v_after, 0) END;
    UPDATE public.stock_items SET quantity = v_after, avg_cost_cents = round(v_avg, 4), updated_at = now() WHERE id = i.id;
    INSERT INTO public.stock_moves (item_id, kind, change, quantity_after, note, created_by, cost_cents, purchase_id)
    VALUES (i.id, 'out', -l.quantity, v_after, left('Undo purchase ' || p.purchase_no, 200), auth.uid(), -l.cost_cents, p.id);
  END LOOP;
  IF p.expense_id IS NOT NULL THEN
    PERFORM public.pos_void_expense(p.expense_id, 'Purchase ' || p.purchase_no || ' undone: ' || btrim(p_reason));
  END IF;
  UPDATE public.stock_purchases SET voided_at = now(), void_reason = btrim(p_reason) WHERE id = p.id;
END $$;

-- Single-item moves now keep the average cost and the value of what was used.
CREATE OR REPLACE FUNCTION public.pos_stock_move(
  p_item uuid, p_kind text, p_quantity numeric, p_note text,
  p_cost_cents bigint DEFAULT NULL, p_method text DEFAULT 'cash', p_from_drawer boolean DEFAULT false)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE i record; v_after numeric; v_change numeric; v_expense uuid; v_avg numeric; v_value bigint;
BEGIN
  PERFORM public.pos_require_staff();
  SELECT * INTO i FROM public.stock_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found' USING ERRCODE = 'P0001'; END IF;
  IF p_kind NOT IN ('in', 'out', 'count') THEN RAISE EXCEPTION 'Choose received, used or counted' USING ERRCODE = 'P0001'; END IF;
  IF p_quantity IS NULL OR p_quantity < 0 OR (p_kind <> 'count' AND p_quantity = 0) THEN
    RAISE EXCEPTION 'Enter the quantity' USING ERRCODE = 'P0001';
  END IF;
  v_after := CASE p_kind WHEN 'in' THEN i.quantity + p_quantity
                         WHEN 'out' THEN i.quantity - p_quantity
                         ELSE p_quantity END;
  IF v_after < 0 THEN
    RAISE EXCEPTION 'Only % % of % is in stock', trim_scale(i.quantity), i.unit, i.name USING ERRCODE = 'P0001';
  END IF;
  v_change := v_after - i.quantity;
  v_avg := i.avg_cost_cents;
  IF p_kind = 'in' AND COALESCE(p_cost_cents, 0) > 0 THEN
    v_expense := public.pos_record_expense(public.resort_today(), 'market',
      format('%s %s %s', i.name, trim_scale(p_quantity), i.unit), p_cost_cents, COALESCE(p_method, 'cash'), '', p_from_drawer);
    v_avg := CASE WHEN i.quantity <= 0 THEN p_cost_cents / p_quantity
                  ELSE (i.quantity * i.avg_cost_cents + p_cost_cents) / v_after END;
    v_value := p_cost_cents;
  ELSE
    v_value := round(v_change * i.avg_cost_cents)::bigint;
  END IF;
  UPDATE public.stock_items SET quantity = v_after, avg_cost_cents = round(v_avg, 4), updated_at = now() WHERE id = p_item;
  INSERT INTO public.stock_moves (item_id, kind, change, quantity_after, note, expense_id, created_by, cost_cents)
  VALUES (p_item, p_kind, v_change, v_after, left(btrim(COALESCE(p_note, '')), 200), v_expense, auth.uid(), v_value);
  RETURN v_after;
END $$;

-- Shop sales record their cost (at average cost) and what they sold for.
CREATE OR REPLACE FUNCTION public.pos_ticket_take_stock(p_ticket uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE l record; s record; v_no text;
BEGIN
  SELECT ticket_no INTO v_no FROM public.restaurant_tickets WHERE id = p_ticket;
  FOR l IN SELECT stock_item_id, sum(quantity) AS q, sum(quantity::bigint * unit_price_cents) AS sale
             FROM public.restaurant_ticket_items
            WHERE ticket_id = p_ticket AND stock_item_id IS NOT NULL AND quantity > 0
            GROUP BY stock_item_id ORDER BY stock_item_id LOOP
    SELECT * INTO s FROM public.stock_items WHERE id = l.stock_item_id FOR UPDATE;
    IF s.quantity < l.q THEN
      RAISE EXCEPTION 'Only % % of % is left in stock. Change the order', trim_scale(s.quantity), s.unit, s.name USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.stock_items SET quantity = quantity - l.q, updated_at = now() WHERE id = s.id;
    INSERT INTO public.stock_moves (item_id, kind, change, quantity_after, note, created_by, cost_cents, sale_cents)
    VALUES (s.id, 'sale', -l.q, s.quantity - l.q, 'Sold · ' || COALESCE(v_no, ''), auth.uid(),
            -round(l.q * s.avg_cost_cents)::bigint, l.sale);
  END LOOP;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'pos_stock_purchase(text,text,date,text,jsonb,text,text,text,boolean)',
    'pos_void_purchase(uuid,text)',
    'pos_stock_move(uuid,text,numeric,text,bigint,text,boolean)',
    'pos_ticket_take_stock(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
  REVOKE EXECUTE ON FUNCTION public.pos_ticket_take_stock(uuid) FROM authenticated;
END $$;
