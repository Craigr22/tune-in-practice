import { describe, expect, it } from "vitest";
import { blanks, fill, isPicturePath, templatePayload, templateShape, toWhatsAppNumber, type Template } from "../../supabase/functions/_shared/whatsappTemplates";
import { limitRecipients, recipientsFor, valueFor } from "@/lib/broadcast";
import { replyWindowOpen } from "../../supabase/functions/_shared/whatsappReply";
import type { Person } from "@/lib/people";

const template = (over: Partial<Template> = {}): Template => ({
  name: "class_reminder",
  language: "en",
  status: "APPROVED",
  components: [
    { type: "HEADER", format: "TEXT", text: "Hi {{1}}" },
    { type: "BODY", text: "Hello {{1}}, your {{2}} class is on {{3}}. See you, {{1}}!" },
  ],
  ...over,
});

const person = (over: Partial<Person> = {}): Person => ({
  key: "e:1", kind: "enquiry", name: "Asha Mehta", phone: "98201 23456", what: "Ukulele",
  category: null, kidAge: null, status: "new", followUpOn: null, lastContactAt: null,
  student: null, enquiry: { id: "1" } as any, ...over,
});

describe("recipient count", () => {
  it("sends only two recipients from a larger selection in list order", () => {
    expect(limitRecipients(["Asha", "Dev", "Rina"], 2)).toEqual(["Asha", "Dev"]);
  });
  it("does not exceed the selected people or the 1000-send limit", () => {
    expect(limitRecipients([1, 2], 10)).toEqual([1, 2]);
    expect(limitRecipients(Array.from({ length: 1200 }, (_, i) => i), 1100)).toHaveLength(1000);
  });
  it("rejects fractional and zero counts", () => {
    expect(limitRecipients([1, 2], 1.5)).toEqual([]);
    expect(limitRecipients([1, 2], 0)).toEqual([]);
  });
});

describe("WhatsApp reply window", () => {
  const now = Date.parse("2026-11-29T07:16:00Z");
  it("permits a reply only within 24 hours of an incoming message", () => {
    expect(replyWindowOpen("2026-11-28T07:16:01Z", now)).toBe(true);
    expect(replyWindowOpen("2026-11-28T07:16:00Z", now)).toBe(false);
  });
  it("rejects absent, invalid and future incoming times", () => {
    expect(replyWindowOpen(null, now)).toBe(false);
    expect(replyWindowOpen("invalid", now)).toBe(false);
    expect(replyWindowOpen("2026-11-29T08:16:00Z", now)).toBe(false);
  });
});

