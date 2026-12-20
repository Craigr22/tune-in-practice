ALTER TABLE public.whatsapp_broadcasts ADD COLUMN IF NOT EXISTS picture_path text;
ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS picture_path text;

DROP POLICY IF EXISTS "whatsapp media read" ON storage.objects;
CREATE POLICY "whatsapp media read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'whatsapp_media' AND public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "whatsapp media add" ON storage.objects;
CREATE POLICY "whatsapp media add" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'whatsapp_media' AND public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "whatsapp media remove" ON storage.objects;
CREATE POLICY "whatsapp media remove" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'whatsapp_media' AND public.has_role(auth.uid(), 'admin'::public.app_role));