-- Staff and public checkout must use the same seat count.
BEGIN;
SELECT plan(12);

INSERT INTO auth.users (id, email) VALUES ('55555555-5555-5555-5555-555555555555', 'admin@test');
INSERT INTO public.user_roles (user_id, role) VALUES ('55555555-5555-5555-5555-555555555555', 'admin');
INSERT INTO public.instruments (name) VALUES ('ukulele') ON CONFLICT (name) DO NOTHING;
INSERT INTO public.trial_classes (id, instrument_id, starts_at, places)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', (SELECT id FROM public.instruments WHERE name = 'ukulele'), now() + interval '1 day', 2);
INSERT INTO public.locations (id, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000002','Room 1');
INSERT INTO public.batches (id, instrument_id, location_id, day_of_week, start_time, duration_min, semester_start, on_website, open_for_booking)
VALUES ('aaaaaaaa-0000-0000-0000-000000000003', (SELECT id FROM public.instruments WHERE name = 'ukulele'), 'aaaaaaaa-0000-0000-0000-000000000002', 0, '10:00', 60, current_date + 21, true, false);

SET LOCAL request.jwt.claims TO '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}';
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.book_trial('aaaaaaaa-0000-0000-0000-000000000001', 'Staff booking', '9821111111', 'phone')$$, 'Admin can book a trial');
SELECT is((SELECT seats_left FROM public.website_trials() WHERE trial_id='aaaaaaaa-0000-0000-0000-000000000001'), 1, 'Staff booking removes a public seat');
SELECT is((SELECT status FROM public.enquiries WHERE phone='9821111111'), 'trial', 'Staff booking is linked to an enquiry');
RESET ROLE;
INSERT INTO public.website_bookings (kind, trial_class_id, student_name, phone, amount)
VALUES ('trial','aaaaaaaa-0000-0000-0000-000000000001','Online booking','9821111112',500);
SELECT is((SELECT seats_left FROM public.website_trials() WHERE trial_id='aaaaaaaa-0000-0000-0000-000000000001'), 0, 'Online hold consumes the last seat');
SELECT throws_ok($$INSERT INTO public.website_bookings (kind, trial_class_id, student_name, phone, amount)
VALUES ('trial','aaaaaaaa-0000-0000-0000-000000000001','Extra booking','9821111113',500)$$, 'P0001', 'That trial class is full', 'A second online booking is refused');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.book_trial('aaaaaaaa-0000-0000-0000-000000000001','Staff overflow','9821111114','phone')$$, 'P0001', 'This trial class is full', 'Staff cannot overbook the online hold');
UPDATE public.trial_bookings SET status='cancelled' WHERE phone='9821111111';
SELECT is((SELECT seats_left FROM public.website_trials() WHERE trial_id='aaaaaaaa-0000-0000-0000-000000000001'), 1, 'Cancellation releases a seat');
SELECT throws_ok($$UPDATE public.trial_bookings SET status='booked' WHERE phone='9821111111'$$, 'P0001', 'A cancelled booking can''t be brought back. Book them again, so the places are checked.', 'Cancelled bookings cannot bypass capacity');
RESET ROLE;
UPDATE public.website_bookings SET created_at = now() - interval '16 minutes' WHERE phone='9821111112';
SELECT is((SELECT seats_left FROM public.website_trials() WHERE trial_id='aaaaaaaa-0000-0000-0000-000000000001'), 2, 'Expired pending hold releases a seat');
UPDATE public.website_bookings SET razorpay_payment_id='test-payment', status='paid' WHERE phone='9821111112';
SELECT is((SELECT seats_left FROM public.website_trials() WHERE trial_id='aaaaaaaa-0000-0000-0000-000000000001'), 1, 'Paid booking retains its seat');
SELECT is((SELECT seats_left FROM public.website_timetable() WHERE batch_id='aaaaaaaa-0000-0000-0000-000000000003'), 0, 'Closed regular class remains listed with no online seats');
SELECT throws_ok($$INSERT INTO public.website_bookings(kind,batch_id,student_name,phone,amount) VALUES ('join','aaaaaaaa-0000-0000-0000-000000000003','New student','9821111120',4000)$$, 'P0001', 'That class is no longer taking bookings', 'Closed regular class cannot be booked online');

SELECT * FROM finish();
ROLLBACK;
