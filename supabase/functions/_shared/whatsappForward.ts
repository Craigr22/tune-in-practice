// Passing customers' WhatsApp messages on to one staff phone, and that
// phone's swiped replies back to the customer.
//
// Runs after every delivery the webhook accepts, including delivery reports:
// there is no job running on its own, so each delivery moves the queue on.
//
// What it does with the live incoming messages in a delivery:
//   - the linking code, from any phone: that phone becomes the destination
//   - from the destination, swiped onto a forwarded message: sent on to the
//     customer that message came from (text or a photo)
//   - from anyone else: queued to be passed on
// Then, if the destination has written to BAM within 24 hours, up to
// FORWARDS_AT_ONCE waiting messages are sent to it. If it hasn't, WhatsApp
// only allows a template, so the ALERT_TEMPLATE is sent at most once a day
// asking them to say hi.
//
// Everything it needs from outside comes in as `Relay`, so the portal's
// tests can check the rules without Deno, a database or WhatsApp.

import { replyWindowOpen } from "./whatsappReply.ts";

export const ALERT_TEMPLATE = "forward_waiting";
export const FORWARDS_AT_ONCE = 3;
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

export interface IncomingMessage {
  wamid: string;
  phone_number_id: string;
  direction: "in" | "out";
  contact_phone: string;
  contact_name: string | null;
  kind: string;
  body: string | null;
  sent_at: string;
  source: "live" | "history";
  raw: any;
}

export interface ForwardSettings {
  destination_phone: string | null;
  destination_name: string | null;
  link_code: string | null;
  link_code_expires_at: string | null;
  alert_sent_at: string | null;
}

export interface Forward {
  id: string;
  source_wamid: string;
  customer_phone: string;
  customer_name: string | null;
  kind: string;
  body: string | null;
  received_at: string;
}

export interface OutRow {
  wamid: string;
  phone_number_id: string;
  direction: "out";
  contact_phone: string;
  contact_name: string | null;
  kind: string;
  body: string | null;
  sent_at: string;
  source: "live";
}

export interface Relay {
  settings(): Promise<ForwardSettings | null>;
  /** Make this phone the destination and use up the code. */
  link(phone: string, name: string | null): Promise<void>;
  /** The destination wrote in, so a later wait may alert them again. */
  clearAlert(): Promise<void>;
  /** Add tasks; a message already queued is left alone. */
  queue(rows: Omit<Forward, "id">[]): Promise<void>;
  /** When this number last wrote to BAM, live. */
  lastIncomingFrom(phone: string): Promise<string | null>;
  /** Close expired tasks and take up to `limit` waiting ones, marked as being sent. */
  claim(limit: number): Promise<Forward[]>;
  waiting(): Promise<number>;
  finish(id: string, patch: { status: "sent" | "failed"; forward_wamid?: string; destination_phone?: string; error?: string }): Promise<void>;
  /** A task left as "being sent", with why its outcome isn't known. */
  unsure(id: string, error: string): Promise<void>;
  forwardBySentId(wamid: string): Promise<Forward | null>;
  /** True for the first caller with this reply; false if it was already taken. */
  claimReply(row: { reply_wamid: string; forward_id: string; customer_phone: string; kind: string; body: string | null }): Promise<boolean>;
  finishReply(replyWamid: string, patch: { status: "sent" | "failed"; sent_wamid?: string; error?: string }): Promise<void>;
  /** True for the one caller allowed to send the alert now. */
  claimAlert(olderThan: string, now: string): Promise<boolean>;
  /** The alert couldn't go; allow another try at this time. */
  setAlertAt(at: string): Promise<void>;
  /** Whether Meta has approved the alert template, and in which language. */
  alertLanguage(): Promise<string | null>;
  /** Send through the connector; the message id Meta gave it. */
  send(payload: Record<string, unknown>): Promise<string>;
  /** Keep a copy of what was sent, for the portal's chats. */
  saveOut(row: OutRow): Promise<void>;
  /** WhatsApp said no, as opposed to the request being cut off. */
  refused(e: unknown): boolean;
  log(message: string): void;
}

