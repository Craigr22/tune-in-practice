# Live WhatsApp receiving: prepared upgrade scope

## Current state
- BAM's connector is linked to the portal for server-side template sending and replies.
- The Messages tab reads existing WhatsApp message records. It does not yet receive new connector deliveries on the classic site.
- Free-form replies are checked on the server against the last incoming message for the connected number; older conversations need approved templates.

## Upgrade work
1. Run the supported in-place Classic-to-TanStack Start upgrade through its approval gate. Preserve the student and teacher pages, nested Finance layout, admin access checks, enquiry records, custom theme, page metadata and login redirects.
2. Preserve practice notifications and installed-app behaviour; explicitly check the existing service worker before changing entry points.
3. Add the supported public WhatsApp callback at `/api/public/whatsapp/webhook`, verify connector delivery signatures and deduplicate delivery IDs.
4. Save incoming messages and delivery statuses, connect BAM's Incoming messages destination to this project, and then test from the supplied trial phone.
5. Verify receiving, reply sending and recipient delivery end-to-end before publishing; request history sync only after the receiver is live and only if the connection remains eligible.

## Scope and acceptance
- Keep current database records and access policies intact.
- Retain all routes and nested layouts, including the 8 existing functions' external callback addresses where required.
- Confirm current student practice and teacher/admin flows still work after the upgrade.
- Completion requires a real incoming message in the Messages tab, a reply sent from the portal, and delivery evidence for that reply.

The upgrade is prepared, not executed in this change. Starting it requires the platform upgrade approval card; preparation approval does not switch the site's framework.