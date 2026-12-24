// The owner-approved greeting for "Hi" or the exact class-enquiry message.
//
// The webhook passes only rows newly inserted by its signed receiver, so a
// repeated delivery cannot send this again. Past chats and BAM's own echoes
// are excluded too. The linked forwarding phone is excluded: its "Hi" opens
// the forwarding window and must not receive a customer greeting.

import type { MessageRow } from "./whatsappEvents.ts";
import { replyWindowOpen } from "./whatsappReply.ts";

export const HI_REPLY = `Hi! Thanks for reaching out to BAM 🎶

You can find our courses, class timings and fees at bamacademyofmusic.com.

Lorna from the BAM team will get in touch with you shortly to answer any questions and help you get started. We look forward to having you learn with us!`;

interface ReplyServices {
  connectedNumber: () => Promise<{ id: string; display_phone_number?: string }>;
  forwardingDestination: () => Promise<string | null>;
  send: (payload: unknown) => Promise<{ messages?: { id: string }[] }>;
  save: (row: MessageRow) => Promise<void>;
  failed: (error: unknown) => void;
}

const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const key = (s: unknown) => digits(s).slice(-10);
const samePhone = (a: unknown, b: unknown) => key(a).length === 10 && key(a) === key(b);

const GREETING_MESSAGES = new Set([
  "hi",
  "hi bam! i'd like to know more about classes.",
]);
const wantsGreeting = (body: string | null) => !!body && GREETING_MESSAGES.has(body.trim().toLowerCase());

/** Reply once to each newly saved, live incoming text that asks for a greeting. */
export async function replyToNewHiMessages(rows: MessageRow[], services: ReplyServices, now = Date.now()) {
  const candidates = rows.filter((m) => m.direction === "in" && m.source === "live"
    && m.kind === "text" && wantsGreeting(m.body)
    && /^[1-9]\d{6,14}$/.test(m.contact_phone) && replyWindowOpen(m.sent_at, now));
  if (!candidates.length) return;

  const [phone, staff] = await Promise.all([services.connectedNumber(), services.forwardingDestination()]);
  for (const m of candidates) {
    if (!phone.id || m.phone_number_id !== phone.id
      || samePhone(m.contact_phone, phone.display_phone_number)
      || samePhone(m.contact_phone, staff)) continue;
    // Recheck the window at send time as a large delivery can take time.
    if (!replyWindowOpen(m.sent_at, Math.max(now, Date.now()))) continue;
    try {
      const result = await services.send({
        messaging_product: "whatsapp", to: m.contact_phone, type: "text",
        context: { message_id: m.wamid }, text: { body: HI_REPLY },
      });
      const wamid = result.messages?.[0]?.id;
      if (!wamid) throw new Error("WhatsApp Hi greeting returned no message id");
      await services.save({
        wamid, phone_number_id: phone.id, direction: "out", contact_phone: m.contact_phone,
        contact_name: m.contact_name, kind: "text", body: HI_REPLY,
        sent_at: new Date().toISOString(), source: "live", raw: result,
      });
    } catch (error) {
      // The incoming row is already saved, so a delivery retry cannot repeat
      // an interrupted send. Continue with any other greetings in the delivery.
      services.failed(error);
    }
  }
}
