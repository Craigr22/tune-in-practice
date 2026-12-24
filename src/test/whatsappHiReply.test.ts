import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const load = () => import(/* @vite-ignore */ resolve(__dirname, "../../supabase/functions/_shared/whatsappHiReply.ts"));
const STAFF = "918779525250";
const incoming = (over: object = {}) => ({
  wamid: "incoming-1", phone_number_id: "bam-number", direction: "in", source: "live",
  contact_phone: "919820012345", contact_name: "Meera", kind: "text", body: "Hi",
  sent_at: new Date(Date.now() - 60_000).toISOString(), raw: {}, ...over,
});
const services = () => ({
  connectedNumber: vi.fn(async () => ({ id: "bam-number", display_phone_number: "+91 83696 46359" })),
  forwardingDestination: vi.fn(async () => STAFF),
  send: vi.fn(async () => ({ messages: [{ id: "reply-1" }] })),
  save: vi.fn(async () => {}), failed: vi.fn(),
});

describe("owner-approved WhatsApp Hi greeting", () => {
  it("replies to a new Hi with the exact greeting and saves the outgoing message", async () => {
    const { replyToNewHiMessages, HI_REPLY } = await load();
    const s = services();
    await replyToNewHiMessages([incoming()], s);
    expect(s.send).toHaveBeenCalledWith({ messaging_product: "whatsapp", to: "919820012345", type: "text",
      context: { message_id: "incoming-1" }, text: { body: HI_REPLY } });
    expect(HI_REPLY).toBe(`Hi! Thanks for reaching out to BAM 🎶\n\nYou can find our courses, class timings and fees at bamacademyofmusic.com.\n\nLorna from the BAM team will get in touch with you shortly to answer any questions and help you get started. We look forward to having you learn with us!`);
    expect(s.save).toHaveBeenCalledWith(expect.objectContaining({ wamid: "reply-1", direction: "out",
      body: HI_REPLY, contact_phone: "919820012345" }));
  });

  it("also replies to the exact class-enquiry message, including its trailing newline", async () => {
    const { replyToNewHiMessages, HI_REPLY } = await load();
    const s = services();
    await replyToNewHiMessages([incoming({ body: "Hi BAM! I'd like to know more about classes.\n" })], s);
    expect(s.send).toHaveBeenCalledWith(expect.objectContaining({ text: { body: HI_REPLY } }));
  });

  it("accepts case and surrounding spaces, but not other words or media", async () => {
    const { replyToNewHiMessages } = await load();
    const s = services();
    await replyToNewHiMessages([
      incoming({ wamid: "one", body: " hi  " }),
      incoming({ wamid: "two", body: "Hi there" }),
      incoming({ wamid: "three", body: "Hello" }),
      incoming({ wamid: "four", kind: "image", body: "Hi" }),
    ], s);
    expect(s.send).toHaveBeenCalledTimes(1);
    expect(s.send).toHaveBeenCalledWith(expect.objectContaining({ context: { message_id: "one" } }));
  });

  it("does not reply to history, echoes, invalid numbers or messages outside 24 hours", async () => {
    const { replyToNewHiMessages } = await load();
    const s = services();
    const now = Date.now();
    await replyToNewHiMessages([
      incoming({ source: "history" }), incoming({ direction: "out" }), incoming({ contact_phone: "123" }),
      incoming({ sent_at: new Date(now - 86_400_000).toISOString() }),
      incoming({ sent_at: new Date(now + 60_000).toISOString() }),
    ], s, now);
    expect(s.send).not.toHaveBeenCalled();
    expect(s.connectedNumber).not.toHaveBeenCalled();
    expect(s.forwardingDestination).not.toHaveBeenCalled();
  });

  it("never greets the linked staff phone, another business number or BAM itself", async () => {
    const { replyToNewHiMessages } = await load();
    const s = services();
    await replyToNewHiMessages([
      incoming({ wamid: "staff", contact_phone: STAFF }),
      incoming({ wamid: "other", phone_number_id: "other" }),
      incoming({ wamid: "own", contact_phone: "918369646359" }),
    ], s);
    expect(s.send).not.toHaveBeenCalled();
  });

  it("does not send again when a duplicate delivery inserts no new rows", async () => {
    const { replyToNewHiMessages } = await load();
    const s = services();
    await replyToNewHiMessages([incoming()], s);
    await replyToNewHiMessages([], s);
    expect(s.send).toHaveBeenCalledTimes(1);
  });

  it("records a send failure without interrupting other greetings", async () => {
    const { replyToNewHiMessages } = await load();
    const s = services();
    s.send.mockRejectedValueOnce(new Error("WhatsApp [400]: rejected"));
    await replyToNewHiMessages([incoming(), incoming({ wamid: "incoming-2" })], s);
    expect(s.failed).toHaveBeenCalledTimes(1);
    expect(s.send).toHaveBeenCalledTimes(2);
    expect(s.save).toHaveBeenCalledTimes(1);
  });
});
