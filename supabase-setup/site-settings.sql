-- Website text the resort edits from the POS (contact, home, packages, FAQ, policies, facilities).
-- Anyone can read it (the public site shows it); only an admin can change it.
-- Applied as migration "site_settings".
CREATE TABLE IF NOT EXISTS public.site_settings (
  key text PRIMARY KEY CHECK (key IN ('contact', 'hero', 'welcome', 'packages', 'faq', 'policies', 'facilities')),
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by_name text NOT NULL DEFAULT ''
);
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anyone reads site settings" ON public.site_settings;
CREATE POLICY "anyone reads site settings" ON public.site_settings FOR SELECT TO anon, authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.site_settings FROM anon, authenticated;
GRANT SELECT ON public.site_settings TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.pos_site_save(p_key text, p_value jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.pos_require_admin();
  IF p_key NOT IN ('contact', 'hero', 'welcome', 'packages', 'faq', 'policies', 'facilities') THEN
    RAISE EXCEPTION 'Unknown section' USING ERRCODE = 'P0001';
  END IF;
  IF p_value IS NULL OR octet_length(p_value::text) > 60000 THEN
    RAISE EXCEPTION 'This is too long to save' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.site_settings (key, value, updated_at, updated_by_name)
  VALUES (p_key, p_value, now(), public.pos_actor_name())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by_name = EXCLUDED.updated_by_name;
END $$;

CREATE OR REPLACE FUNCTION public.pos_site_reset(p_key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.pos_require_admin();
  DELETE FROM public.site_settings WHERE key = p_key;
END $$;

REVOKE ALL ON FUNCTION public.pos_site_save(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pos_site_reset(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_site_save(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pos_site_reset(text) TO authenticated;
