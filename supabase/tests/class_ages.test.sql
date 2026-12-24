-- Can a kids' class say which ages it's for, and a trial who it's for, and
-- does the website get both?

BEGIN;
SELECT plan(8);

INSERT INTO public.instruments (name) VALUES ('violin') ON CONFLICT (name) DO NOTHING;
INSERT INTO public.locations (id, name) VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'Ages room');

INSERT INTO public.batches (id, instrument_id, location_id, day_of_week, start_time, duration_min, semester_start, on_website, audience, min_age, max_age)
VALUES
  ('bbbbbbbb-0000-0000-0000-000000000002', (SELECT id FROM public.instruments WHERE name = 'violin'),
   'bbbbbbbb-0000-0000-0000-000000000001', 2, '16:00', 60, current_date + 21, true, 'Kids', 6, 9),
  ('bbbbbbbb-0000-0000-0000-000000000003', (SELECT id FROM public.instruments WHERE name = 'violin'),
   'bbbbbbbb-0000-0000-0000-000000000001', 2, '17:00', 60, current_date + 21, true, 'Kids', 9, NULL);

SELECT results_eq(
  $$ SELECT audience, min_age, max_age FROM public.website_timetable()
     WHERE batch_id IN ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000003')
     ORDER BY start_time $$,
  $$ VALUES ('Kids'::text, 6, 9), ('Kids'::text, 9, NULL::integer) $$,
  'The website timetable carries each class''s ages'
);

SELECT throws_ok(
  $$ UPDATE public.batches SET min_age = 10, max_age = 9 WHERE id = 'bbbbbbbb-0000-0000-0000-000000000002' $$,
  '23514', NULL, 'An age range can''t run backwards'
);
SELECT throws_ok(
  $$ UPDATE public.batches SET min_age = 0 WHERE id = 'bbbbbbbb-0000-0000-0000-000000000002' $$,
  '23514', NULL, 'Ages start at 1'
);
SELECT lives_ok(
  $$ UPDATE public.batches SET min_age = NULL, max_age = NULL WHERE id = 'bbbbbbbb-0000-0000-0000-000000000002' $$,
  'A class can have no ages'
);

INSERT INTO public.trial_classes (id, instrument_id, starts_at, places, audience)
VALUES
  ('bbbbbbbb-0000-0000-0000-000000000004', (SELECT id FROM public.instruments WHERE name = 'violin'), now() + interval '2 days', 4, 'Kids'),
  ('bbbbbbbb-0000-0000-0000-000000000005', (SELECT id FROM public.instruments WHERE name = 'violin'), now() + interval '2 days 4 hours', 4, NULL);

SELECT results_eq(
  $$ SELECT audience FROM public.website_trials()
     WHERE trial_id IN ('bbbbbbbb-0000-0000-0000-000000000004', 'bbbbbbbb-0000-0000-0000-000000000005')
     ORDER BY starts_at $$,
  $$ VALUES ('Kids'::text), (NULL::text) $$,
  'The website trials carry who each trial is for'
);
SELECT is(
  (SELECT seats_left FROM public.website_trials() WHERE trial_id = 'bbbbbbbb-0000-0000-0000-000000000004'),
  4, 'Trial places are counted as before'
);
SELECT throws_ok(
  $$ UPDATE public.trial_classes SET audience = 'Teens' WHERE id = 'bbbbbbbb-0000-0000-0000-000000000004' $$,
  '23514', NULL, 'A trial is for Kids, Adults or Women only'
);

SET LOCAL ROLE anon;
SELECT lives_ok($$ SELECT * FROM public.website_timetable(), public.website_trials() $$, 'The public website can still read both');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
