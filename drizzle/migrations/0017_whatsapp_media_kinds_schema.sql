ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS media_name text;

COMMENT ON COLUMN public.whatsapp_messages.picture_path IS
  'The stored file sent with this message (picture, video, audio or document), in the whatsapp_media bucket.';
COMMENT ON COLUMN public.whatsapp_messages.media_name IS
  'A sent document''s file name, as the recipient saw it.';