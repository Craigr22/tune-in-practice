/**
 * The Messages list: one row per person, with the people who've replied on
 * top. A broadcast sends hundreds of messages at once, so ordering by the
 * newest message of any kind would bury the replies under it.
 */
import type { WhatsAppMessage } from "@/hooks/useWhatsApp";

export interface Conversation {
  phone: string;
  name: string | null;
  /** Their newest message with BAM, either way. */
  latest: WhatsAppMessage;
  /** When they last wrote to BAM; null if they never have. */
  lastReplyAt: string | null;
  /** Their message is the newest: it's waiting for BAM. */
  awaiting: boolean;
}

/** Newest first, each message once (the inbox reads replies and everything else separately). */
export function newestFirst(messages: WhatsAppMessage[]): WhatsAppMessage[] {
  const seen = new Set<string>();
  return messages
    .filter((m) => !seen.has(m.id) && !!seen.add(m.id))
    .sort((a, b) => b.sent_at.localeCompare(a.sent_at));
}

/**
 * People who've written to BAM first, the newest reply on top; then everyone
 * else, by their newest message.
 */
export function conversationList(messages: WhatsAppMessage[]): Conversation[] {
  const byPhone = new Map<string, Conversation>();
  for (const m of newestFirst(messages)) {
    if (!m.contact_phone) continue;
    let c = byPhone.get(m.contact_phone);
    if (!c) {
      c = { phone: m.contact_phone, name: m.contact_name ?? null, latest: m, lastReplyAt: null, awaiting: m.direction === "in" };
      byPhone.set(m.contact_phone, c);
    }
    if (!c.name && m.contact_name) c.name = m.contact_name;
    if (m.direction === "in" && !c.lastReplyAt) c.lastReplyAt = m.sent_at;
  }
  return [...byPhone.values()].sort((a, b) => {
    if (!!a.lastReplyAt !== !!b.lastReplyAt) return a.lastReplyAt ? -1 : 1;
    return (b.lastReplyAt ?? b.latest.sent_at).localeCompare(a.lastReplyAt ?? a.latest.sent_at);
  });
}
