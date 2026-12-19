-- Pictures for WhatsApp templates that have one.
--
-- A template approved with a picture header needs the picture sent with every
-- message, at a link Meta can fetch. The sample picture Meta keeps with the
-- template is for its review only and refuses Meta's own download (error
-- 131053), so the portal keeps the pictures it sends here.
--
-- The bucket is public on purpose: Meta fetches the picture without signing
-- in, and it is the same picture every recipient gets. Anyone with a picture's
-- link can open it; only admins can add, list or remove them.
-- JPEG or PNG, 5 MB at most: Meta's own limits for a template picture.
--
-- The picture sent is noted on the broadcast and on each message, so Messages
-- shows what each person actually got.

ALTER TABLE public.whatsapp_broadcasts ADD COLUMN IF NOT EXISTS picture_url text;
ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS picture_url text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('whatsapp_media', 'whatsapp_media', true, 5242880, ARRAY['image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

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
