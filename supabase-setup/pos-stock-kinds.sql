-- POS: shop products vs kitchen items. Applied as pos_stock_kinds. Run after pos-purchases.sql.
-- Shop products have a purchase price and a sale price and are sold from the POS.
-- Kitchen items are raw material for the kitchen and only have a purchase price.
ALTER TABLE public.stock_items
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'kitchen' CHECK (kind IN ('kitchen', 'shop')),
  ADD COLUMN IF NOT EXISTS buy_price_cents integer NOT NULL DEFAULT 0 CHECK (buy_price_cents BETWEEN 0 AND 100000000);
UPDATE public.stock_items SET kind = 'shop' WHERE for_sale AND kind <> 'shop';

CREATE OR REPLACE FUNCTION public.pos_save_product(
  p_id uuid, p_kind text, p_name text, p_unit text, p_min_quantity numeric, p_active boolean,
  p_buy_cents integer, p_sell_cents integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id uuid; v_shop boolean := p_kind = 'shop';
BEGIN
  PERFORM public.pos_require_staff();
  IF p_kind NOT IN ('kitchen', 'shop') THEN RAISE EXCEPTION 'Choose shop product or kitchen item' USING ERRCODE = 'P0001'; END IF;
  IF COALESCE(p_buy_cents, 0) < 0 OR COALESCE(p_buy_cents, 0) > 100000000 THEN
    RAISE EXCEPTION 'Check the purchase price' USING ERRCODE = 'P0001';
  END IF;
  IF v_shop AND COALESCE(p_sell_cents, 0) <= 0 THEN RAISE EXCEPTION 'Enter the sale price' USING ERRCODE = 'P0001'; END IF;
  IF COALESCE(p_sell_cents, 0) < 0 OR COALESCE(p_sell_cents, 0) > 100000000 THEN
    RAISE EXCEPTION 'Check the sale price' USING ERRCODE = 'P0001';
  END IF;
  v_id := public.pos_save_stock_item(p_id, p_name, p_unit, p_min_quantity, p_active);
  UPDATE public.stock_items
     SET kind = p_kind,
         for_sale = v_shop,
         sell_price_cents = CASE WHEN v_shop THEN p_sell_cents ELSE 0 END,
         buy_price_cents = COALESCE(p_buy_cents, 0),
         -- No purchases yet: the purchase price is the cost of what is in stock.
         avg_cost_cents = CASE WHEN avg_cost_cents = 0 THEN COALESCE(p_buy_cents, 0) ELSE avg_cost_cents END,
         updated_at = now()
   WHERE id = v_id;
  RETURN v_id;
END $$;

-- A purchase remembers the latest purchase price of each item.
CREATE OR REPLACE FUNCTION public.pos_purchase_line_price()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.stock_items
     SET buy_price_cents = LEAST(round(NEW.cost_cents / NEW.quantity), 100000000)::int
   WHERE id = NEW.item_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS stock_purchase_items_price ON public.stock_purchase_items;
CREATE TRIGGER stock_purchase_items_price AFTER INSERT ON public.stock_purchase_items
  FOR EACH ROW EXECUTE FUNCTION public.pos_purchase_line_price();

-- Only shop products can be sold from the POS (pos_ticket_set_stock_item also checks kind = 'shop').
-- See the applied migration for the full function; it matches pos-shop-sales.sql plus that check.

REVOKE ALL ON FUNCTION public.pos_save_product(uuid,text,text,text,numeric,boolean,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_save_product(uuid,text,text,text,numeric,boolean,integer,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.pos_purchase_line_price() FROM PUBLIC, anon, authenticated;
