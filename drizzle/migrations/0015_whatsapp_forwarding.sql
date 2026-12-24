-- Passing customers' WhatsApp messages on to one staff phone.
--
-- A staff phone is linked by sending a short code to BAM's number. From then
-- on each message a customer sends is queued here and sent to that phone as
-- a new message from BAM's number; when the staff member swipes to reply to
-- one, the reply goes back to that customer. Written only by the webhook
-- function; admins read them and manage the link through the functions below.

-- One row: which phone messages go to, and the code that links a new one.
CREATE TABLE IF NOT EXISTS public.whatsapp_forward_settings (
  id                   boolean PRIMARY KEY DEFAULT true CHECK (id),
  destination_phone    text,
  destination_name     text,
  linked_at            timestamptz,
  link_code            text,
  link_code_expires_at timestamptz,
  -- When the "say hi, messages are waiting" alert last went out.
  alert_sent_at        timestamptz,
  updated_at           timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.whatsapp_forward_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- One row per customer message to pass on. source_wamid is unique, so the
-- same notification arriving twice makes one task.
--   waiting  not sent yet · sending  being sent, or interrupted and unsure
--   sent · failed · expired (waited more than 24 hours)
CREATE TABLE IF NOT EXISTS public.whatsapp_forwards (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_wamid      text NOT NULL UNIQUE,
  customer_phone    text NOT NULL,
  customer_name     text,
  kind              text NOT NULL DEFAULT 'text',
  body              text,
  received_at       timestamptz NOT NULL,
  status            text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'sending', 'sent', 'failed', 'expired')),
  destination_phone text,
  forward_wamid     text UNIQUE,
  attempted_at      timestamptz,
  error             text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_forwards_status_idx ON public.whatsapp_forwards (status, received_at);
CREATE INDEX IF NOT EXISTS whatsapp_forwards_received_idx ON public.whatsapp_forwards (received_at DESC);

-- One row per reply the staff phone sent back. reply_wamid is the key, so a
-- repeated notification never sends the customer the same reply twice.
CREATE TABLE IF NOT EXISTS public.whatsapp_forward_replies (
  reply_wamid    text PRIMARY KEY,
  forward_id     uuid NOT NULL REFERENCES public.whatsapp_forwards(id) ON DELETE CASCADE,
  customer_phone text NOT NULL,
  kind           text NOT NULL DEFAULT 'text',
  body           text,
  status         text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  sent_wamid     text,
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_forward_replies_forward_idx ON public.whatsapp_forward_replies (forward_id);

REVOKE ALL ON public.whatsapp_forward_settings, public.whatsapp_forwards, public.whatsapp_forward_replies FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_forward_settings, public.whatsapp_forwards, public.whatsapp_forward_replies TO authenticated;
GRANT ALL ON public.whatsapp_forward_settings, public.whatsapp_forwards, public.whatsapp_forward_replies TO service_role;

ALTER TABLE public.whatsapp_forward_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_forwards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_forward_replies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin reads whatsapp forward settings" ON public.whatsapp_forward_settings;
CREATE POLICY "admin reads whatsapp forward settings" ON public.whatsapp_forward_settings
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin reads whatsapp forwards" ON public.whatsapp_forwards;
CREATE POLICY "admin reads whatsapp forwards" ON public.whatsapp_forwards
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin reads whatsapp forward replies" ON public.whatsapp_forward_replies;
CREATE POLICY "admin reads whatsapp forward replies" ON public.whatsapp_forward_replies
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- A fresh six-digit code, good for 15 minutes. Whoever sends it to BAM's
-- number becomes the phone that messages are passed on to.
CREATE OR REPLACE FUNCTION public.whatsapp_forward_new_code()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_code text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  v_code := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
  UPDATE public.whatsapp_forward_settings
     SET link_code = v_code, link_code_expires_at = now() + interval '15 minutes', updated_at = now()
   WHERE id;
  RETURN v_code;
END $$;

-- Stop passing messages on. Anything still waiting is closed, so a phone
-- linked later doesn't receive what was meant for this one.
CREATE OR REPLACE FUNCTION public.whatsapp_forward_unlink()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  UPDATE public.whatsapp_forward_settings
     SET destination_phone = NULL, destination_name = NULL, linked_at = NULL,
         link_code = NULL, link_code_expires_at = NULL, alert_sent_at = NULL, updated_at = now()
   WHERE id;
  UPDATE public.whatsapp_forwards SET status = 'expired', error = 'Forwarding was switched off' WHERE status = 'waiting';
END $$;

REVOKE ALL ON FUNCTION public.whatsapp_forward_new_code() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.whatsapp_forward_unlink() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_forward_new_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_forward_unlink() TO authenticated;

-- Close what has waited over a day, then hand the oldest few waiting tasks
-- to exactly one caller, already marked as being sent.
CREATE OR REPLACE FUNCTION public.claim_whatsapp_forwards(p_limit integer)
RETURNS SETOF public.whatsapp_forwards LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.whatsapp_forwards SET status = 'expired'
   WHERE status = 'waiting' AND received_at < now() - interval '24 hours';
  RETURN QUERY
  UPDATE public.whatsapp_forwards f SET status = 'sending', attempted_at = now()
   WHERE f.id IN (
     SELECT w.id FROM public.whatsapp_forwards w
      WHERE w.status = 'waiting'
      ORDER BY w.received_at
      LIMIT greatest(p_limit, 0)
      FOR UPDATE SKIP LOCKED)
  RETURNING f.*;
END $$;

REVOKE ALL ON FUNCTION public.claim_whatsapp_forwards(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_forwards(integer) TO service_role;
