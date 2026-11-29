-- WhatsApp templates sent to a chosen group of people from the portal.
--
-- One row per send, and one per person it went to, with whether Meta took
-- it and why not when it didn't. Written only by the server function that
-- sends; admins read them.

CREATE TABLE IF NOT EXISTS public.whatsapp_broadcasts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  template_name text NOT NULL,
  language      text NOT NULL,
  preview       text,
  total         integer NOT NULL DEFAULT 0,
  sent          integer NOT NULL DEFAULT 0,
  failed        integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.whatsapp_broadcast_recipients (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id uuid NOT NULL REFERENCES public.whatsapp_broadcasts(id) ON DELETE CASCADE,
  name         text,
  phone        text NOT NULL,
  student_id   uuid REFERENCES public.students(id) ON DELETE SET NULL,
  enquiry_id   uuid REFERENCES public.enquiries(id) ON DELETE SET NULL,
  status       text NOT NULL CHECK (status IN ('sent', 'failed')),
  error        text,
  wamid        text,
  sent_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_broadcasts_created_idx ON public.whatsapp_broadcasts (created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_broadcast_recipients_idx ON public.whatsapp_broadcast_recipients (broadcast_id);

ALTER TABLE public.whatsapp_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_broadcast_recipients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin reads whatsapp broadcasts" ON public.whatsapp_broadcasts;
CREATE POLICY "admin reads whatsapp broadcasts" ON public.whatsapp_broadcasts
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin reads whatsapp broadcast recipients" ON public.whatsapp_broadcast_recipients;
CREATE POLICY "admin reads whatsapp broadcast recipients" ON public.whatsapp_broadcast_recipients
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

GRANT SELECT ON public.whatsapp_broadcasts TO authenticated;
GRANT SELECT ON public.whatsapp_broadcast_recipients TO authenticated;