const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const key = (s: unknown) => digits(s).slice(-10);
const samePhone = (a: unknown, b: unknown) => key(a).length === 10 && key(a) === key(b);
const why = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

const THING: Record<string, string> = {
  image: "a photo", video: "a video", audio: "a voice message", document: "a document",
  sticker: "a sticker", location: "a location", contacts: "a contact card",
};

/** What the staff phone receives for one customer message. */
export function forwardText(f: Pick<Forward, "customer_name" | "customer_phone" | "kind" | "body">): string {
  const who = f.customer_name ? `*${f.customer_name}* · +${digits(f.customer_phone)}` : `+${digits(f.customer_phone)}`;
  if (f.kind === "text" || f.kind === "button" || f.kind === "interactive") return `${who}\n${f.body ?? ""}`.trim().slice(0, 4096);
  const thing = THING[f.kind] ?? "something that can't be shown here";
  const words = f.body && !/^\[.*\]$/.test(f.body) && f.kind !== "location" ? `\n${f.body}` : "";
  return `${who}${words}\n(Sent ${thing}. Open WhatsApp in the BAM portal to see it.)`.slice(0, 4096);
}

/** Whether a message carries the linking code that's currently on offer. */
export function isLinkCode(body: string | null, s: ForwardSettings | null, now: number): boolean {
  if (!s?.link_code || !s.link_code_expires_at || Date.parse(s.link_code_expires_at) <= now) return false;
  return digits(body) === s.link_code;
}

const textTo = (to: string, body: string) => ({ messaging_product: "whatsapp", to: digits(to), type: "text", text: { body } });

