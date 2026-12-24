import { describe, expect, it } from "vitest";
import {
  ALERT_TEMPLATE, forwardText, relayForwards, type Forward, type ForwardSettings, type IncomingMessage, type Relay,
} from "../../supabase/functions/_shared/whatsappForward";

const NOW = Date.parse("2027-01-05T10:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const STAFF = "918779525250";
const ASHA = "919811112222";

const msg = (over: Partial<IncomingMessage> = {}): IncomingMessage => ({
  wamid: "wamid.in1", phone_number_id: "PNID", direction: "in", contact_phone: ASHA, contact_name: "Asha",
  kind: "text", body: "Fees for ukulele?", sent_at: ago(0), source: "live", raw: {}, ...over,
});

/** A stand-in for the database and WhatsApp, remembering what was asked of it. */
function world(start: Partial<ForwardSettings> = {}, opts: { lastWrote?: Record<string, string>; approved?: boolean; sendFails?: "refused" | "cut" } = {}) {
  const settings: ForwardSettings = { destination_phone: STAFF, destination_name: "Nisha", link_code: null, link_code_expires_at: null, alert_sent_at: null, ...start };
  const tasks: (Forward & { status: string; forward_wamid?: string; error?: string })[] = [];
  const replies = new Map<string, { status: string; forward_id: string }>();
  const sent: any[] = [];
  const lastWrote = { ...(opts.lastWrote ?? {}) };
  class Refused extends Error {}
  const relay: Relay = {
    settings: async () => settings,
    link: async (phone, name) => { Object.assign(settings, { destination_phone: phone, destination_name: name, link_code: null, link_code_expires_at: null }); },
    clearAlert: async () => { settings.alert_sent_at = null; },
    queue: async (rows) => { for (const r of rows) if (!tasks.some((t) => t.source_wamid === r.source_wamid)) tasks.push({ ...r, id: `f${tasks.length + 1}`, status: "waiting" }); },
    lastIncomingFrom: async (phone) => lastWrote[phone] ?? null,
    claim: async (limit) => {
      for (const t of tasks) if (t.status === "waiting" && Date.parse(t.received_at) < NOW - 24 * 60 * 60_000) t.status = "expired";
      const take = tasks.filter((t) => t.status === "waiting").slice(0, limit);
      take.forEach((t) => { t.status = "sending"; });
      return take;
    },
    waiting: async () => tasks.filter((t) => t.status === "waiting").length,
    finish: async (id, patch) => { Object.assign(tasks.find((t) => t.id === id)!, patch); },
    unsure: async (id, error) => { tasks.find((t) => t.id === id)!.error = error; },
    forwardBySentId: async (wamid) => tasks.find((t) => t.forward_wamid === wamid) ?? null,
    claimReply: async (row) => { if (replies.has(row.reply_wamid)) return false; replies.set(row.reply_wamid, { status: "sending", forward_id: row.forward_id }); return true; },
    finishReply: async (id, patch) => { replies.get(id)!.status = patch.status; },
    claimAlert: async (olderThan, now) => {
      if (settings.alert_sent_at && settings.alert_sent_at >= olderThan) return false;
      settings.alert_sent_at = now; return true;
    },
    setAlertAt: async (at) => { settings.alert_sent_at = at; },
    alertLanguage: async () => (opts.approved === false ? null : "en"),
    send: async (payload) => {
      if (opts.sendFails === "refused") throw new Refused("WhatsApp [400]: no");
      if (opts.sendFails === "cut") throw new Error("network");
      sent.push(payload);
      return `wamid.out${sent.length}`;
    },
    saveOut: async () => {},
    refused: (e) => e instanceof Refused,
    log: () => {},
  };
  return { relay, settings, tasks, replies, sent, lastWrote };
}

describe("passing customers' messages on", () => {
  it("sends a customer's message to the linked phone with their name and number", async () => {
    const w = world({}, { lastWrote: { [STAFF]: ago(60) } });
    await relayForwards([msg()], w.relay, NOW);
    expect(w.sent).toEqual([{ messaging_product: "whatsapp", to: STAFF, type: "text", text: { body: "*Asha* · +919811112222\nFees for ukulele?" } }]);
    expect(w.tasks[0]).toMatchObject({ status: "sent", forward_wamid: "wamid.out1" });
  });

  it("passes nothing on when no phone is linked", async () => {
    const w = world({ destination_phone: null });
    await relayForwards([msg()], w.relay, NOW);
    expect(w.sent).toEqual([]);
    expect(w.tasks).toEqual([]);
  });

  it("never passes on past chats, BAM's own messages or the linked phone's messages", async () => {
    const w = world({}, { lastWrote: { [STAFF]: ago(60) } });
    await relayForwards([
      msg({ wamid: "a", source: "history" }),
      msg({ wamid: "b", direction: "out" }),
      msg({ wamid: "c", contact_phone: STAFF, body: "hello" }),
    ], w.relay, NOW);
    expect(w.tasks).toEqual([]);
  });

  it("queues the same message once even if it is delivered twice", async () => {
    const w = world({}, { lastWrote: { [STAFF]: ago(60) } });
    await relayForwards([msg()], w.relay, NOW);
    await relayForwards([msg()], w.relay, NOW);
    expect(w.tasks).toHaveLength(1);
    expect(w.sent).toHaveLength(1);
  });

  it("sends at most three per delivery, oldest first, and the rest on the next", async () => {
    const w = world({}, { lastWrote: { [STAFF]: ago(60) } });
    const five = [1, 2, 3, 4, 5].map((n) => msg({ wamid: `m${n}`, body: `message ${n}`, sent_at: ago(10 - n) }));
    await relayForwards(five, w.relay, NOW);
    expect(w.sent.map((p) => p.text.body.split("\n")[1])).toEqual(["message 1", "message 2", "message 3"]);
    await relayForwards([], w.relay, NOW);
    expect(w.sent).toHaveLength(5);
  });

  it("says a photo arrived instead of sending it", () => {
    expect(forwardText({ customer_name: "Asha", customer_phone: ASHA, kind: "image", body: "[image]" }))
      .toBe("*Asha* · +919811112222\n(Sent a photo. Open WhatsApp in the BAM portal to see it.)");
  });

  it("does not repeat a send that was interrupted, and marks a refused one failed", async () => {
    const cut = world({}, { lastWrote: { [STAFF]: ago(60) }, sendFails: "cut" });
    await relayForwards([msg()], cut.relay, NOW);
    await relayForwards([], cut.relay, NOW);
    expect(cut.tasks[0]).toMatchObject({ status: "sending", error: expect.stringContaining("not repeated") });

    const refused = world({}, { lastWrote: { [STAFF]: ago(60) }, sendFails: "refused" });
    await relayForwards([msg()], refused.relay, NOW);
    expect(refused.tasks[0].status).toBe("failed");
  });
});

describe("when the linked phone hasn't written for 24 hours", () => {
  it("keeps the message waiting and sends the say-hi alert once, not for every message", async () => {
    const w = world({}, { lastWrote: { [STAFF]: ago(25 * 60) } });
    await relayForwards([msg()], w.relay, NOW);
    await relayForwards([msg({ wamid: "wamid.in2" })], w.relay, NOW);
    expect(w.sent).toEqual([{ messaging_product: "whatsapp", to: STAFF, type: "template", template: { name: ALERT_TEMPLATE, language: { code: "en" } } }]);
    expect(w.tasks.map((t) => t.status)).toEqual(["waiting", "waiting"]);
  });

  it("sends nothing while the alert template isn't approved", async () => {
    const w = world({}, { approved: false });
    await relayForwards([msg()], w.relay, NOW);
    expect(w.sent).toEqual([]);
    expect(w.tasks[0].status).toBe("waiting");
  });

  it("sends what was waiting as soon as the phone says hi", async () => {
    const w = world();
    await relayForwards([msg()], w.relay, NOW);
    w.lastWrote[STAFF] = ago(0);
    await relayForwards([msg({ wamid: "hi", contact_phone: STAFF, contact_name: "Nisha", body: "Hi" })], w.relay, NOW);
    expect(w.sent.at(-1).text.body).toContain("Fees for ukulele?");
    expect(w.settings.alert_sent_at).toBeNull();
  });

  it("gives up on a message that has waited more than a day", async () => {
    const w = world({}, { lastWrote: { [STAFF]: ago(60) } });
    await w.relay.queue([{ source_wamid: "old", customer_phone: ASHA, customer_name: "Asha", kind: "text", body: "old", received_at: ago(25 * 60) }]);
    await relayForwards([], w.relay, NOW);
    expect(w.tasks[0].status).toBe("expired");
    expect(w.sent).toEqual([]);
  });
});

describe("linking a phone", () => {
  it("links whoever sends the current code, and uses the code up", async () => {
    const w = world({ destination_phone: null, link_code: "482913", link_code_expires_at: new Date(NOW + 60_000).toISOString() });
    await relayForwards([msg({ contact_phone: STAFF, contact_name: "Nisha", body: "482913" })], w.relay, NOW);
    expect(w.settings).toMatchObject({ destination_phone: STAFF, link_code: null });
    expect(w.sent[0].to).toBe(STAFF);
  });

  it("ignores an expired or wrong code", async () => {
    const expired = world({ destination_phone: null, link_code: "482913", link_code_expires_at: new Date(NOW - 1).toISOString() });
    await relayForwards([msg({ contact_phone: STAFF, body: "482913" })], expired.relay, NOW);
    expect(expired.settings.destination_phone).toBeNull();

    const wrong = world({ destination_phone: null, link_code: "482913", link_code_expires_at: new Date(NOW + 60_000).toISOString() });
    await relayForwards([msg({ contact_phone: STAFF, body: "482914" })], wrong.relay, NOW);
    expect(wrong.settings.destination_phone).toBeNull();
  });
});

describe("the linked phone's swiped replies", () => {
  const forwarded = async () => {
    const w = world({}, { lastWrote: { [STAFF]: ago(60), [ASHA]: ago(5) } });
    await relayForwards([msg()], w.relay, NOW);
    w.sent.length = 0;
    return w;
  };
  const reply = (over: Partial<IncomingMessage> = {}) => msg({
    wamid: "wamid.reply", contact_phone: STAFF, contact_name: "Nisha", body: "₹3,000 a month",
    raw: { context: { id: "wamid.out1" } }, ...over,
  });

  it("go to the customer whose message was swiped, once", async () => {
    const w = await forwarded();
    await relayForwards([reply()], w.relay, NOW);
    await relayForwards([reply()], w.relay, NOW);
    expect(w.sent).toEqual([{ messaging_product: "whatsapp", to: ASHA, type: "text", text: { body: "₹3,000 a month" } }]);
    expect(w.replies.get("wamid.reply")?.status).toBe("sent");
  });

  it("send a photo on with its caption", async () => {
    const w = await forwarded();
    await relayForwards([reply({ kind: "image", body: "Timetable", raw: { context: { id: "wamid.out1" }, image: { id: "MEDIA1", caption: "Timetable" } } })], w.relay, NOW);
    expect(w.sent).toEqual([{ messaging_product: "whatsapp", to: ASHA, type: "image", image: { id: "MEDIA1", caption: "Timetable" } }]);
  });

  it("aren't sent to anyone when the swiped message isn't a customer's", async () => {
    const w = await forwarded();
    await relayForwards([reply({ raw: { context: { id: "wamid.something-else" } } })], w.relay, NOW);
    expect(w.sent.map((p) => p.to)).toEqual([STAFF]);
  });

  it("aren't sent once the customer's 24 hours are up; the phone is told instead", async () => {
    const w = await forwarded();
    w.lastWrote[ASHA] = ago(25 * 60);
    await relayForwards([reply()], w.relay, NOW);
    expect(w.sent.map((p) => p.to)).toEqual([STAFF]);
    expect(w.replies.get("wamid.reply")?.status).toBe("failed");
  });
});
