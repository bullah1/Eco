-- POS: sell stock items (water, soft drinks, chips, sunscreen…) from the restaurant screen.
-- Run after pos-extras.sql, pos-restaurant.sql and pos-customer-accounts.sql.
--
-- A stock item marked "for sale" gets a selling price and shows in the restaurant under "Shop".
-- Shop lines never go to the kitchen. Stock goes down when the order is paid or put on a bill;
-- a cancelled order takes nothing out of stock.

ALTER TABLE public.stock_items
  ADD COLUMN IF NOT EXISTS for_sale boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sell_price_cents integer NOT NULL DEFAULT 0 CHECK (sell_price_cents BETWEEN 0 AND 100000000);

ALTER TABLE public.restaurant_ticket_items
  ADD COLUMN IF NOT EXISTS stock_item_id uuid REFERENCES public.stock_items(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS restaurant_ticket_items_stock_idx
  ON public.restaurant_ticket_items (ticket_id, stock_item_id) WHERE stock_item_id IS NOT NULL;

ALTER TABLE public.stock_moves DROP CONSTRAINT IF EXISTS stock_moves_kind_check;
ALTER TABLE public.stock_moves ADD CONSTRAINT stock_moves_kind_check CHECK (kind IN ('in', 'out', 'count', 'sale'));

-- Turn selling on or off for an item and set its price.
CREATE OR REPLACE FUNCTION public.pos_set_stock_sale(p_item uuid, p_for_sale boolean, p_price_cents integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.pos_require_staff();
  IF COALESCE(p_for_sale, false) AND COALESCE(p_price_cents, 0) <= 0 THEN
    RAISE EXCEPTION 'Enter the selling price' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(p_price_cents, 0) < 0 OR COALESCE(p_price_cents, 0) > 100000000 THEN
    RAISE EXCEPTION 'Check the selling price' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.stock_items
     SET for_sale = COALESCE(p_for_sale, false), sell_price_cents = COALESCE(p_price_cents, 0), updated_at = now()
   WHERE id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found' USING ERRCODE = 'P0001'; END IF;
END $$;

-- Add, change or remove a shop item on an open order. Shop lines never go to the kitchen.
CREATE OR REPLACE FUNCTION public.pos_ticket_set_stock_item(p_ticket uuid, p_item uuid, p_quantity int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE line record; s record;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 999 THEN
    RAISE EXCEPTION 'Quantity must be between 0 and 999' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO line FROM public.restaurant_ticket_items
   WHERE ticket_id = p_ticket AND stock_item_id = p_item FOR UPDATE;
  IF FOUND AND p_quantity = 0 THEN
    DELETE FROM public.restaurant_ticket_items WHERE id = line.id;
    RETURN;
  END IF;
  IF p_quantity = 0 THEN RETURN; END IF;
  SELECT * INTO s FROM public.stock_items WHERE id = p_item;
  IF NOT FOUND OR NOT s.for_sale OR NOT s.is_active OR s.sell_price_cents <= 0
     OR COALESCE(to_jsonb(s)->>'kind', 'shop') <> 'shop' THEN
    RAISE EXCEPTION 'This item is not for sale' USING ERRCODE = 'P0001';
  END IF;
  IF p_quantity > s.quantity THEN
    RAISE EXCEPTION 'Only % % of % is in stock', trim_scale(s.quantity), s.unit, s.name USING ERRCODE = 'P0001';
  END IF;
  IF line.id IS NOT NULL THEN
    UPDATE public.restaurant_ticket_items SET quantity = p_quantity WHERE id = line.id;
  ELSE
    INSERT INTO public.restaurant_ticket_items (ticket_id, stock_item_id, name, unit_price_cents, quantity, sent_qty)
    VALUES (p_ticket, s.id, s.name, s.sell_price_cents, p_quantity, 0);
  END IF;
END $$;

-- Internal: take the sold shop items out of stock when an order closes.
CREATE OR REPLACE FUNCTION public.pos_ticket_take_stock(p_ticket uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE l record; s record; v_no text;
BEGIN
  SELECT ticket_no INTO v_no FROM public.restaurant_tickets WHERE id = p_ticket;
  FOR l IN SELECT stock_item_id, sum(quantity) AS q FROM public.restaurant_ticket_items
            WHERE ticket_id = p_ticket AND stock_item_id IS NOT NULL AND quantity > 0
            GROUP BY stock_item_id ORDER BY stock_item_id LOOP
    SELECT * INTO s FROM public.stock_items WHERE id = l.stock_item_id FOR UPDATE;
    IF s.quantity < l.q THEN
      RAISE EXCEPTION 'Only % % of % is left in stock. Change the order', trim_scale(s.quantity), s.unit, s.name USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.stock_items SET quantity = quantity - l.q, updated_at = now() WHERE id = s.id;
    INSERT INTO public.stock_moves (item_id, kind, change, quantity_after, note, created_by)
    VALUES (s.id, 'sale', -l.q, s.quantity - l.q, 'Sold · ' || COALESCE(v_no, ''), auth.uid());
  END LOOP;
END $$;

-- Kitchen tickets skip shop items.
CREATE OR REPLACE FUNCTION public.pos_send_kot(p_ticket uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_items jsonb; v_no text;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  SELECT jsonb_agg(jsonb_build_object('name', name, 'qty', quantity - sent_qty) ORDER BY created_at)
    INTO v_items
  FROM public.restaurant_ticket_items
  WHERE ticket_id = p_ticket AND quantity > sent_qty AND stock_item_id IS NULL;
  IF v_items IS NULL THEN
    RAISE EXCEPTION 'Nothing new to send to the kitchen' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.kitchen_tickets (ticket_id, items, created_by) VALUES (p_ticket, v_items, auth.uid())
  RETURNING kot_no INTO v_no;
  UPDATE public.restaurant_ticket_items SET sent_qty = quantity
   WHERE ticket_id = p_ticket AND quantity > sent_qty AND stock_item_id IS NULL;
  RETURN v_no;
END $$;

CREATE OR REPLACE FUNCTION public.pos_ticket_pay(p_ticket uuid, p_method text, p_reference text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_total bigint; v_ref text := btrim(COALESCE(p_reference, ''));
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  IF p_method NOT IN ('cash', 'bkash', 'nagad', 'card', 'bank') THEN
    RAISE EXCEPTION 'Choose how the guest paid' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IN ('bkash', 'nagad', 'bank') AND char_length(v_ref) < 4 THEN
    RAISE EXCEPTION 'Enter the transaction ID' USING ERRCODE = 'P0001';
  END IF;
  v_total := public.pos_ticket_total(p_ticket);
  IF v_total <= 0 THEN RAISE EXCEPTION 'Add a dish before taking payment' USING ERRCODE = 'P0001'; END IF;
  PERFORM public.pos_ticket_take_stock(p_ticket);
  INSERT INTO public.restaurant_payments (ticket_id, method, amount_cents, reference, received_by)
  VALUES (p_ticket, p_method, v_total, left(v_ref, 80), auth.uid());
  UPDATE public.restaurant_tickets SET status = 'paid', closed_at = now(), closed_by = auth.uid() WHERE id = p_ticket;
  RETURN v_total;
END $$;

CREATE OR REPLACE FUNCTION public.pos_ticket_charge_room(p_ticket uuid, p_account uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_total bigint; v_where text;
BEGIN
  PERFORM public.pos_require_staff();
  PERFORM public.pos_lock_open_ticket(p_ticket);
  PERFORM public.pos_lock_open_account(p_account);
  v_total := public.pos_ticket_total(p_ticket);
  IF v_total <= 0 THEN RAISE EXCEPTION 'Add a dish before charging the room' USING ERRCODE = 'P0001'; END IF;
  PERFORM public.pos_ticket_take_stock(p_ticket);
  SELECT COALESCE(NULLIF(t.label, ''), rt.name, t.ticket_no) INTO v_where
  FROM public.restaurant_tickets t LEFT JOIN public.restaurant_tables rt ON rt.id = t.table_id WHERE t.id = p_ticket;
  INSERT INTO public.account_charges (account_id, kind, source, description, quantity, unit_price_cents, created_by)
  SELECT p_account, CASE WHEN i.stock_item_id IS NULL THEN 'food' ELSE 'other' END, 'restaurant',
         left(i.name || ' · ' || v_where, 300), i.quantity, i.unit_price_cents, auth.uid()
  FROM public.restaurant_ticket_items i WHERE i.ticket_id = p_ticket AND i.quantity > 0
  ORDER BY i.created_at;
  UPDATE public.restaurant_tickets SET status = 'charged', account_id = p_account, closed_at = now(), closed_by = auth.uid()
   WHERE id = p_ticket;
  RETURN v_total;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'pos_set_stock_sale(uuid,boolean,integer)',
    'pos_ticket_set_stock_item(uuid,uuid,integer)',
    'pos_ticket_take_stock(uuid)',
    'pos_send_kot(uuid)',
    'pos_ticket_pay(uuid,text,text)',
    'pos_ticket_charge_room(uuid,uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
  REVOKE EXECUTE ON FUNCTION public.pos_ticket_take_stock(uuid) FROM authenticated;
END $$;
