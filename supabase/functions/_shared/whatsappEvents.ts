// What Meta's WhatsApp webhooks say, turned into rows for the portal.
//
// One webhook can carry several kinds of news, each under its own "field":
//   messages            someone messaged BAM, or news of a message BAM sent
//   smb_message_echoes  BAM replied from the WhatsApp Business app on the phone
//   history             the phone's past chats, sent once after connecting
//   smb_app_state_sync  the phone's contacts, sent once after connecting
//   account_update      the number was disconnected, among other things
//
// No imports, so the portal's tests can check it without Deno.

export interface MessageRow {
  wamid: string;
  phone_number_id: string;
  direction: "in" | "out";
  contact_phone: string;
  contact_name: string | null;
  kind: string;
  body: string | null;
  sent_at: string;
  source: "live" | "history";
  raw: unknown;
}

export interface ContactRow {
  phone_key: string;
  phone: string;
  name: string | null;
}

/** How far one of BAM's own messages has got. */
export interface StatusRow {
  wamid: string;
  status: "sent" | "delivered" | "read" | "failed";
  phone_number_id: string;
  at: string;
  error_code: number | null;
  error: string | null;
}

export interface WebhookNews {
  messages: MessageRow[];
  statuses: StatusRow[];
  contacts: ContactRow[];
  /** Business accounts (WABA ids) Meta says are no longer connected. */
  disconnected: string[];
  /** Every kind of news it carried, including kinds that aren't kept. */
  fields: string[];
  /** Messages and reports that were there but couldn't be read, and why. */
  skipped: string[];
}

/**
 * What a delivery held, for the function's log. Counts, kinds and Meta's
 * error codes only: never words, names, numbers or message references.
 */
export function summarise(news: WebhookNews): string {
  const tally = (xs: string[]) => {
    const n = new Map<string, number>();
    for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
    return [...n].map(([k, v]) => `${k}=${v}`).join(",") || "none";
  };
  return [
    `fields: ${tally(news.fields)}`,
    `messages: ${tally(news.messages.map((m) => m.direction))}`,
    `reports: ${tally(news.statuses.map((s) => (s.error_code ? `${s.status}(${s.error_code})` : s.status)))}`,
    `skipped: ${tally(news.skipped)}`,
  ].join("; ");
}

const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const key = (s: unknown) => {
  const d = digits(s);
  return d.length >= 10 ? d.slice(-10) : d || null;
};

/** The words of a message, or what kind of thing it was when there are none. */
export function messageText(m: any): string | null {
  const t = m?.type;
  if (t === "text") return m.text?.body ?? null;
  const media = m?.[t];
  if (media?.caption) return media.caption;
  if (t === "button") return m.button?.text ?? null;
  if (t === "interactive") return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null;
  if (t === "reaction") return m.reaction?.emoji ?? null;
  if (t === "location") return m.location?.name ?? "Location";
  return t ? `[${t}]` : null;
}

function toRow(
  m: any,
  opts: { phoneNumberId: string; business: string; source: MessageRow["source"]; names: Map<string, string>; contactHint?: string },
): MessageRow | null {
  if (!m?.id || !m?.timestamp) return null;
  // BAM's own number in "from" means BAM sent it.
  const out = !!opts.business && key(m.from) === key(opts.business);
  const contact = out ? (m.to ?? opts.contactHint) : (m.from ?? opts.contactHint);
  if (!contact) return null;
  return {
    wamid: m.id,
    phone_number_id: opts.phoneNumberId,
    direction: out ? "out" : "in",
    contact_phone: digits(contact),
    contact_name: opts.names.get(key(contact) ?? "") ?? null,
    kind: m.type ?? "unknown",
    body: messageText(m),
    sent_at: new Date(Number(m.timestamp) * 1000).toISOString(),
    source: opts.source,
    raw: m,
  };
}

function toStatus(s: any, phoneNumberId: string): StatusRow | null {
  // A voice message that has been played has been read.
  const status = s?.status === "played" ? "read" : s?.status;
  if (!s?.id || !Number(s.timestamp) || !["sent", "delivered", "read", "failed"].includes(status)) return null;
  const e = status === "failed" ? s.errors?.[0] : undefined;
  return {
    wamid: s.id,
    status,
    phone_number_id: phoneNumberId,
    at: new Date(Number(s.timestamp) * 1000).toISOString(),
    error_code: Number(e?.code) || null,
    error: e?.error_data?.details || e?.message || e?.title || null,
  };
}

export function readWebhook(payload: any): WebhookNews {
  const news: WebhookNews = { messages: [], statuses: [], contacts: [], disconnected: [], fields: [], skipped: [] };
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const field = change?.field;
      const v = change?.value ?? {};
      news.fields.push(String(field ?? "missing").slice(0, 40));
      const phoneNumberId = String(v.metadata?.phone_number_id ?? "");
      const business = String(v.metadata?.display_phone_number ?? "");

      const names = new Map<string, string>();
      for (const c of v.contacts ?? []) {
        const k = key(c?.wa_id);
        if (k && c?.profile?.name) names.set(k, c.profile.name);
      }

      if (field === "messages") {
        for (const m of v.messages ?? []) {
          const row = toRow(m, { phoneNumberId, business, source: "live", names });
          if (row) news.messages.push(row);
          // Meta leaves the number out for some people who use a username.
          else news.skipped.push(m?.id && m?.timestamp && !m.from ? "message without a phone number" : "incomplete message");
        }
        for (const s of v.statuses ?? []) {
          const row = toStatus(s, phoneNumberId);
          if (row) news.statuses.push(row);
          else news.skipped.push("unreadable report");
        }
        if (!v.messages?.length && !v.statuses?.length) news.skipped.push("no messages or reports inside");
      } else if (field === "smb_message_echoes") {
        for (const m of v.message_echoes ?? []) {
          const row = toRow({ ...m, from: m.from ?? business }, { phoneNumberId, business, source: "live", names });
          if (row) news.messages.push({ ...row, direction: "out" });
        }
      } else if (field === "history") {
        for (const chunk of v.history ?? []) {
          for (const thread of chunk?.threads ?? []) {
            for (const m of thread?.messages ?? []) {
              const row = toRow(m, { phoneNumberId, business, source: "history", names, contactHint: thread?.id });
              if (row) news.messages.push(row);
            }
          }
        }
      } else if (field === "smb_app_state_sync") {
        for (const s of v.state_sync ?? []) {
          const c = s?.contact;
          const k = key(c?.phone_number);
          if (s?.type !== "contact" || !k || s?.action === "remove") continue;
          news.contacts.push({ phone_key: k, phone: digits(c.phone_number), name: c.full_name || c.first_name || null });
        }
      } else if (field === "account_update") {
        const ev = String(v.event ?? "");
        // For WhatsApp, the entry's id is the business account's.
        if (/OFFBOARD|REMOVED|DISCONNECT/i.test(ev) && entry?.id) news.disconnected.push(String(entry.id));
      }
    }
  }
  return news;
}
