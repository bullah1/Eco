-- More of the website editable from POS -> Website: section headings, dining, activities,
-- indoor games and travel notes, plus a public photo bucket that only an admin can write to.
-- Applied as migration "site_content_more".

CREATE OR REPLACE FUNCTION public.site_setting_keys()
RETURNS text[] LANGUAGE sql IMMUTABLE
AS $$ SELECT ARRAY['contact','hero','welcome','packages','faq','policies','facilities',
                   'sections','dining','activities','games','travel']::text[] $$;

ALTER TABLE public.site_settings DROP CONSTRAINT IF EXISTS site_settings_key_check;
ALTER TABLE public.site_settings
  ADD CONSTRAINT site_settings_key_check CHECK (key = ANY (public.site_setting_keys()));

CREATE OR REPLACE FUNCTION public.pos_site_save(p_key text, p_value jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.pos_require_admin();
  IF NOT (p_key = ANY (public.site_setting_keys())) THEN
    RAISE EXCEPTION 'Unknown section' USING ERRCODE = 'P0001';
  END IF;
  IF p_value IS NULL OR octet_length(p_value::text) > 60000 THEN
    RAISE EXCEPTION 'This is too long to save' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.site_settings (key, value, updated_at, updated_by_name)
  VALUES (p_key, p_value, now(), public.pos_actor_name())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by_name = EXCLUDED.updated_by_name;
END $$;

-- Photos for the website. Anyone can view them; only an admin can add, replace or remove.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('site-images', 'site-images', true, 5242880, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp'];

DROP POLICY IF EXISTS "admins add site images" ON storage.objects;
DROP POLICY IF EXISTS "admins change site images" ON storage.objects;
DROP POLICY IF EXISTS "admins remove site images" ON storage.objects;
CREATE POLICY "admins add site images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'site-images' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admins change site images" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'site-images' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admins remove site images" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'site-images' AND public.has_role(auth.uid(), 'admin'));
