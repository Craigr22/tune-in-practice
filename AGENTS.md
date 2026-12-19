# Project rules

- WhatsApp sends use the linked connector gateway, never separately supplied Meta tokens; all send actions require a server-validated admin session.
- WhatsApp text replies require an incoming message from the connected business number within 24 hours; older conversations must use approved templates.
- The classic site cannot receive connector callbacks itself. A separate, newer Lovable project receives them and passes Meta's payload unchanged to the `whatsapp-webhook` function, signed with `WHATSAPP_RELAY_SECRET` (hex HMAC-SHA256 of the body in `x-bam-signature`). Receiving does not need this site upgraded.
- WhatsApp delivery reports are one row per message and status in `whatsapp_statuses`, because they can arrive in any order and before the send is saved; read results through the `whatsapp_broadcast_outcomes` and `whatsapp_broadcast_counts` views.

- Fire-and-forget database calls (`supabase.from(...)`, `supabase.rpc(...)`) must call `.then()` or be awaited — the builders are lazy and `void`-ing one never sends the request.
- "Last opened" (`user_profiles.last_seen_at`) is marked from `useAuth` on load and when the app returns to the screen, throttled in `src/lib/appOpen.ts` — students keep the app open for days, so load-only tracking misses visits.
- `room_plan_classes` holds workbook-only weekly classes (teacher name + student names, no portal records); only the room efficiency page and `save_room_usage_month` read them — keeps the planning timetable out of Schedule, People and teacher pages.
- Batch cancellation uses the existing inactive flag after checking active and paused enrolments; the admin calendar hides inactive batches' non-completed sessions, preserving lesson history without deleting records.
- Course-plan day reads are scoped to admins or the instrument of a running class the user teaches or actively/paused enrols in; shared plans must not be readable by unrelated accounts.

- The public website (bamacademyofmusic.com, repo bam-harness-hub) has no admin or booking database of its own. It reads `website_timetable()`, `website_trials()` and `website_booking(uuid)` with the publishable key and books through the `website-checkout` and `website-confirm` functions; admins manage everything it shows under Classes (/admin/schedule), with /admin/website retained as a redirect. A paid join makes the student, enrolment, payment and login; a paid trial only files an enquiry with status `trial` (no login, no payments row).
- A website place counts as taken once its booking has a Razorpay payment, or for 15 minutes while pending; keep `website_timetable`, `website_trials` and the checkout's checks in step.

- Packages are managed with bun: `bun.lockb` is the only lockfile (Lovable keeps it current) and CI installs with `bun install --frozen-lockfile`. Don't add a `package-lock.json`.
- CI does not run `src/test/schemaContract.test.ts` (it skips when `CI` is set). It checks the live project, which by design lags the code until Lovable applies a migration, so in CI it would fail on every push in that gap and hide real failures. Run `bunx vitest run src/test/schemaContract.test.ts` by hand after Lovable applies a migration; any failure then is a migration that didn't land.
- Every file in `supabase/migrations` must apply, in order, to a fresh database (CI's `supabase db start`). When Lovable applies a hand-written migration it saves its own copy under a new name, so both run on a fresh database: write migrations to skip what already exists (`IF NOT EXISTS`, `CREATE OR REPLACE`, `CREATE POLICY` inside `DO … EXCEPTION WHEN duplicate_object`).
- The admin header has six sections (Home, People, Classes, WhatsApp, Finance, Academics). A section's parts are routed tabs drawn by `SectionTabs`; add a new admin page as a tab in a section, not as a new header item, and keep a redirect when an address moves.

- Trial classes use the existing website schema (starts_at is a timestamptz); staff bookings live in trial_bookings and paid online bookings in website_bookings. Both share a trial-row lock and capacity, including 15-minute pending holds. Staff cannot cancel a paid online booking via attendance controls. Closing a class to new students does not remove existing students or its website listing.
