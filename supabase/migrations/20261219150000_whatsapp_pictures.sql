-- Pictures for WhatsApp templates that have one.
--
-- A template approved with a picture header needs the picture sent with every
-- message, at a link Meta can fetch. The sample picture Meta keeps with the
-- template is for its review only and refuses Meta's own download (error
-- 131053), so the portal keeps the pictures it sends here.
--
-- The bucket is private (the workspace allows no public buckets). Admins add
-- pictures and see them in the portal; to send one, the server function gives
-- Meta a signed link to it that opens without signing in for a week.
-- JPEG or PNG, 5 MB at most: Meta's own limits for a template picture.
--
-- The stored picture's name is noted on the broadcast and on each message, so
-- Messages can show what each person actually got.
--
-- Never applied to the live project in an earlier form: a first version asked
-- for a public bucket and links, and was stopped before anything ran.

ALTER TABLE public.whatsapp_broadcasts ADD COLUMN IF NOT EXISTS picture_path text;
ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS picture_path text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('whatsapp_media', 'whatsapp_media', false, 5242880, ARRAY['image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE
  SET public = false,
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
