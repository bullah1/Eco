-- POS: kitchen tickets only carry cooked items. Shop items and the service/activity
-- menu sections never go to the kitchen. Run after pos-shop-sales.sql. (Applied.)
CREATE OR REPLACE FUNCTION public.pos_kitchen_line(p_menu_item uuid, p_stock_item uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_stock_item IS NULL AND COALESCE(
    (SELECT lower(btrim(category)) NOT IN ('service', 'services', 'activity', 'activities')
       FROM public.menu_items WHERE id = p_menu_item), true)
$$;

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
  WHERE ticket_id = p_ticket AND quantity > sent_qty AND public.pos_kitchen_line(menu_item_id, stock_item_id);
  IF v_items IS NULL THEN
    RAISE EXCEPTION 'Nothing new to send to the kitchen' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.kitchen_tickets (ticket_id, items, created_by) VALUES (p_ticket, v_items, auth.uid())
  RETURNING kot_no INTO v_no;
  UPDATE public.restaurant_ticket_items SET sent_qty = quantity
   WHERE ticket_id = p_ticket AND quantity > sent_qty AND public.pos_kitchen_line(menu_item_id, stock_item_id);
  RETURN v_no;
END $$;

REVOKE ALL ON FUNCTION public.pos_kitchen_line(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_send_kot(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_send_kot(uuid) TO authenticated;
