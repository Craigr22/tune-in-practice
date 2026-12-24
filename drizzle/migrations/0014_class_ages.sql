-- Ages for regular classes, and who a trial class is for.
--
-- A kids' class can be split by age ("Ages 6–9" at 4 pm, "Ages 9+" at 5 pm)
-- without new audience values: audience stays Kids, Adults or Women only, so
-- the website's filters and colours keep working, and the ages ride alongside.
-- Trial classes get the same audience as regular classes, so a kids' trial
-- and an adults' trial on the same day read differently on the website.
--
-- website_timetable() and website_trials() gain these as extra columns at the
-- end. Their bodies are otherwise exactly as in 20261219130000_admin_classes.sql
-- (places counted the same way). Postgres can't add result columns in place,
-- so each is dropped and created again inside this migration's transaction;
-- callers that read by name, as the website does, see no gap.

-- ---------------------------------------------------------------------------
-- Classes

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS min_age integer,
  ADD COLUMN IF NOT EXISTS max_age integer;

DO $$ BEGIN
  ALTER TABLE public.batches ADD CONSTRAINT batches_ages_check CHECK (
    (min_age IS NULL OR min_age BETWEEN 1 AND 99)
    AND (max_age IS NULL OR max_age BETWEEN 1 AND 99)
    AND (min_age IS NULL OR max_age IS NULL OR min_age <= max_age)
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN public.batches.min_age IS
  'Youngest age the class is for, if it has one. With no max_age the website shows "Ages 9+".';
COMMENT ON COLUMN public.batches.max_age IS
  'Oldest age the class is for, if it has one.';

-- ---------------------------------------------------------------------------
-- Trial classes

ALTER TABLE public.trial_classes
  ADD COLUMN IF NOT EXISTS audience text;

DO $$ BEGIN
  ALTER TABLE public.trial_classes ADD CONSTRAINT trial_classes_audience_check
    CHECK (audience IS NULL OR audience IN ('Kids', 'Adults', 'Women only'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN public.trial_classes.audience IS
  'Who the trial is for, as the website shows it. Null means anyone.';

-- ---------------------------------------------------------------------------
-- What the website reads

DROP FUNCTION IF EXISTS public.website_timetable();
CREATE FUNCTION public.website_timetable()
RETURNS TABLE (
  batch_id         uuid,
  code             text,
  instrument       text,
  audience         text,
  location         text,
  address          text,
  day_of_week      integer,
  start_time       time,
  duration_min     integer,
  starts_on        date,
  teacher          text,
  seats_left       integer,
  fee              numeric,
  fee_cycle        public.fee_cycle,
  registration_fee numeric,
  min_age          integer,
  max_age          integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.id,
    b.code,
    i.name,
    b.audience,
    l.name,
    l.address,
    b.day_of_week::integer,
    b.start_time,
    b.duration_min::integer,
    b.semester_start,
    t.name,
    CASE WHEN NOT b.open_for_booking THEN 0
      WHEN COALESCE(b.max_students, 0) > 0
      THEN GREATEST(
        b.max_students
        - (SELECT count(*) FROM public.enrollments e
           WHERE e.batch_id = b.id AND e.status = 'active')
        - (SELECT count(*) FROM public.website_bookings w
           WHERE w.batch_id = b.id
             AND (w.status = 'processing'
                  OR (w.status = 'pending' AND w.created_at > now() - interval '15 minutes'))),
        0)::integer
    END,
    f.amount,
    f.fee_cycle,
    f.registration_fee,
    b.min_age,
    b.max_age
  FROM public.batches b
  JOIN public.instruments i ON i.id = b.instrument_id
  LEFT JOIN public.locations l ON l.id = b.location_id
  LEFT JOIN public.teachers t ON t.id = b.teacher_id
  LEFT JOIN public.website_fees f ON f.instrument_id = b.instrument_id AND f.is_active
  WHERE b.is_active
    AND b.on_website
    AND (b.semester_end IS NULL OR b.semester_end >= (now() AT TIME ZONE 'Asia/Kolkata')::date)
  ORDER BY i.name, b.day_of_week, b.start_time;
$$;

REVOKE ALL ON FUNCTION public.website_timetable() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_timetable() TO anon, authenticated;

-- Upcoming open trial classes, with places left and the trial fee.
DROP FUNCTION IF EXISTS public.website_trials();
CREATE FUNCTION public.website_trials()
RETURNS TABLE (
  trial_id     uuid,
  instrument   text,
  starts_at    timestamptz,
  duration_min integer,
  seats_left   integer,
  fee          numeric,
  audience     text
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
    t.audience
  FROM public.trial_classes t
  JOIN public.instruments i ON i.id = t.instrument_id
  LEFT JOIN public.website_fees f ON f.instrument_id = t.instrument_id AND f.is_active
  WHERE t.is_open AND t.starts_at > now()
  ORDER BY t.starts_at;
$$;

REVOKE ALL ON FUNCTION public.website_trials() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_trials() TO anon, authenticated;
