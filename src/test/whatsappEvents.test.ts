import { describe, expect, it } from "vitest";
import { messageText, readWebhook, summarise } from "../../supabase/functions/_shared/whatsappEvents";

const BIZ = "919820000000";
const meta = { display_phone_number: BIZ, phone_number_id: "PNID" };
const hook = (field: string, value: Record<string, unknown>) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "WABA1", changes: [{ field, value: { messaging_product: "whatsapp", metadata: meta, ...value } }] }],
});

describe("readWebhook", () => {
  it("reads a message someone sent, with their WhatsApp name", () => {
    const news = readWebhook(hook("messages", {
      contacts: [{ wa_id: "919811112222", profile: { name: "Asha" } }],
      messages: [{ from: "919811112222", id: "wamid.1", timestamp: "1763800000", type: "text", text: { body: "Fees for ukulele?" } }],
    }));
    expect(news.messages).toEqual([expect.objectContaining({
      wamid: "wamid.1", direction: "in", contact_phone: "919811112222", contact_name: "Asha",
      body: "Fees for ukulele?", source: "live", phone_number_id: "PNID",
      sent_at: new Date(1763800000 * 1000).toISOString(),
    })]);
  });

  it("reads delivery reports without making messages of them", () => {
    const news = readWebhook(hook("messages", { statuses: [
      { id: "wamid.1", status: "delivered", timestamp: "1763800000", recipient_id: "919811112222" },
      { id: "wamid.2", status: "played", timestamp: "1763800000" },
    ] }));
    expect(news.messages).toEqual([]);
    expect(news.statuses).toEqual([
      { wamid: "wamid.1", status: "delivered", phone_number_id: "PNID", at: new Date(1763800000 * 1000).toISOString(), error_code: null, error: null },
      expect.objectContaining({ wamid: "wamid.2", status: "read" }),
    ]);
  });

  it("keeps why a message failed", () => {
    const { statuses } = readWebhook(hook("messages", { statuses: [{
      id: "wamid.3", status: "failed", timestamp: "1763800000",
      errors: [{ code: 131049, title: "Not delivered", message: "Not delivered", error_data: { details: "Healthy ecosystem engagement" } }],
    }] }));
    expect(statuses[0]).toMatchObject({ status: "failed", error_code: 131049, error: "Healthy ecosystem engagement" });
  });

  it("skips reports it can't place", () => {
    expect(readWebhook(hook("messages", { statuses: [
      { status: "sent", timestamp: "1763800000" }, { id: "w", status: "sent" }, { id: "w", status: "warning", timestamp: "1763800000" },
    ] })).statuses).toEqual([]);
  });

  it("reads a reply sent from the Business app as going out to the contact", () => {
    const news = readWebhook(hook("smb_message_echoes", {
      message_echoes: [{ from: BIZ, to: "919811112222", id: "wamid.2", timestamp: "1763800100", type: "text", text: { body: "₹750 a class" } }],
    }));
    expect(news.messages[0]).toMatchObject({ direction: "out", contact_phone: "919811112222", body: "₹750 a class" });
  });

  it("reads past chats in both directions, using the thread for the contact", () => {
    const news = readWebhook(hook("history", {
      history: [{ metadata: { phase: 0 }, threads: [{ id: "919833334444", messages: [
        { from: "919833334444", id: "h1", timestamp: "1700000000", type: "text", text: { body: "Hi" } },
        { from: BIZ, id: "h2", timestamp: "1700000100", type: "image", image: { caption: "Our room" } },
      ] }] }],
    }));
    expect(news.messages.map((m) => [m.direction, m.contact_phone, m.body, m.source])).toEqual([
      ["in", "919833334444", "Hi", "history"],
      ["out", "919833334444", "Our room", "history"],
    ]);
  });

  it("reads the phone's contacts and skips removed ones", () => {
    const news = readWebhook(hook("smb_app_state_sync", { state_sync: [
      { type: "contact", action: "add", contact: { full_name: "Ravi K", phone_number: "+91 98111 55555" } },
      { type: "contact", action: "remove", contact: { full_name: "Old", phone_number: "9811166666" } },
    ] }));
    expect(news.contacts).toEqual([{ phone_key: "9811155555", phone: "919811155555", name: "Ravi K" }]);
  });

  it("notes a disconnection against the business account", () => {
    expect(readWebhook(hook("account_update", { event: "PARTNER_REMOVED" })).disconnected).toEqual(["WABA1"]);
    expect(readWebhook(hook("account_update", { event: "VERIFIED_ACCOUNT" })).disconnected).toEqual([]);
  });

  it("survives junk", () => {
    expect(readWebhook(null)).toEqual({ messages: [], statuses: [], contacts: [], disconnected: [], fields: [], skipped: [] });
    expect(readWebhook({ entry: [{ changes: [{ field: "messages", value: { messages: [{ type: "text" }] } }] }] }).messages).toEqual([]);
  });
});

describe("summarise", () => {
  it("says what was kept without giving anything private away", () => {
    const line = summarise(readWebhook(hook("messages", {
      contacts: [{ wa_id: "919811112222", profile: { name: "Asha" } }],
      messages: [{ from: "919811112222", id: "wamid.secret", timestamp: "1763800000", type: "text", text: { body: "Private words" } }],
      statuses: [{ id: "wamid.out", status: "failed", timestamp: "1763800000", errors: [{ code: 131042, title: "Pay" }] }],
    })));
    expect(line).toBe("fields: messages=1; messages: in=1; reports: failed(131042)=1; skipped: none");
  });

  it("shows when a delivery was accepted but nothing in it could be kept", () => {
    const of = (field: string, value: Record<string, unknown>) => summarise(readWebhook(hook(field, value)));
    expect(of("messages", { messages: [{ from_user_id: "IN.1", id: "w", timestamp: "1763800000", type: "text", text: { body: "Hi" } }] }))
      .toMatch(/messages: none.*skipped: message without a phone number=1/);
    expect(of("messages", {})).toMatch(/skipped: no messages or reports inside=1/);
    expect(of("standby", { messages: [{}] })).toMatch(/^fields: standby=1; messages: none/);
  });
});

describe("messageText", () => {
  it("names a message that has no words", () => {
    expect(messageText({ type: "audio", audio: {} })).toBe("[audio]");
    expect(messageText({ type: "reaction", reaction: { emoji: "👍" } })).toBe("👍");
  });
});
