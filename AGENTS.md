# Project rules

- WhatsApp sends use the linked connector gateway, never separately supplied Meta tokens; all send actions require a server-validated admin session.
- WhatsApp text replies require an incoming message from the connected business number within 24 hours; older conversations must use approved templates.
- The classic site can display stored WhatsApp messages but cannot receive connector callbacks; live receiving requires the supported modern-stack upgrade.

- Fire-and-forget database calls (`supabase.from(...)`, `supabase.rpc(...)`) must call `.then()` or be awaited — the builders are lazy and `void`-ing one never sends the request.
- "Last opened" (`user_profiles.last_seen_at`) is marked from `useAuth` on load and when the app returns to the screen, throttled in `src/lib/appOpen.ts` — students keep the app open for days, so load-only tracking misses visits.
- `room_plan_classes` holds workbook-only weekly classes (teacher name + student names, no portal records); only the room efficiency page and `save_room_usage_month` read them — keeps the planning timetable out of Schedule, People and teacher pages.
- Batch cancellation uses the existing inactive flag after checking active and paused enrolments; the admin calendar hides inactive batches' non-completed sessions, preserving lesson history without deleting records.
- Course-plan day reads are scoped to admins or the instrument of a running class the user teaches or actively/paused enrols in; shared plans must not be readable by unrelated accounts.
