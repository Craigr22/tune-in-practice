-- Release a class's places in two halves on the website.
--
-- So that new batches don't all sit at "6 places left", the website offers
-- half a class's places first: a class of 6 shows 3 places left, then 2.
-- When the first half is down to its last place, the rest are released, so
-- it shows 4, 3, 2, 1, then Full. It never shows a place as taken that
-- isn't: it only offers fewer, and a 4th can't be booked until they're
-- released. Places are counted exactly as before, and the booking guard
-- still checks the class's whole capacity, so no one is ever told a class is
-- full when it isn't. An admin can turn this off for a class.
--
-- website_timetable() keeps its columns (20261224100000_class_ages.sql);
-- only seats_left changes.

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS release_in_halves boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.batches.release_in_halves IS
  'Offer half the places on the website first, then the rest once that half is down to its last place.';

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
      THEN (CASE
        -- The first half is on offer while it has more than one place left.
        WHEN b.release_in_halves AND ceil(b.max_students / 2.0)::integer - p.taken > 1
          THEN ceil(b.max_students / 2.0)::integer - p.taken
        ELSE GREATEST(b.max_students - p.taken, 0)
      END)::integer
    END,
    f.amount,
    f.fee_cycle,
    f.registration_fee,
    b.min_age,
    b.max_age
  FROM public.batches b
  -- Places taken, counted exactly as before.
  CROSS JOIN LATERAL (
    SELECT (SELECT count(*) FROM public.enrollments e
            WHERE e.batch_id = b.id AND e.status = 'active')
         + (SELECT count(*) FROM public.website_bookings w
            WHERE w.batch_id = b.id
              AND (w.status = 'processing'
                   OR (w.status = 'pending' AND w.created_at > now() - interval '15 minutes'))) AS taken
  ) p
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
