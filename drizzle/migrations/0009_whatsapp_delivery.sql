-- What became of each WhatsApp message after Meta accepted it.
--
-- Meta reports "sent", "delivered", "read" or "failed" separately, in any
-- order, sometimes twice, and sometimes before the send itself has been
-- saved here. So each report is its own row, keyed by the message and the
-- status, with no link to the send; the views below join them up.
-- Written only by the webhook function; admins read them.

CREATE TABLE IF NOT EXISTS public.whatsapp_statuses (
  wamid           text NOT NULL,
  status          text NOT NULL CHECK (status IN ('sent', 'delivered', 'read', 'failed')),
  phone_number_id text NOT NULL,
  at              timestamptz NOT NULL,
  error_code      integer,
  error           text,
  received_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (wamid, status)
);

CREATE INDEX IF NOT EXISTS whatsapp_statuses_received_idx ON public.whatsapp_statuses (received_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_broadcast_recipients_wamid_idx ON public.whatsapp_broadcast_recipients (wamid);

ALTER TABLE public.whatsapp_statuses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin reads whatsapp statuses" ON public.whatsapp_statuses;
CREATE POLICY "admin reads whatsapp statuses" ON public.whatsapp_statuses
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

REVOKE ALL ON public.whatsapp_statuses FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_statuses TO authenticated;
GRANT ALL ON public.whatsapp_statuses TO service_role;

-- Each person in a send, with the furthest their message got. A message
-- can be read without a "delivered" report, so "read" counts on its own.
-- security_invoker: whoever reads the view still needs to pass the tables'
-- own rules, so only admins see any rows.
CREATE OR REPLACE VIEW public.whatsapp_broadcast_outcomes
WITH (security_invoker = true) AS
SELECT
  r.id,
  r.broadcast_id,
  r.name,
  r.phone,
  CASE
    WHEN r.status = 'failed' THEN 'failed'
    WHEN s.got_read THEN 'read'
    WHEN s.got_delivered THEN 'delivered'
    WHEN s.got_failed THEN 'failed'
    WHEN s.got_sent THEN 'sent'
    ELSE 'accepted'
  END AS outcome,
  s.error_code,
  COALESCE(r.error, s.error) AS error
FROM public.whatsapp_broadcast_recipients r
LEFT JOIN LATERAL (
  SELECT
    bool_or(x.status = 'read')      AS got_read,
    bool_or(x.status = 'delivered') AS got_delivered,
    bool_or(x.status = 'failed')    AS got_failed,
    bool_or(x.status = 'sent')      AS got_sent,
    max(x.error_code) FILTER (WHERE x.status = 'failed') AS error_code,
    max(x.error)      FILTER (WHERE x.status = 'failed') AS error
  FROM public.whatsapp_statuses x
  WHERE x.wamid = r.wamid
) s ON true;

-- The same, counted for each send. "reached" is delivered or read;
-- "waiting" is accepted by Meta with nothing final reported.
CREATE OR REPLACE VIEW public.whatsapp_broadcast_counts
WITH (security_invoker = true) AS
SELECT
  broadcast_id,
  count(*) FILTER (WHERE outcome IN ('delivered', 'read'))::int AS reached,
  count(*) FILTER (WHERE outcome = 'read')::int                 AS read,
  count(*) FILTER (WHERE outcome = 'failed')::int               AS failed,
  count(*) FILTER (WHERE outcome IN ('accepted', 'sent'))::int  AS waiting
FROM public.whatsapp_broadcast_outcomes
GROUP BY broadcast_id;

REVOKE ALL ON public.whatsapp_broadcast_outcomes, public.whatsapp_broadcast_counts FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_broadcast_outcomes, public.whatsapp_broadcast_counts TO authenticated;
