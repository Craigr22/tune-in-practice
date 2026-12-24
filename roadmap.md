# Project Roadmap

## Pending
- [ ] Verify the automatic WhatsApp greeting for "Hi" and the class-enquiry phrase. Waiting on: a fresh real-phone message to BAM's number and delivery confirmation.
- [ ] WhatsApp forwarding to a staff phone. Waiting on: the owner linking the phone with a code from WhatsApp → Forwarding, and Meta approving the `forward_waiting` reminder template. Not yet tried with a real phone (text forward, swiped text reply, swiped photo reply).
- [ ] Booking messages on WhatsApp. Waiting on: three templates approved in WhatsApp Manager (`booking_trial_confirmed`, `booking_batch_confirmed`, `booking_alert`; see `_shared/bookingMessages.ts` for their blanks) and the `BOOKING_ALERT_NUMBERS` secret. Needs `website-confirm` and `website-razorpay-webhook` deployed.
- [ ] Enable live incoming WhatsApp messages and delivery reports. Waiting on: the separate receiver project that passes them to `whatsapp-webhook` (no upgrade of this site needed).
- [ ] Verify trial recipient delivery. Meta accepted the message to the supplied trial number; waiting on delivery callbacks or recipient confirmation.
- [ ] Set up custom SMTP sender for auth emails (admin invites, magic links, password resets). Waiting on: domain the user owns and DNS access.

## Done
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
