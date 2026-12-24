-- WhatsApp campaigns: one template sent to a filtered audience in stages.
--
-- A campaign keeps what to send (template, what fills its blanks, any header
-- file) and who it's for (the People filters). It goes out a stage at a time
-- (500 people by default) and then stops at that checkpoint until an admin
-- sends the next stage, so results can be checked first. Each stage is an
-- ordinary broadcast linked to its campaign; nobody gets the same campaign
-- twice, and whatsapp-send refuses a stage while another is going out.

CREATE TABLE IF NOT EXISTS public.whatsapp_campaigns (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name          text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  template_name text NOT NULL,
  language      text NOT NULL,
  -- What fills each blank, as the Broadcasts page chose it.
  rules         jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Who it's for: the People filters (view, status, course).
  audience      jsonb NOT NULL DEFAULT '{}'::jsonb,
  picture_path  text,
  media_name    text,
  stage_size    integer NOT NULL DEFAULT 500 CHECK (stage_size BETWEEN 1 AND 1000),
  -- ready: nothing sent yet; sending: a stage is going out; paused: stopped
  -- at a checkpoint; done: everyone in the audience has it; stopped: ended.
  status        text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'sending', 'paused', 'done', 'stopped')),
  stages        integer NOT NULL DEFAULT 0,
  sent          integer NOT NULL DEFAULT 0,
  failed        integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS whatsapp_campaigns_created_idx ON public.whatsapp_campaigns (created_at DESC);

ALTER TABLE public.whatsapp_broadcasts
  ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.whatsapp_campaigns(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS whatsapp_broadcasts_campaign_idx
  ON public.whatsapp_broadcasts (campaign_id) WHERE campaign_id IS NOT NULL;

ALTER TABLE public.whatsapp_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin reads whatsapp campaigns" ON public.whatsapp_campaigns;
CREATE POLICY "admin reads whatsapp campaigns" ON public.whatsapp_campaigns
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin adds whatsapp campaigns" ON public.whatsapp_campaigns;
CREATE POLICY "admin adds whatsapp campaigns" ON public.whatsapp_campaigns
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin changes whatsapp campaigns" ON public.whatsapp_campaigns;
CREATE POLICY "admin changes whatsapp campaigns" ON public.whatsapp_campaigns
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

GRANT SELECT, INSERT, UPDATE ON public.whatsapp_campaigns TO authenticated;