export async function relayForwards(messages: IncomingMessage[], r: Relay, now = Date.now(), phoneNumberId = messages[0]?.phone_number_id ?? ""): Promise<void> {
  let settings = await r.settings();
  if (!settings) return;
  const incoming = messages.filter((m) => m.direction === "in" && m.source === "live");
  const tell = async (to: string, body: string) => {
    try { await r.send(textTo(to, body)); } catch (e) { r.log(`a note to the linked phone didn't send: ${r.refused(e) ? "refused" : "unsure"}`); }
  };

  const queue: Omit<Forward, "id">[] = [];
  let destinationWrote = false;
  let unquoted = false;
  for (const m of incoming) {
    if (isLinkCode(m.body, settings, now)) {
      await r.link(m.contact_phone, m.contact_name);
      settings = { ...settings, destination_phone: m.contact_phone, destination_name: m.contact_name, link_code: null, link_code_expires_at: null, alert_sent_at: null };
      await tell(m.contact_phone, "This phone is now linked to BAM Academy of Music's WhatsApp. Messages people send BAM will arrive here. To answer one, swipe on it and reply. Send any message here once a day to keep them coming.");
      continue;
    }
    const destination = settings.destination_phone;
    if (!destination) continue;
    if (!samePhone(m.contact_phone, destination)) {
      if (m.kind !== "reaction") queue.push({ source_wamid: m.wamid, customer_phone: m.contact_phone, customer_name: m.contact_name, kind: m.kind, body: m.body, received_at: m.sent_at });
      continue;
    }

    destinationWrote = true;
    if (m.kind === "reaction") continue;
    const quoted = m.raw?.context?.id;
    if (!quoted) { unquoted = true; continue; }
    const forward = await r.forwardBySentId(String(quoted));
    if (!forward) {
      await tell(destination, "I couldn't tell which customer that reply is for. Swipe on the customer's own message and reply to that.");
      continue;
    }
    const name = forward.customer_name ?? `+${digits(forward.customer_phone)}`;
    const photo = m.kind === "image" && m.raw?.image?.id;
    if (m.kind !== "text" && !photo) {
      await tell(destination, `Only text and photos can be sent on from here, so that wasn't sent to ${name}. Use WhatsApp in the BAM portal for anything else.`);
      continue;
    }
    const caption = photo ? (m.raw?.image?.caption ?? null) : m.body;
    if (!await r.claimReply({ reply_wamid: m.wamid, forward_id: forward.id, customer_phone: forward.customer_phone, kind: m.kind, body: caption })) continue;
    if (!replyWindowOpen(await r.lastIncomingFrom(forward.customer_phone), now)) {
      await r.finishReply(m.wamid, { status: "failed", error: "More than 24 hours since the customer wrote" });
      await tell(destination, `It's been more than 24 hours since ${name} wrote, so WhatsApp won't deliver a reply. Send them a template from the BAM portal instead.`);
      continue;
    }
    try {
      const wamid = await r.send(photo
        ? { messaging_product: "whatsapp", to: digits(forward.customer_phone), type: "image", image: { id: String(m.raw.image.id), ...(caption ? { caption } : {}) } }
        : textTo(forward.customer_phone, m.body ?? ""));
      await r.finishReply(m.wamid, { status: "sent", sent_wamid: wamid });
      await r.saveOut({ wamid, phone_number_id: m.phone_number_id, direction: "out", contact_phone: digits(forward.customer_phone), contact_name: forward.customer_name, kind: photo ? "image" : "text", body: caption ?? (photo ? "[image]" : null), sent_at: new Date(now).toISOString(), source: "live" });
    } catch (e) {
      if (r.refused(e)) {
        await r.finishReply(m.wamid, { status: "failed", error: why(e) });
        await tell(destination, `That reply didn't reach ${name}. Please answer them from WhatsApp in the BAM portal.`);
      } else {
        // Left as "being sent": it may have gone, so it isn't tried again.
        r.log("a reply to a customer was interrupted; not repeated");
        await tell(destination, `I'm not sure that reply reached ${name}. Check their chat in the BAM portal before sending it again.`);
      }
    }
  }

  const destination = settings.destination_phone;
  if (!destination) return;
  if (queue.length) await r.queue(queue);
  if (destinationWrote) await r.clearAlert();

  if (replyWindowOpen(await r.lastIncomingFrom(destination), now)) {
    const tasks = await r.claim(FORWARDS_AT_ONCE);
    for (const f of tasks) {
      try {
        const body = forwardText(f);
        const wamid = await r.send(textTo(destination, body));
        await r.finish(f.id, { status: "sent", forward_wamid: wamid, destination_phone: digits(destination) });
        await r.saveOut({ wamid, phone_number_id: phoneNumberId, direction: "out", contact_phone: digits(destination), contact_name: settings.destination_name, kind: "text", body, sent_at: new Date(now).toISOString(), source: "live" });
      } catch (e) {
        if (r.refused(e)) await r.finish(f.id, { status: "failed", error: why(e) });
        else await r.unsure(f.id, "Interrupted while sending; not repeated in case it arrived");
      }
    }
    if (unquoted && !tasks.length) {
      await tell(destination, "You're connected. Messages people send BAM will arrive here for the next 24 hours. To answer one, swipe on it and reply.");
    }
    return;
  }

  // Past 24 hours WhatsApp only lets BAM send a template, and at most one a day.
  await r.claim(0);
  if (!await r.waiting()) return;
  const stamp = new Date(now).toISOString();
  if (!await r.claimAlert(new Date(now - DAY).toISOString(), stamp)) return;
  const retrySoon = new Date(now - DAY + HOUR).toISOString();
  const language = await r.alertLanguage();
  if (!language) { await r.setAlertAt(retrySoon); r.log("messages are waiting, but the alert template isn't approved yet"); return; }
  try {
    await r.send({ messaging_product: "whatsapp", to: digits(destination), type: "template", template: { name: ALERT_TEMPLATE, language: { code: language } } });
  } catch (e) {
    if (r.refused(e)) await r.setAlertAt(retrySoon);
    r.log(`the waiting-messages alert didn't send: ${r.refused(e) ? "refused" : "unsure"}`);
  }
}
