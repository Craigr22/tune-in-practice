# Project Roadmap

## Pending
- [ ] Booking messages on WhatsApp. Waiting on: three templates approved in WhatsApp Manager (`booking_trial_confirmed`, `booking_batch_confirmed`, `booking_alert`; see `_shared/bookingMessages.ts` for their blanks).
- [ ] Verify automatic call reply on a phone. Receiver deployed and 35 WhatsApp tests passed; waiting on a fresh incoming message to BAM Music and recipient delivery confirmation.
- [ ] Verify trial recipient delivery. Meta accepted the message to the supplied trial number; waiting on delivery callbacks or recipient confirmation.
- [ ] Set up custom SMTP sender for auth emails (admin invites, magic links, password resets). Waiting on: domain the user owns and DNS access.

## Done
- [x] Automatic call instruction for newly received BAM Music WhatsApp messages, excluding history, echoes, duplicate deliveries and expired service windows.
- [x] Live incoming WhatsApp messages reach the signed relay receiver; existing incoming records verified.
- [x] Website booking live: classes, trials and fees come from the portal, with Razorpay payments.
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
