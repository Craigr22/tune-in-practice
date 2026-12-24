-- Does the website offer a class's places in two halves, never showing a
-- place as gone that isn't, and never calling a class full when it isn't?

BEGIN;
SELECT plan(10);

INSERT INTO public.instruments (name) VALUES ('violin') ON CONFLICT (name) DO NOTHING;
INSERT INTO public.locations (id, name) VALUES ('dddddddd-0000-0000-0000-000000000001', 'Release room');

INSERT INTO public.batches (id, instrument_id, location_id, day_of_week, start_time, duration_min, semester_start, on_website, max_students, release_in_halves)
SELECT v.id::uuid, (SELECT id FROM public.instruments WHERE name = 'violin'), 'dddddddd-0000-0000-0000-000000000001',
       2, v.t::time, 60, current_date + 21, true, v.cap, v.halves
FROM (VALUES
  ('dddddddd-0000-0000-0000-000000000002', '10:00', 6, true),
  ('dddddddd-0000-0000-0000-000000000003', '11:00', 6, false),
  ('dddddddd-0000-0000-0000-000000000004', '12:00', 5, true),
  ('dddddddd-0000-0000-0000-000000000005', '13:00', 1, true)
) AS v(id, t, cap, halves);

CREATE TEMP TABLE seen (n integer, left_shown integer);
CREATE FUNCTION pg_temp.left_in(id uuid) RETURNS integer LANGUAGE sql AS
  $$ SELECT seats_left FROM public.website_timetable() WHERE batch_id = id $$;
CREATE FUNCTION pg_temp.hold(id uuid, n integer) RETURNS void LANGUAGE sql AS
  $$ INSERT INTO public.website_bookings (kind, batch_id, student_name, phone, amount)
     VALUES ('join', id, 'Hold ' || n, '98200000' || lpad(n::text, 2, '0'), 4000) $$;

-- A class of 6, one booking at a time.
INSERT INTO seen VALUES (0, pg_temp.left_in('dddddddd-0000-0000-0000-000000000002'));
DO $$ BEGIN
  FOR n IN 1..6 LOOP
    PERFORM pg_temp.hold('dddddddd-0000-0000-0000-000000000002', n);
    INSERT INTO seen VALUES (n, pg_temp.left_in('dddddddd-0000-0000-0000-000000000002'));
  END LOOP;
END $$;

SELECT is((SELECT left_shown FROM seen WHERE n = 0), 3, 'A new class of 6 offers its first 3 places');
SELECT is((SELECT left_shown FROM seen WHERE n = 1), 2, 'One booked: 2 of the first half left');
SELECT is((SELECT left_shown FROM seen WHERE n = 2), 4, 'Down to its last first-half place, the rest are released');
SELECT is((SELECT left_shown FROM seen WHERE n = 5), 1, 'Then it counts down the whole class');
SELECT is((SELECT left_shown FROM seen WHERE n = 6), 0, 'And is full only when every place is taken');
SELECT ok(NOT EXISTS (SELECT 1 FROM seen WHERE n < 6 AND left_shown = 0), 'Never shown as full while it has room');

SELECT is(pg_temp.left_in('dddddddd-0000-0000-0000-000000000003'), 6, 'With halves turned off, every place is offered');
SELECT is(pg_temp.left_in('dddddddd-0000-0000-0000-000000000004'), 3, 'A class of 5 offers 3 first');
SELECT is(pg_temp.left_in('dddddddd-0000-0000-0000-000000000005'), 1, 'A class of 1 just offers its one place');

UPDATE public.batches SET open_for_booking = false WHERE id = 'dddddddd-0000-0000-0000-000000000004';
SELECT is(pg_temp.left_in('dddddddd-0000-0000-0000-000000000004'), 0, 'A class closed to new students still offers none');

SELECT * FROM finish();
ROLLBACK;
