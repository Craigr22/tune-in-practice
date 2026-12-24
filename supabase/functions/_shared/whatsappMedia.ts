// What the portal can send on WhatsApp besides words: pictures, videos,
// voice notes and other audio, and documents.
//
// The portal stores each file in the private whatsapp_media bucket and gives
// Meta a signed link to it. Meta's own limits decide what's allowed; the
// bucket is set to the same list (20261224180000_whatsapp_media_kinds.sql).
//
// No imports, so the portal's tests can check it without Deno.

export type MediaKind = "image" | "video" | "audio" | "document";

const MB = 1024 * 1024;

/** Per kind: the file types Meta takes (with the name ending the portal gives each), and the largest size. */
export const MEDIA: Record<MediaKind, { types: Record<string, string>; maxBytes: number; label: string }> = {
  image: { types: { "image/jpeg": "jpg", "image/png": "png" }, maxBytes: 5 * MB, label: "picture" },
  video: { types: { "video/mp4": "mp4", "video/3gpp": "3gp" }, maxBytes: 16 * MB, label: "video" },
  audio: {
    types: { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/amr": "amr" },
    maxBytes: 16 * MB,
    label: "audio",
  },
  document: {
    types: {
      "application/pdf": "pdf",
      "application/msword": "doc",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
      "application/vnd.ms-excel": "xls",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
      "application/vnd.ms-powerpoint": "ppt",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
      "text/plain": "txt",
    },
    // Meta takes documents up to 100 MB; the bucket keeps everything to 16 MB.
    maxBytes: 16 * MB,
    label: "document",
  },
};

export const MEDIA_KINDS = Object.keys(MEDIA) as MediaKind[];

/** Every file type the portal can send, for a file picker's accept list. */
export const ALL_MEDIA_TYPES = MEDIA_KINDS.flatMap((k) => Object.keys(MEDIA[k].types));

/** Which kind a file type is, or null when WhatsApp won't take it. */
export function mediaKindOfType(type: string | null | undefined): MediaKind | null {
  const t = String(type ?? "").split(";")[0].trim().toLowerCase();
  return MEDIA_KINDS.find((k) => t in MEDIA[k].types) ?? null;
}

const ENDINGS: Record<string, MediaKind> = Object.fromEntries(
  MEDIA_KINDS.flatMap((k) => Object.values(MEDIA[k].types).map((e) => [e, k])),
);

/** Which kind a stored file is, from the name the portal gave it. */
export function mediaKindOfPath(path: string | null | undefined): MediaKind | null {
  const ending = /\.([a-z0-9]+)$/.exec(String(path ?? ""))?.[1];
  return ending ? ENDINGS[ending] ?? null : null;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^(broadcasts|replies)/${UUID}\\.(${Object.keys(ENDINGS).join("|")})$`);

/**
 * Whether a name is one the portal gave a stored file: "broadcasts/" or
 * "replies/", a random id, then an ending WhatsApp takes. The send function
 * signs only these, so a caller can't have it hand Meta a link to anything
 * else in storage.
 */
export function isMediaPath(path: string | null | undefined): boolean {
  return PATH.test(String(path ?? ""));
}

/** Why a file can't be sent, or null when it can. */
export function mediaFileProblem(file: { type: string; size: number }): string | null {
  const kind = mediaKindOfType(file.type);
  if (!kind) return "WhatsApp can't send that kind of file. Send a picture (JPEG or PNG), a video (MP4), audio, or a PDF, Word, Excel or PowerPoint file";
  if (file.size > MEDIA[kind].maxBytes) return `A ${MEDIA[kind].label} must be ${MEDIA[kind].maxBytes / MB} MB or smaller`;
  return null;
}

/** A document's name as the recipient sees it: no folders, at most 240 characters. */
export function documentName(name: string | null | undefined): string | null {
  const base = String(name ?? "").split(/[\\/]/).pop()?.trim() ?? "";
  return base ? base.slice(0, 240) : null;
}

/**
 * The media part of a message, for a reply or a template header. Audio
 * can't carry a caption, and only a document has a file name.
 */
export function mediaObject(kind: MediaKind, link: string, caption?: string | null, filename?: string | null) {
  return {
    link,
    ...(caption && kind !== "audio" ? { caption } : {}),
    ...(kind === "document" && documentName(filename) ? { filename: documentName(filename) } : {}),
  };
}
