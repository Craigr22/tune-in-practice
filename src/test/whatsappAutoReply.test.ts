import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const load = () => import(/* @vite-ignore */ resolve(__dirname, "../../supabase/functions/_shared/whatsappAutoReply.ts"));
const incoming = (over: object = {}) => ({
  wamid: "incoming-1", phone_number_id: "bam-number", direction: "in", source: "live",
  contact_phone: "919820012345", contact_name: "Meera", kind: "text", body: "Hello",
  sent_at: new Date(Date.now() - 60_000).toISOString(), raw: {}, ...over,
});
const services = () => ({
  connectedNumber: vi.fn(async () => ({ id: "bam-number", display_phone_number: "+91 83696 46359" })),
  send: vi.fn(async () => ({ messages: [{ id: "reply-1" }] })),
  save: vi.fn(async () => {}), failed: vi.fn(),
});

describe("owner-approved automatic call reply", () => {
  it("replies to each new sender with the exact call instruction and saves the outgoing message", async () => {
    const { replyToNewMessages } = await load();
    const s = services();
    await replyToNewMessages([incoming(), incoming({ wamid: "incoming-2" })], s);
    expect(s.send).toHaveBeenCalledTimes(2);
    expect(s.send).toHaveBeenCalledWith({ messaging_product: "whatsapp", to: "919820012345", type: "text",
      context: { message_id: "incoming-1" }, text: { body: "Please call +91 87795 25250 for a reply." } });
    expect(s.save).toHaveBeenCalledWith(expect.objectContaining({ wamid: "reply-1", direction: "out",
      body: "Please call +91 87795 25250 for a reply.", contact_phone: "919820012345" }));
  });
  it("does not reply to history, outgoing echoes, invalid numbers or messages outside 24 hours", async () => {
    const { replyToNewMessages } = await load();
    const s = services();
    const now = Date.now();
    await replyToNewMessages([
      incoming({ source: "history" }), incoming({ direction: "out" }), incoming({ contact_phone: "123" }),
      incoming({ sent_at: new Date(now - 86_400_000).toISOString() }),
      incoming({ sent_at: new Date(now + 60_000).toISOString() }),
    ], s, now);
    expect(s.send).not.toHaveBeenCalled();
    expect(s.connectedNumber).not.toHaveBeenCalled();
  });
  it("never replies from another business number or to the business itself", async () => {
    const { replyToNewMessages } = await load();
    const s = services();
    await replyToNewMessages([incoming({ phone_number_id: "other" }), incoming({ contact_phone: "918369646359" })], s);
    expect(s.send).not.toHaveBeenCalled();
  });
  it("does not send again when a duplicate delivery inserts no new rows", async () => {
    const { replyToNewMessages } = await load();
    const s = services();
    await replyToNewMessages([incoming()], s);
    await replyToNewMessages([], s);
    expect(s.send).toHaveBeenCalledTimes(1);
  });
  it("records a send failure without interrupting replies to other incoming messages", async () => {
    const { replyToNewMessages } = await load();
    const s = services();
    s.send.mockRejectedValueOnce(new Error("WhatsApp [400]: rejected"));
    await replyToNewMessages([incoming(), incoming({ wamid: "incoming-2" })], s);
    expect(s.failed).toHaveBeenCalledTimes(1);
    expect(s.send).toHaveBeenCalledTimes(2);
    expect(s.save).toHaveBeenCalledTimes(1);
  });
});