-- Ages for kids' trial classes, as regular classes have.
--
-- A kids' trial can say which ages it's for ("Ages 6–9"), the same way a
-- kids' class does (20261224100000_class_ages.sql). The admin only offers
-- ages once a trial is for Kids.
--
-- website_trials() gains min_age and max_age at the end. Its body is
-- otherwise exactly as in 20261224100000_class_ages.sql (places counted the
-- same way); it's dropped and created again because Postgres can't add result
-- columns in place.

ALTER TABLE public.trial_classes
  ADD COLUMN IF NOT EXISTS min_age integer,
  ADD COLUMN IF NOT EXISTS max_age integer;

DO $$ BEGIN
  ALTER TABLE public.trial_classes ADD CONSTRAINT trial_classes_ages_check CHECK (
    (min_age IS NULL OR min_age BETWEEN 1 AND 99)
    AND (max_age IS NULL OR max_age BETWEEN 1 AND 99)
    AND (min_age IS NULL OR max_age IS NULL OR min_age <= max_age)
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN public.trial_classes.min_age IS
  'Youngest age a kids'' trial is for, if it has one. With no max_age the website shows "Ages 9+".';
COMMENT ON COLUMN public.trial_classes.max_age IS
  'Oldest age a kids'' trial is for, if it has one.';

DROP FUNCTION IF EXISTS public.website_trials();
CREATE FUNCTION public.website_trials()
RETURNS TABLE (
  trial_id     uuid,
  instrument   text,
  starts_at    timestamptz,
  duration_min integer,
  seats_left   integer,
  fee          numeric,
  audience     text,
  min_age      integer,
  max_age      integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    i.name,
    t.starts_at,
    t.duration_min,
    -- Anything with a payment against it was paid for, even one an admin
    -- still has to sort out.
    GREATEST(
      t.places
      - (SELECT count(*) FROM public.trial_bookings b
           WHERE b.trial_id = t.id AND b.status <> 'cancelled')
      - (SELECT count(*) FROM public.website_bookings w
         WHERE w.trial_class_id = t.id
           AND (w.razorpay_payment_id IS NOT NULL
                OR (w.status = 'pending' AND w.created_at > now() - interval '15 minutes'))),
      0)::integer,
    f.trial_fee,
    t.audience,
    t.min_age,
    t.max_age
  FROM public.trial_classes t
  JOIN public.instruments i ON i.id = t.instrument_id
  LEFT JOIN public.website_fees f ON f.instrument_id = t.instrument_id AND f.is_active
  WHERE t.is_open AND t.starts_at > now()
  ORDER BY t.starts_at;
$$;

REVOKE ALL ON FUNCTION public.website_trials() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_trials() TO anon, authenticated;
