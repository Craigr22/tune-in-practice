-- Videos, audio and documents on WhatsApp, as well as pictures.
--
-- The portal can now reply with a picture, video, voice note or other audio,
-- or a document, and send templates whose header is a video or document.
-- Files stay in the private whatsapp_media bucket (20261219150000_whatsapp_pictures.sql);
-- Meta gets a signed link. The bucket takes what Meta takes, up to 16 MB:
-- the list in supabase/functions/_shared/whatsappMedia.ts.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('whatsapp_media', 'whatsapp_media', false, 16777216, ARRAY[
  'image/jpeg', 'image/png',
  'video/mp4', 'video/3gpp',
  'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/amr',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain'
])
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- picture_path now holds whichever file went with a message; its ending says
-- what kind it is. A document also keeps the name the recipient saw.
ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS media_name text;

COMMENT ON COLUMN public.whatsapp_messages.picture_path IS
  'The stored file sent with this message (picture, video, audio or document), in the whatsapp_media bucket.';
COMMENT ON COLUMN public.whatsapp_messages.media_name IS
  'A sent document''s file name, as the recipient saw it.';
