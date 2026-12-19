# Project Roadmap

## Pending
- [ ] Website booking live. Apply `supabase/migrations/20261014100000_website_booking.sql`, then `20261219100000_website_trials.sql`; deploy `website-checkout`, `website-confirm` and `website-razorpay-webhook`; add the secrets `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` (Razorpay webhook: `payment.captured` to `website-razorpay-webhook`). Then switch classes on, add trial classes and set fees on /admin/website.
- [ ] Enable live incoming WhatsApp messages and delivery reports. Waiting on: the separate receiver project that passes them to `whatsapp-webhook` (no upgrade of this site needed).
- [ ] Verify trial recipient delivery. Meta accepted the message to the supplied trial number; waiting on delivery callbacks or recipient confirmation.
- [ ] Set up custom SMTP sender for auth emails (admin invites, magic links, password resets). Waiting on: domain the user owns and DNS access.

## Done
- [x] Connect BAM WhatsApp sending, trial numbers, recipient limits, and stored-message replies; verify trial acceptance and saved record.
- [x] Prepare the site-upgrade scope for live incoming WhatsApp messages.
- [x] Room efficiency page filled from the class & teacher workbook (separate timetable, not portal students)
- [x] Lovable Cloud backend enabled
- [x] Schema + RLS for students, teachers, batches, coursework, schedule, finance, videos
- [x] Auth with admin / teacher / student roles and view-as impersonation
- [x] Student Today/Journey/Songs/Foundations flow redesigned
- [x] Teacher portal: Today, My Students, Schedule
- [x] Admin portals: Students, Teachers, Schedule, Finance, Coursework, Videos
- [x] Course 1 plan + batch start dates
- [x] Auto-link new users on first sign-in
