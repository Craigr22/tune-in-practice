-- BAM's WhatsApp Business number, connected to the portal.
--
-- The number stays on the WhatsApp Business app on the phone ("coexistence"):
-- people keep chatting there as before, and Meta sends the portal a copy of
-- every message, both what people send and what BAM replies. Messages are
-- matched to people in the Database by the last ten digits of the number,
-- the same rule the enquiries use.
--
-- Admins only, like the enquiries.

-- The connected number. One row in practice; reconnecting adds a new one.
CREATE TABLE IF NOT EXISTS public.whatsapp_connection (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connected_at       timestamptz NOT NULL DEFAULT now(),
  waba_id            text NOT NULL,
  phone_number_id    text NOT NULL UNIQUE,
  display_phone      text,
  verified_name      text,
  contacts_synced_at timestamptz,
  history_synced_at  timestamptz,
  sync_error         text,
  disconnected_at    timestamptz
);

-- The key Meta hands over when the number is connected. Kept apart from the
-- row above, with no policies at all, so only the server functions can read it.
CREATE TABLE IF NOT EXISTS public.whatsapp_tokens (
  phone_number_id text PRIMARY KEY REFERENCES public.whatsapp_connection(phone_number_id) ON DELETE CASCADE,
  access_token    text NOT NULL,
  saved_at        timestamptz NOT NULL DEFAULT now()
);

-- Names from the phone's contacts, so a chat shows who it is with.
CREATE TABLE IF NOT EXISTS public.whatsapp_contacts (
  phone_key  text PRIMARY KEY,
  phone      text NOT NULL,
  name       text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wamid           text NOT NULL UNIQUE,
  phone_number_id text NOT NULL,
  direction       text NOT NULL CHECK (direction IN ('in', 'out')),
  contact_phone   text NOT NULL,
  phone_key       text GENERATED ALWAYS AS (
                    NULLIF(right(regexp_replace(coalesce(contact_phone, ''), '\D', '', 'g'), 10), '')
                  ) STORED,
  contact_name    text,
  kind            text NOT NULL DEFAULT 'text',
  body            text,
  sent_at         timestamptz NOT NULL,
  -- live: arrived as it happened · history: from the phone's past chats
  source          text NOT NULL DEFAULT 'live' CHECK (source IN ('live', 'history')),
  raw             jsonb
);

CREATE INDEX IF NOT EXISTS whatsapp_messages_phone_idx ON public.whatsapp_messages (phone_key, sent_at DESC);

ALTER TABLE public.whatsapp_connection ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin reads whatsapp connection" ON public.whatsapp_connection;
CREATE POLICY "admin reads whatsapp connection" ON public.whatsapp_connection
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin reads whatsapp contacts" ON public.whatsapp_contacts;
CREATE POLICY "admin reads whatsapp contacts" ON public.whatsapp_contacts
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin reads whatsapp messages" ON public.whatsapp_messages;
CREATE POLICY "admin reads whatsapp messages" ON public.whatsapp_messages
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

GRANT SELECT ON public.whatsapp_connection TO authenticated;
GRANT SELECT ON public.whatsapp_contacts TO authenticated;
GRANT SELECT ON public.whatsapp_messages TO authenticated;
REVOKE ALL ON public.whatsapp_tokens FROM anon, authenticated;
