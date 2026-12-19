-- Everything the public website shows and takes bookings for, managed here.
--
-- Builds on 20261014100000_website_booking.sql (fees, bookings and the
-- timetable feed), which must be applied first. Adds what the website's own
-- admin page used to hold, so the website has no admin of its own:
--
--   * who each class is for, and whether the website offers it;
--   * trial classes: single dated classes a newcomer can book and pay for;
--   * a trial fee per instrument;
--   * trial bookings alongside joining bookings. A paid trial becomes an
--     enquiry with status "trial", not a student: only joining makes a login.

-- ---------------------------------------------------------------------------
-- Classes

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS audience text
    CHECK (audience IS NULL OR audience IN ('Kids', 'Adults', 'Women only')),
  ADD COLUMN IF NOT EXISTS on_website boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.batches.audience IS
  'Who the class is for, as the website shows it. Null means anyone.';
COMMENT ON COLUMN public.batches.on_website IS
  'Listed on the public website, and bookable there while it has places and its instrument has a fee.';

-- ---------------------------------------------------------------------------
-- Fees

ALTER TABLE public.website_fees
  ADD COLUMN IF NOT EXISTS trial_fee numeric(10,2) CHECK (trial_fee IS NULL OR trial_fee > 0);

-- An instrument can offer trial classes before joining online is open.
ALTER TABLE public.website_fees ALTER COLUMN amount DROP NOT NULL;

-- ---------------------------------------------------------------------------
-- Trial classes: one row per dated class. Read by the public only through
-- website_trials(), which shows no one's name.

CREATE TABLE IF NOT EXISTS public.trial_classes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  instrument_id uuid NOT NULL REFERENCES public.instruments(id) ON DELETE RESTRICT,
  starts_at     timestamptz NOT NULL,
  duration_min  integer NOT NULL DEFAULT 45 CHECK (duration_min BETWEEN 15 AND 240),
  places        integer NOT NULL DEFAULT 6 CHECK (places BETWEEN 1 AND 50),
  is_open       boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS trial_classes_starts_idx ON public.trial_classes (starts_at);

ALTER TABLE public.trial_classes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin manages trial classes" ON public.trial_classes;
CREATE POLICY "admin manages trial classes" ON public.trial_classes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trial_classes TO authenticated;

-- ---------------------------------------------------------------------------
-- Bookings: a place in a class ("join") or a seat at a trial class.

ALTER TABLE public.website_bookings
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'join',
  ADD COLUMN IF NOT EXISTS trial_class_id uuid REFERENCES public.trial_classes(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS student_age integer,
  -- The enquiry a paid trial was filed under.
  ADD COLUMN IF NOT EXISTS enquiry_id uuid REFERENCES public.enquiries(id) ON DELETE SET NULL;

ALTER TABLE public.website_bookings ALTER COLUMN batch_id DROP NOT NULL;

ALTER TABLE public.website_bookings DROP CONSTRAINT IF EXISTS website_bookings_place_check;
ALTER TABLE public.website_bookings ADD CONSTRAINT website_bookings_place_check CHECK (
  (kind = 'join'  AND batch_id IS NOT NULL AND trial_class_id IS NULL) OR
  (kind = 'trial' AND trial_class_id IS NOT NULL AND batch_id IS NULL)
);

ALTER TABLE public.website_bookings DROP CONSTRAINT IF EXISTS website_bookings_student_age_check;
ALTER TABLE public.website_bookings ADD CONSTRAINT website_bookings_student_age_check
  CHECK (student_age IS NULL OR student_age BETWEEN 1 AND 120);

CREATE INDEX IF NOT EXISTS website_bookings_batch_idx
  ON public.website_bookings (batch_id) WHERE batch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS website_bookings_trial_idx
  ON public.website_bookings (trial_class_id) WHERE trial_class_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- What the website reads. Each runs with the owner's rights and returns only
-- these fields: no student is ever named, and nothing private leaves.
--
-- A place counts as taken once it is paid for, and for 15 minutes while
-- someone is at the payment page, so two people can't pay for the last one.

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
  registration_fee numeric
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
    CASE WHEN COALESCE(b.max_students, 0) > 0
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
    f.registration_fee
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
CREATE OR REPLACE FUNCTION public.website_trials()
RETURNS TABLE (
  trial_id     uuid,
  instrument   text,
  starts_at    timestamptz,
  duration_min integer,
  seats_left   integer,
  fee          numeric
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
      - (SELECT count(*) FROM public.website_bookings w
         WHERE w.trial_class_id = t.id
           AND (w.razorpay_payment_id IS NOT NULL
                OR (w.status = 'pending' AND w.created_at > now() - interval '15 minutes'))),
      0)::integer,
    f.trial_fee
  FROM public.trial_classes t
  JOIN public.instruments i ON i.id = t.instrument_id
  LEFT JOIN public.website_fees f ON f.instrument_id = t.instrument_id AND f.is_active
  WHERE t.is_open AND t.starts_at > now()
  ORDER BY t.starts_at;
$$;

REVOKE ALL ON FUNCTION public.website_trials() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_trials() TO anon, authenticated;

-- One booking, for the website's confirmation page. The id is a random uuid
-- the website only gives the person who booked; nothing is listed or
-- searchable. The password is never here: it is shown once, after payment.
CREATE OR REPLACE FUNCTION public.website_booking(p_id uuid)
RETURNS TABLE (
  id           uuid,
  kind         text,
  status       text,
  instrument   text,
  student_name text,
  amount       numeric,
  starts_at    timestamptz,
  duration_min integer,
  day_of_week  integer,
  start_time   time,
  starts_on    date,
  teacher      text,
  username     text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    w.id,
    w.kind,
    w.status,
    i.name,
    w.student_name,
    w.amount,
    tc.starts_at,
    COALESCE(tc.duration_min, b.duration_min)::integer,
    b.day_of_week::integer,
    b.start_time,
    b.semester_start,
    te.name,
    w.username
  FROM public.website_bookings w
  LEFT JOIN public.trial_classes tc ON tc.id = w.trial_class_id
  LEFT JOIN public.batches b ON b.id = w.batch_id
  LEFT JOIN public.instruments i ON i.id = COALESCE(tc.instrument_id, b.instrument_id)
  LEFT JOIN public.teachers te ON te.id = b.teacher_id
  WHERE w.id = p_id;
$$;

REVOKE ALL ON FUNCTION public.website_booking(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_booking(uuid) TO anon, authenticated;
