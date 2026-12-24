import type { MessageRow } from "./whatsappEvents.ts";
import { replyWindowOpen } from "./whatsappReply.ts";

export const CALL_REPLY = "Please call +91 87795 25250 for a reply.";

interface ReplyServices {
  connectedNumber: () => Promise<{ id: string; display_phone_number?: string }>;
  send: (payload: unknown) => Promise<{ messages?: { id: string }[] }>;
  save: (row: MessageRow) => Promise<void>;
  failed: (error: unknown) => void;
}

/** Only rows newly inserted by the signed receiver: never history or retries. */
export async function replyToNewMessages(rows: MessageRow[], services: ReplyServices, now = Date.now()) {
  const candidates = rows.filter((m) => m.direction === "in" && m.source === "live"
    && /^[1-9]\d{6,14}$/.test(m.contact_phone) && replyWindowOpen(m.sent_at, now));
  if (!candidates.length) return;
  const phone = await services.connectedNumber();
  const ownDigits = (phone.display_phone_number ?? "").replace(/\D/g, "");
  for (const m of candidates) {
    if (!phone.id || m.phone_number_id !== phone.id || m.contact_phone === ownDigits) continue;
    // Recheck the window at send time as a large delivery can take time.
    if (!replyWindowOpen(m.sent_at, Math.max(now, Date.now()))) continue;
    try {
      const result = await services.send({
        messaging_product: "whatsapp", to: m.contact_phone, type: "text",
        context: { message_id: m.wamid }, text: { body: CALL_REPLY },
      });
      const wamid = result.messages?.[0]?.id;
      if (!wamid) throw new Error("WhatsApp automatic reply returned no message id");
      await services.save({
        wamid, phone_number_id: phone.id, direction: "out", contact_phone: m.contact_phone,
        contact_name: m.contact_name, kind: "text", body: CALL_REPLY,
        sent_at: new Date().toISOString(), source: "live", raw: result,
      });
    } catch (error) {
      // Do not replay the incoming message or send a second reply on retries.
      services.failed(error);
    }
  }
}