describe("templates", () => {
  it("finds each blank once, in order", () => {
    expect(blanks("{{2}} and {{1}} then {{2}}")).toEqual(["2", "1"]);
    expect(blanks("Hi {{ first_name }}")).toEqual(["first_name"]);
    expect(blanks(undefined)).toEqual([]);
  });

  it("reads a template's header and body blanks", () => {
    expect(templateShape(template())).toEqual({ headerVars: ["1"], bodyVars: ["1", "2", "3"], headerImage: false, headerMedia: null, unsupported: null });
  });

  it("sends a picture template, with the picture as its header", () => {
    const pictured = template({ components: [
      { type: "HEADER", format: "IMAGE", example: { header_handle: ["https://scontent.whatsapp.net/sample.jpg"] } },
      { type: "BODY", text: "Happy new year, {{1}}!" },
    ] });
    expect(templateShape(pictured)).toEqual({ headerVars: [], bodyVars: ["1"], headerImage: true, headerMedia: "image", unsupported: null });
    const link = "https://abc.supabase.co/storage/v1/object/sign/whatsapp_media/broadcasts/x.jpg?token=t";
    expect(templatePayload(pictured, { "1": "Asha" }, link).components).toEqual([
      { type: "header", parameters: [{ type: "image", image: { link } }] },
      { type: "body", parameters: [{ type: "text", text: "Asha" }] },
    ]);
  });

  it("never sends a picture template without its picture", () => {
    const pictured = template({ components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Hi" }] });
    expect(() => templatePayload(pictured, {})).toThrow(/needs a picture/);
    expect(() => templatePayload(pictured, {}, "")).toThrow(/needs a picture/);
  });

  it("signs only pictures the portal stored, by the names it gives them", () => {
    expect(isPicturePath("broadcasts/85ffe071-c1c2-49cc-bbd1-fe4f3ed69404.png")).toBe(true);
    expect(isPicturePath("broadcasts/85ffe071-c1c2-49cc-bbd1-fe4f3ed69404.jpg")).toBe(true);
    expect(isPicturePath("broadcasts/85ffe071-c1c2-49cc-bbd1-fe4f3ed69404.gif")).toBe(false);
    expect(isPicturePath("broadcasts/../class_photos/85ffe071-c1c2-49cc-bbd1-fe4f3ed69404.jpg")).toBe(false);
    expect(isPicturePath("85ffe071-c1c2-49cc-bbd1-fe4f3ed69404/photo.jpg")).toBe(false);
    expect(isPicturePath("broadcasts/85ffe071-c1c2-49cc-bbd1-fe4f3ed69404.jpg\n")).toBe(false);
    // Meta's sample picture for the template refuses Meta's own download.
    expect(isPicturePath("https://scontent.whatsapp.net/v/t61/sample.jpg")).toBe(false);
    expect(isPicturePath("")).toBe(false);
    expect(isPicturePath(null)).toBe(false);
  });

  it("sends a video or document template, with the file as its header", () => {
    const video = template({ components: [{ type: "HEADER", format: "VIDEO" }, { type: "BODY", text: "Hi" }] });
    const doc = template({ components: [{ type: "HEADER", format: "DOCUMENT" }, { type: "BODY", text: "Hi" }] });
    expect(templateShape(video)).toMatchObject({ headerMedia: "video", headerImage: false, unsupported: null });
    expect(templateShape(doc)).toMatchObject({ headerMedia: "document", unsupported: null });
    expect(templatePayload(video, {}, "https://x/v.mp4").components).toEqual([
      { type: "header", parameters: [{ type: "video", video: { link: "https://x/v.mp4" } }] },
    ]);
    expect(templatePayload(doc, {}, "https://x/d.pdf", "Fees 2027.pdf").components).toEqual([
      { type: "header", parameters: [{ type: "document", document: { link: "https://x/d.pdf", filename: "Fees 2027.pdf" } }] },
    ]);
    expect(() => templatePayload(video, {})).toThrow(/needs a video/);
    expect(() => templatePayload(doc, {})).toThrow(/needs a document/);
  });

  it("won't send templates that need more than text or a file", () => {
    expect(templateShape(template({ components: [{ type: "HEADER", format: "LOCATION" }, { type: "BODY", text: "Hi" }] })).unsupported)
      .toBe("It has a location header");
    expect(templateShape(template({ components: [{ type: "BODY", text: "Hi" }, { type: "BUTTONS", buttons: [{ type: "URL", url: "https://x.in/{{1}}" }] }] })).unsupported)
      .toMatch(/link button/);
    expect(templateShape(template({ components: [{ type: "BODY", text: "Hi" }, { type: "BUTTONS", buttons: [{ type: "URL", url: "https://x.in" }] }] })).unsupported)
      .toBeNull();
  });

  it("fills blanks for the preview", () => {
    expect(fill("Hello {{1}}, {{2}}", { "1": "Asha" })).toBe("Hello Asha, {{2}}");
  });

  it("builds what Meta expects, by position or by name", () => {
    expect(templatePayload(template(), { "1": "Asha", "2": "ukulele", "3": "Saturday" })).toEqual({
      name: "class_reminder",
      language: { code: "en" },
      components: [
        { type: "header", parameters: [{ type: "text", text: "Asha" }] },
        { type: "body", parameters: [{ type: "text", text: "Asha" }, { type: "text", text: "ukulele" }, { type: "text", text: "Saturday" }] },
      ],
    });
    const named = template({ parameter_format: "NAMED", components: [{ type: "BODY", text: "Hi {{first_name}}" }] });
    expect(templatePayload(named, { first_name: "Asha" }).components).toEqual([
      { type: "body", parameters: [{ type: "text", text: "Asha", parameter_name: "first_name" }] },
    ]);
    expect(templatePayload(template({ components: [{ type: "BODY", text: "No blanks" }] }), {})).toEqual({ name: "class_reminder", language: { code: "en" } });
  });
});

describe("toWhatsAppNumber", () => {
  it("adds India's code to a ten-digit mobile", () => {
    expect(toWhatsAppNumber("98201 23456")).toBe("919820123456");
    expect(toWhatsAppNumber("+91 98201-23456")).toBe("919820123456");
    expect(toWhatsAppNumber("09820123456")).toBe("919820123456");
    expect(toWhatsAppNumber("0091 98201 23456")).toBe("919820123456");
  });
  it("keeps other countries' numbers and refuses what can't be one", () => {
    expect(toWhatsAppNumber("+44 7700 900123")).toBe("447700900123");
    expect(toWhatsAppNumber("12345")).toBeNull();
    expect(toWhatsAppNumber("2212345678")).toBeNull(); // a Mumbai landline
    expect(toWhatsAppNumber(null)).toBeNull();
  });
});

describe("recipientsFor", () => {
  it("fills each person's blanks, falling back when they have nothing", () => {
    expect(valueFor(person(), { source: "first", text: "" })).toBe("Asha");
    expect(valueFor(person({ what: "", enquiry: { id: "1", course: null } as any }), { source: "what", text: "music" })).toBe("music");
    expect(valueFor(person({ student: { parent_name: "Rina Mehta" } as any }), { source: "parent", text: "" })).toBe("Rina Mehta");
    expect(valueFor(person(), { source: "fixed", text: "Saturday" })).toBe("Saturday");
    const student = person({
      kind: "student", what: "UK-SAT-10 · Ukulele", enquiry: null,
      student: { enrollments: [
        { status: "active", batches: { code: "UK-SAT-10", instruments: { name: "Ukulele" } } },
        { status: "left", batches: { code: "GT-1", instruments: { name: "Guitar" } } },
      ] } as any,
    });
    expect(valueFor(student, { source: "what", text: "" })).toBe("Ukulele");
  });

  it("skips people without a number and sends once per number", () => {
    const r = recipientsFor(
      [person({ enquiry: { id: "1", course: "Ukulele" } as any }), person({ key: "e:2", name: "Dev Mehta", enquiry: { id: "2" } as any, phone: "+919820123456" }), person({ key: "e:3", phone: null })],
      { "1": { source: "first", text: "" }, "2": { source: "what", text: "" } },
    );
    expect(r.recipients).toEqual([{ name: "Asha Mehta", phone: "98201 23456", student_id: null, enquiry_id: "1", values: { "1": "Asha", "2": "Ukulele" } }]);
    expect(r.shared).toBe(1);
    expect(r.noNumber).toHaveLength(1);
  });

  it("counts people a blank would be empty for", () => {
    const r = recipientsFor([person({ what: "", enquiry: { id: "1", course: null } as any })], { "1": { source: "what", text: "" } });
    expect(r.missing.get("1")).toBe(1);
  });
});
