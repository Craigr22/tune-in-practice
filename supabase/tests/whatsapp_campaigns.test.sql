-- Who can see and run WhatsApp campaigns, and what a campaign can hold.

BEGIN;
SELECT plan(7);

INSERT INTO auth.users (id, email) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', 'campaign-admin@test'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'campaign-student@test');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', 'admin'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'student');

SET LOCAL request.jwt.claims TO '{"sub":"eeeeeeee-0000-0000-0000-000000000001","role":"authenticated"}';
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO public.whatsapp_campaigns (id, name, template_name, language, audience)
     VALUES ('eeeeeeee-0000-0000-0000-000000000003', 'New year', 'new_year', 'en', '{"view":"enquiries"}') $$,
  'An admin can start a campaign'
);
SELECT is((SELECT stage_size FROM public.whatsapp_campaigns WHERE id = 'eeeeeeee-0000-0000-0000-000000000003'), 500, 'It stops every 500 by default');
SELECT lives_ok(
  $$ UPDATE public.whatsapp_campaigns SET status = 'stopped' WHERE id = 'eeeeeeee-0000-0000-0000-000000000003' $$,
  'An admin can stop it'
);
SELECT throws_ok(
  $$ UPDATE public.whatsapp_campaigns SET status = 'whenever' WHERE id = 'eeeeeeee-0000-0000-0000-000000000003' $$,
  '23514', NULL, 'Only known states'
);
SELECT throws_ok(
  $$ UPDATE public.whatsapp_campaigns SET stage_size = 5000 WHERE id = 'eeeeeeee-0000-0000-0000-000000000003' $$,
  '23514', NULL, 'A stage is at most 1,000 people'
);
RESET ROLE;

SET LOCAL request.jwt.claims TO '{"sub":"eeeeeeee-0000-0000-0000-000000000002","role":"authenticated"}';
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.whatsapp_campaigns), 0, 'Anyone else sees no campaigns');
SELECT throws_ok(
  $$ INSERT INTO public.whatsapp_campaigns (name, template_name, language) VALUES ('Mine', 'x', 'en') $$,
  '42501', NULL, 'Anyone else can''t start one'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
