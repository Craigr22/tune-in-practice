import { describe, expect, it } from "vitest";
import {
  ALL_MEDIA_TYPES, documentName, isMediaPath, mediaFileProblem, mediaKindOfPath, mediaKindOfType, mediaObject,
} from "../../supabase/functions/_shared/whatsappMedia";

const ID = "85ffe071-c1c2-49cc-bbd1-fe4f3ed69404";
const MB = 1024 * 1024;

describe("files sent on WhatsApp", () => {
  it("knows each kind WhatsApp takes, by file type and by stored name", () => {
    expect(mediaKindOfType("image/png")).toBe("image");
    expect(mediaKindOfType("video/mp4")).toBe("video");
    expect(mediaKindOfType("audio/ogg; codecs=opus")).toBe("audio");
    expect(mediaKindOfType("application/pdf")).toBe("document");
    expect(mediaKindOfType("image/gif")).toBeNull();
    expect(mediaKindOfPath(`replies/${ID}.mp4`)).toBe("video");
    expect(mediaKindOfPath(`broadcasts/${ID}.jpg`)).toBe("image");
    expect(mediaKindOfPath(`replies/${ID}.docx`)).toBe("document");
    expect(mediaKindOfPath(`replies/${ID}.exe`)).toBeNull();
    expect(ALL_MEDIA_TYPES).toContain("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });

  it("signs only files the portal stored, by the names it gives them", () => {
    expect(isMediaPath(`replies/${ID}.pdf`)).toBe(true);
    expect(isMediaPath(`broadcasts/${ID}.mp4`)).toBe(true);
    expect(isMediaPath(`class_photos/${ID}.jpg`)).toBe(false);
    expect(isMediaPath(`replies/../broadcasts/${ID}.jpg`)).toBe(false);
    expect(isMediaPath(`replies/${ID}.html`)).toBe(false);
    expect(isMediaPath(`replies/${ID}.pdf\n`)).toBe(false);
    expect(isMediaPath(null)).toBe(false);
  });

  it("refuses files WhatsApp won't take, in plain words", () => {
    expect(mediaFileProblem({ type: "image/jpeg", size: 4 * MB })).toBeNull();
    expect(mediaFileProblem({ type: "image/jpeg", size: 6 * MB })).toBe("A picture must be 5 MB or smaller");
    expect(mediaFileProblem({ type: "video/mp4", size: 17 * MB })).toBe("A video must be 16 MB or smaller");
    expect(mediaFileProblem({ type: "application/zip", size: 1 })).toMatch(/can't send that kind of file/);
  });

  it("builds the file part of a message the way Meta expects", () => {
    expect(mediaObject("image", "https://x/a.jpg", "Our new room")).toEqual({ link: "https://x/a.jpg", caption: "Our new room" });
    expect(mediaObject("audio", "https://x/a.ogg", "ignored")).toEqual({ link: "https://x/a.ogg" });
    expect(mediaObject("document", "https://x/a.pdf", "", "C:\\fakepath\\Timetable.pdf")).toEqual({ link: "https://x/a.pdf", filename: "Timetable.pdf" });
    expect(mediaObject("video", "https://x/a.mp4", null, "clip.mp4")).toEqual({ link: "https://x/a.mp4" });
    expect(documentName("   ")).toBeNull();
  });
});
