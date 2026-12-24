-- Can a kids' trial say which ages it's for, and does the website get it?

BEGIN;
SELECT plan(5);

INSERT INTO public.instruments (name) VALUES ('violin') ON CONFLICT (name) DO NOTHING;

INSERT INTO public.trial_classes (id, instrument_id, starts_at, places, audience, min_age, max_age)
VALUES
  ('cccccccc-0000-0000-0000-000000000001', (SELECT id FROM public.instruments WHERE name = 'violin'), now() + interval '3 days', 6, 'Kids', 6, 9),
  ('cccccccc-0000-0000-0000-000000000002', (SELECT id FROM public.instruments WHERE name = 'violin'), now() + interval '3 days 1 hour', 6, 'Kids', 9, NULL),
  ('cccccccc-0000-0000-0000-000000000003', (SELECT id FROM public.instruments WHERE name = 'violin'), now() + interval '3 days 5 hours', 6, 'Adults', NULL, NULL);

SELECT results_eq(
  $$ SELECT audience, min_age, max_age FROM public.website_trials()
     WHERE trial_id::text LIKE 'cccccccc-%' ORDER BY starts_at $$,
  $$ VALUES ('Kids'::text, 6, 9), ('Kids'::text, 9, NULL::integer), ('Adults'::text, NULL::integer, NULL::integer) $$,
  'The website trials carry each trial''s ages'
);
SELECT is(
  (SELECT seats_left FROM public.website_trials() WHERE trial_id = 'cccccccc-0000-0000-0000-000000000001'),
  6, 'Trial places are counted as before'
);
SELECT throws_ok(
  $$ UPDATE public.trial_classes SET min_age = 10, max_age = 9 WHERE id = 'cccccccc-0000-0000-0000-000000000001' $$,
  '23514', NULL, 'A trial''s age range can''t run backwards'
);
SELECT throws_ok(
  $$ UPDATE public.trial_classes SET min_age = 0 WHERE id = 'cccccccc-0000-0000-0000-000000000001' $$,
  '23514', NULL, 'Trial ages start at 1'
);

SET LOCAL ROLE anon;
SELECT lives_ok($$ SELECT * FROM public.website_trials() $$, 'The public website can still read trials');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
