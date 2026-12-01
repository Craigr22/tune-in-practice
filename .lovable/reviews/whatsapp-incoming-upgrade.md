# Live WhatsApp receiving

The site upgrade once planned here is not needed for WhatsApp, and must not be started for it.

## How it works
1. The WhatsApp connector only delivers to newer (TanStack Start) projects, so a separate project, the receiver, takes its deliveries. It is the one selected under Incoming messages, and must stay published.
2. The receiver checks the connector's signature, then posts Meta's original payload to this project's `whatsapp-webhook` edge function. It signs the exact body: `x-bam-signature` is the hex HMAC-SHA256 made with `WHATSAPP_RELAY_SECRET`, which both projects hold.
3. `whatsapp-webhook` saves incoming messages to `whatsapp_messages` and delivery reports to `whatsapp_statuses`. It logs what each delivery held, with no private details.
4. This project stays linked to the same connection and does all the sending, through `whatsapp-send`.

## Checking a problem
- A 200 from `whatsapp-webhook` means the delivery was accepted, not that anything in it was saved. Read its `WhatsApp delivery` log line.
- 401: wrong secret or signature. 422: not Meta's payload shape. 500: the secret is missing or a save failed.
- Delivery reports don't appear as new chats under Messages. They update messages already sent.
- A sender whose phone number Meta leaves out (some people with usernames) can't be saved yet; the log line says so.

## Still to confirm
A real incoming message in the Messages tab, a reply sent from the portal, and a delivery report for that reply.
