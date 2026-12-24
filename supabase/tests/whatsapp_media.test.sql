-- Can the portal store the videos, audio and documents it sends on WhatsApp?

BEGIN;
SELECT plan(5);

SELECT is((SELECT public FROM storage.buckets WHERE id = 'whatsapp_media'), false, 'WhatsApp files stay private');
SELECT is((SELECT file_size_limit FROM storage.buckets WHERE id = 'whatsapp_media'), 16777216::bigint, 'Files up to 16 MB');
SELECT ok(
  (SELECT ARRAY['image/jpeg', 'video/mp4', 'audio/ogg', 'application/pdf'] <@ allowed_mime_types FROM storage.buckets WHERE id = 'whatsapp_media'),
  'Pictures, videos, audio and documents are allowed'
);
SELECT ok(
  NOT (SELECT 'text/html' = ANY(allowed_mime_types) FROM storage.buckets WHERE id = 'whatsapp_media'),
  'Web pages are not'
);
SELECT has_column('public', 'whatsapp_messages', 'media_name', 'A sent document keeps its name');

SELECT * FROM finish();
ROLLBACK;
