// WhatsApp templates: what blanks one has, and the message that fills them.
//
// A template is approved by Meta with blanks in it, written {{1}}, {{2}}…
// or by name, {{first_name}}. Sending one means naming the template and
// giving a value for every blank. Text, picture, video and document headers
// and the body are supported; a picture, video or document header needs the
// file itself with every send, at a link Meta can fetch (see whatsappMedia.ts).
// A location header, or a link button with a blank in it, isn't sent from here.
//
// No imports, so the portal's tests can check it without Deno.

export interface TemplateComponent {
  type: string;
  format?: string;
  text?: string;
  buttons?: { type: string; text?: string; url?: string }[];
  /** Meta's copy of what the template was approved with; its picture link is for review only, never for sending. */
  example?: { header_handle?: string[] };
}

export interface Template {
  name: string;
  language: string;
  status: string;
  category?: string;
  parameter_format?: string;
  components: TemplateComponent[];
}

export interface TemplateShape {
  headerVars: string[];
  bodyVars: string[];
  /** It has a picture header, so every send needs a picture. */
  headerImage: boolean;
  /** The kind of file its header needs with every send, if any. */
  headerMedia: "image" | "video" | "document" | null;
  /** Why it can't be sent from here, when it can't. */
  unsupported: string | null;
}

/** The blanks in a piece of template text, in order, each once. */
/** Header formats that carry a file, and the kind of file each takes. */
const HEADER_MEDIA: Record<string, "image" | "video" | "document"> = { IMAGE: "image", VIDEO: "video", DOCUMENT: "document" };

export function blanks(text: string | undefined): string[] {
  const seen: string[] = [];
  for (const m of (text ?? "").matchAll(/\{\{\s*([\w]+)\s*\}\}/g)) {
    if (!seen.includes(m[1])) seen.push(m[1]);
  }
  return seen;
}

export function templateShape(t: Template): TemplateShape {
  const header = t.components.find((c) => c.type === "HEADER");
  const body = t.components.find((c) => c.type === "BODY");
  const buttons = t.components.find((c) => c.type === "BUTTONS");
  let unsupported: string | null = null;
  const headerMedia = HEADER_MEDIA[header?.format ?? ""] ?? null;
  if (header && header.format && header.format !== "TEXT" && !headerMedia) {
    unsupported = `It has a ${header.format.toLowerCase()} header`;
  } else if (buttons?.buttons?.some((b) => b.type === "URL" && blanks(b.url).length)) {
    unsupported = "Its link button has a blank in it";
  } else if (buttons?.buttons?.some((b) => b.type === "COPY_CODE" || b.type === "OTP" || b.type === "FLOW" || b.type === "CATALOG" || b.type === "MPM")) {
    unsupported = "It has a special button";
  }
  return {
    headerVars: header?.format === "TEXT" || (header && !header.format) ? blanks(header?.text) : [],
    bodyVars: blanks(body?.text),
    headerImage: headerMedia === "image",
    headerMedia,
    unsupported,
  };
}

/** What Meta takes for a template's picture: a JPEG or PNG of at most 5 MB. */
export const PICTURE_TYPES = ["image/jpeg", "image/png"];
export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
/**
 * Where the portal keeps the pictures it sends: a private bucket. Meta is
 * given a signed link that opens without signing in for PICTURE_LINK_SECONDS.
 * Meta fetches the picture when it sends the message; a week leaves a wide margin.
 */
export const PICTURE_BUCKET = "whatsapp_media";
export const PICTURE_LINK_SECONDS = 7 * 24 * 60 * 60;

/**
 * Whether a name is one the portal gave a stored picture: "broadcasts/",
 * a random id, then .jpg or .png. The send function signs only these, so a
 * caller can't have it hand Meta a link to anything else in storage.
 */
export function isPicturePath(path: string | null | undefined): boolean {
  return /^broadcasts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/.test(String(path ?? ""));
}

/** The template's text with its blanks filled, to preview what someone receives. */
export function fill(text: string | undefined, values: Record<string, string>): string {
  return (text ?? "").replace(/\{\{\s*([\w]+)\s*\}\}/g, (_m, k) => values[k] ?? `{{${k}}}`);
}

/**
 * A number WhatsApp will accept: digits only, with the country code.
 * Ten digits are taken as Indian, as nearly all of BAM's are; a leading 0
 * before ten digits is the domestic trunk prefix. Null when it can't be a
 * real number.
 */
export function toWhatsAppNumber(phone: string | null | undefined): string | null {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) return /^[6-9]/.test(d) ? `91${d}` : null;
  if (d.length >= 11 && d.length <= 15) return d;
  return null;
}

/**
 * The "template" part of a send: which template, the values for its blanks,
 * and the link to its header's picture, video or document if it has one
 * (a document also shows the recipient its file name).
 */
export function templatePayload(t: Template, values: Record<string, string>, picture?: string | null, filename?: string | null) {
  const shape = templateShape(t);
  const named = t.parameter_format === "NAMED";
  const param = (k: string) => ({ type: "text", text: values[k] ?? "", ...(named ? { parameter_name: k } : {}) });
  const components: unknown[] = [];
  const kind = shape.headerMedia;
  if (kind) {
    if (!picture) throw new Error(`This template needs a ${kind === "image" ? "picture" : kind}`);
    const name = kind === "document" ? String(filename ?? "").trim().slice(0, 240) : "";
    components.push({ type: "header", parameters: [{ type: kind, [kind]: { link: picture, ...(name ? { filename: name } : {}) } }] });
  }
  if (shape.headerVars.length) components.push({ type: "header", parameters: shape.headerVars.map(param) });
  if (shape.bodyVars.length) components.push({ type: "body", parameters: shape.bodyVars.map(param) });
  return { name: t.name, language: { code: t.language }, ...(components.length ? { components } : {}) };
}
