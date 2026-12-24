import { describe, expect, it } from "vitest";
import { conversationList, newestFirst } from "@/lib/whatsappConversations";
import type { WhatsAppMessage } from "@/hooks/useWhatsApp";

let n = 0;
const msg = (phone: string, direction: "in" | "out", sent_at: string, over: Partial<WhatsAppMessage> = {}): WhatsAppMessage => ({
  id: `m${++n}`, wamid: `w${n}`, direction, kind: "text", body: "hi", sent_at, source: "live", contact_phone: phone, contact_name: null, ...over,
});

describe("the Messages list", () => {
  it("puts people who replied on top, newest reply first, even under a bigger broadcast", () => {
    const list = conversationList([
      // A broadcast this evening to two people who haven't answered.
      msg("911", "out", "2027-01-02T18:00:00Z", { kind: "template" }),
      msg("912", "out", "2027-01-02T18:00:01Z", { kind: "template" }),
      // Two people who wrote back earlier.
      msg("913", "in", "2027-01-02T09:00:00Z", { contact_name: "Asha" }),
      msg("914", "out", "2027-01-01T08:00:00Z"),
      msg("914", "in", "2027-01-02T11:00:00Z"),
    ]);
    expect(list.map((c) => c.phone)).toEqual(["914", "913", "912", "911"]);
    expect(list.find((c) => c.phone === "913")).toMatchObject({ name: "Asha", awaiting: true, lastReplyAt: "2027-01-02T09:00:00Z" });
    expect(list.find((c) => c.phone === "911")).toMatchObject({ awaiting: false, lastReplyAt: null });
  });

  it("stops waiting once BAM has answered, but keeps them with the people who replied", () => {
    const [c] = conversationList([
      msg("915", "in", "2027-01-02T09:00:00Z"),
      msg("915", "out", "2027-01-02T09:05:00Z", { body: "See you Sunday" }),
    ]);
    expect(c).toMatchObject({ awaiting: false, lastReplyAt: "2027-01-02T09:00:00Z" });
    expect(c.latest.body).toBe("See you Sunday");
  });

  it("counts a message read twice only once", () => {
    const m = msg("916", "in", "2027-01-02T09:00:00Z");
    expect(newestFirst([m, m, msg("916", "out", "2027-01-02T10:00:00Z")]).map((x) => x.direction)).toEqual(["out", "in"]);
  });
});
