-- Extend the already-deployed website trials and bookings with staff scheduling.
-- Never replace the live schema or public RPC return types.

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS level text,
  ADD COLUMN IF NOT EXISTS open_for_booking boolean NOT NULL DEFAULT true;

DO $$ BEGIN
  ALTER TABLE public.batches ADD CONSTRAINT batches_level_check
    CHECK (level IS NULL OR level IN ('Beginner', 'Intermediate', 'Advanced'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The existing website trial schema is canonical. Extend it without changing its
-- starts_at instant or public RPC signatures.
ALTER TABLE public.trial_classes
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS notes text;

-- =============== TRIAL BOOKINGS ===============

CREATE TABLE IF NOT EXISTS public.trial_bookings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- A trial with bookings can't be deleted; close it instead.
  trial_id     uuid NOT NULL REFERENCES public.trial_classes(id) ON DELETE RESTRICT,
  name         text NOT NULL,
  phone        text NOT NULL,
  phone_key    text GENERATED ALWAYS AS (
                 NULLIF(right(regexp_replace(phone, '\D', '', 'g'), 10), '')
               ) STORED,
  category     text CHECK (category IS NULL OR category IN ('Kid', 'Adult - Female', 'Adult - Male')),
  kid_age      numeric(4,1),
  source       text NOT NULL CHECK (source IN ('website', 'phone', 'whatsapp', 'walk_in', 'other')),
  status       text NOT NULL DEFAULT 'booked'
                 CHECK (status IN ('booked', 'attended', 'no_show', 'cancelled')),
  notes        text,
  enquiry_id   uuid REFERENCES public.enquiries(id) ON DELETE SET NULL,
  booked_by    uuid DEFAULT auth.uid(),
  cancelled_at timestamptz
);

CREATE INDEX IF NOT EXISTS trial_bookings_trial_idx ON public.trial_bookings (trial_id);

-- The same number can't hold two places on one trial.
CREATE UNIQUE INDEX IF NOT EXISTS trial_bookings_once_key
  ON public.trial_bookings (trial_id, phone_key) WHERE status <> 'cancelled';

-- A cancelled place may already have gone to someone else, so a cancelled
-- booking stays cancelled; booking again goes back through the count.
CREATE OR REPLACE FUNCTION public.trial_booking_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'A cancelled booking can''t be brought back. Book them again, so the places are checked.';
  END IF;
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    NEW.cancelled_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trial_bookings_guard ON public.trial_bookings;
CREATE TRIGGER trial_bookings_guard
  BEFORE UPDATE ON public.trial_bookings
  FOR EACH ROW EXECUTE FUNCTION public.trial_booking_guard();

ALTER TABLE public.trial_bookings ENABLE ROW LEVEL SECURITY;

-- Admins read bookings and change their status or notes. New bookings only
-- come through book_trial, so nothing can skip the count of places.
DROP POLICY IF EXISTS "admin reads trial bookings" ON public.trial_bookings;
CREATE POLICY "admin reads trial bookings" ON public.trial_bookings
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "admin updates trial bookings" ON public.trial_bookings;
CREATE POLICY "admin updates trial bookings" ON public.trial_bookings
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

REVOKE ALL ON public.trial_bookings FROM anon, authenticated;
GRANT SELECT ON public.trial_bookings TO authenticated;
GRANT UPDATE (status, notes) ON public.trial_bookings TO authenticated;

-- =============== BOOKING A TRIAL ===============

-- Takes a place on a trial, or says why it can't. Also brings the person
-- into the enquiries as "Trial booked" (or updates who they already are),
-- so the database shows one person, not a booking and an enquiry apart.
--
-- Staff may book until a trial ends, for someone who walks in; the website
-- (the server, on a family's behalf) only until it starts.
CREATE OR REPLACE FUNCTION public.book_trial(
  _trial_id uuid,
  _name     text,
  _phone    text,
  _source   text,
  _category text DEFAULT NULL,
  _kid_age  numeric DEFAULT NULL,
  _notes    text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t          record;
  v_name     text := btrim(coalesce(_name, ''));
  v_phone    text := btrim(coalesce(_phone, ''));
  v_key      text := NULLIF(right(regexp_replace(coalesce(_phone, ''), '\D', '', 'g'), 10), '');
  v_now      timestamptz := now();
  v_cutoff   timestamptz;
  v_taken    integer;
  v_enquiry  uuid;
  v_id       uuid;
  v_label    text;
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) THEN
    RAISE EXCEPTION 'Only BAM staff can book a trial here' USING ERRCODE = '42501';
  END IF;

  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'Please give their name';
  END IF;
  IF v_key IS NULL OR length(v_key) < 10 THEN
    RAISE EXCEPTION 'Please give a phone number with at least 10 digits';
  END IF;
  IF coalesce(_source, '') NOT IN ('website', 'phone', 'whatsapp', 'walk_in', 'other') THEN
    RAISE EXCEPTION 'Please say how they booked';
  END IF;

  -- Hold the trial until this booking is saved: a second booking for the
  -- same trial waits here, then counts this one.
  SELECT tc.*, i.name AS instrument
    INTO t
    FROM public.trial_classes tc
    JOIN public.instruments i ON i.id = tc.instrument_id
   WHERE tc.id = _trial_id
     FOR UPDATE OF tc;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'That trial class no longer exists';
  END IF;
  IF NOT t.is_open THEN
    RAISE EXCEPTION 'This trial class is closed to new bookings';
  END IF;

  v_cutoff := t.starts_at
    + CASE WHEN _source = 'website' THEN interval '0' ELSE t.duration_min * interval '1 minute' END;
  IF v_cutoff <= v_now THEN
    RAISE EXCEPTION 'This trial class has already %', CASE WHEN _source = 'website' THEN 'started' ELSE 'finished' END;
  END IF;

  SELECT count(*) INTO v_taken
    FROM public.trial_bookings
   WHERE trial_id = _trial_id AND status <> 'cancelled';
  v_taken := v_taken + (SELECT count(*) FROM public.website_bookings w
    WHERE w.trial_class_id = _trial_id
      AND (w.razorpay_payment_id IS NOT NULL
        OR (w.status = 'pending' AND w.created_at > now() - interval '15 minutes')));
  IF v_taken >= t.places THEN
    RAISE EXCEPTION 'This trial class is full';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.trial_bookings
     WHERE trial_id = _trial_id AND phone_key = v_key AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'This phone number is already booked on this trial';
  END IF;

  v_label := t.instrument || ' trial on ' || to_char(t.starts_at AT TIME ZONE 'Asia/Kolkata', 'Dy FMDD Mon YYYY')
    || ' at ' || lower(to_char(t.starts_at AT TIME ZONE 'Asia/Kolkata', 'FMHH12:MI AM'));

  -- The person, as an enquiry. Someone who has already joined stays joined.
  SELECT id INTO v_enquiry FROM public.enquiries WHERE phone_key = v_key;
  IF v_enquiry IS NULL THEN
    INSERT INTO public.enquiries (name, phone, course, category, kid_age, source, status)
    VALUES (v_name, v_phone, t.instrument, _category, _kid_age, 'Trial booking', 'trial')
    RETURNING id INTO v_enquiry;
  ELSE
    UPDATE public.enquiries
       SET status     = CASE WHEN status = 'joined' THEN status ELSE 'trial' END,
           course     = coalesce(course, t.instrument),
           category   = coalesce(category, _category),
           kid_age    = coalesce(kid_age, _kid_age),
           updated_at = now()
     WHERE id = v_enquiry;
  END IF;

  INSERT INTO public.enquiry_activity (enquiry_id, kind, body)
  VALUES (v_enquiry, 'status', 'Booked the ' || v_label || ' (' || replace(_source, '_', '-') || ')');

  INSERT INTO public.trial_bookings (trial_id, name, phone, category, kid_age, source, notes, enquiry_id)
  VALUES (_trial_id, v_name, v_phone, _category, _kid_age, _source, NULLIF(btrim(coalesce(_notes, '')), ''), v_enquiry)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.book_trial(uuid, text, text, text, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_trial(uuid, text, text, text, text, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.website_timetable()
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
      - (SELECT count(*) FROM public.trial_bookings b
           WHERE b.trial_id = t.id AND b.status <> 'cancelled')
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


-- All website attempts take the same row lock as staff bookings. The public
-- feed is a snapshot; the insert-time guard makes the last seat atomic.
CREATE OR REPLACE FUNCTION public.guard_website_booking_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.trial_classes%ROWTYPE;
  b public.batches%ROWTYPE;
  taken integer;
BEGIN
  IF NEW.kind = 'trial' THEN
    SELECT * INTO t FROM public.trial_classes WHERE id = NEW.trial_class_id FOR UPDATE;
    IF NOT FOUND OR NOT t.is_open OR t.starts_at <= now() THEN
      RAISE EXCEPTION 'That trial class is no longer taking bookings';
    END IF;
    SELECT count(*) INTO taken FROM public.trial_bookings
      WHERE trial_id = t.id AND status <> 'cancelled';
    taken := taken + (SELECT count(*) FROM public.website_bookings w
      WHERE w.trial_class_id = t.id AND (w.razorpay_payment_id IS NOT NULL
        OR (w.status = 'pending' AND w.created_at > now() - interval '15 minutes')));
    IF taken >= t.places THEN RAISE EXCEPTION 'That trial class is full'; END IF;
  ELSIF NEW.kind = 'join' THEN
    SELECT * INTO b FROM public.batches WHERE id = NEW.batch_id FOR UPDATE;
    IF NOT FOUND OR NOT b.is_active OR NOT b.on_website OR NOT b.open_for_booking
      OR b.semester_start IS NULL
      OR (b.semester_start + b.start_time) AT TIME ZONE 'Asia/Kolkata' <= now()
      OR (b.semester_end IS NOT NULL AND b.semester_end < (now() AT TIME ZONE 'Asia/Kolkata')::date) THEN
      RAISE EXCEPTION 'That class is no longer taking bookings';
    END IF;
    SELECT count(*) INTO taken FROM public.enrollments WHERE batch_id = b.id AND status = 'active';
    taken := taken + (SELECT count(*) FROM public.website_bookings w
      WHERE w.batch_id = b.id AND (w.status = 'processing'
        OR (w.status = 'pending' AND w.created_at > now() - interval '15 minutes')));
    IF coalesce(b.max_students, 0) > 0 AND taken >= b.max_students THEN
      RAISE EXCEPTION 'That class is full';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_website_booking_capacity() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS website_booking_capacity_guard ON public.website_bookings;
CREATE TRIGGER website_booking_capacity_guard BEFORE INSERT ON public.website_bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_website_booking_capacity();

-- Existing duplicate trial dates, if any, are preserved; new duplicates are
-- refused under a per-instrument/time transaction lock.
CREATE OR REPLACE FUNCTION public.guard_trial_slot()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.instrument_id = OLD.instrument_id AND NEW.starts_at = OLD.starts_at THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.instrument_id::text || ':' || extract(epoch FROM NEW.starts_at)::text, 0));
  IF EXISTS (SELECT 1 FROM public.trial_classes t WHERE t.instrument_id = NEW.instrument_id
      AND t.starts_at = NEW.starts_at AND t.id <> NEW.id) THEN
    RAISE EXCEPTION 'There is already a trial for this instrument at that time' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trial_slot_guard ON public.trial_classes;
CREATE TRIGGER trial_slot_guard BEFORE INSERT OR UPDATE OF instrument_id, starts_at ON public.trial_classes
  FOR EACH ROW EXECUTE FUNCTION public.guard_trial_slot();
