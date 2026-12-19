// WhatsApp templates: what blanks one has, and the message that fills them.
//
// A template is approved by Meta with blanks in it, written {{1}}, {{2}}…
// or by name, {{first_name}}. Sending one means naming the template and
// giving a value for every blank. Text and picture headers and the body are
// supported; a picture header needs the picture itself with every send, at a
// public link Meta can fetch. A video or document header, or a link button
// with a blank in it, isn't sent from here.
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
  /** Why it can't be sent from here, when it can't. */
  unsupported: string | null;
}

/** The blanks in a piece of template text, in order, each once. */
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
  const headerImage = header?.format === "IMAGE";
  if (header && header.format && header.format !== "TEXT" && !headerImage) {
    const what: Record<string, string> = { VIDEO: "video", DOCUMENT: "document", LOCATION: "location" };
    unsupported = `It has a ${what[header.format] ?? header.format.toLowerCase()} header`;
  } else if (buttons?.buttons?.some((b) => b.type === "URL" && blanks(b.url).length)) {
    unsupported = "Its link button has a blank in it";
  } else if (buttons?.buttons?.some((b) => b.type === "COPY_CODE" || b.type === "OTP" || b.type === "FLOW" || b.type === "CATALOG" || b.type === "MPM")) {
    unsupported = "It has a special button";
  }
  return {
    headerVars: header?.format === "TEXT" || (header && !header.format) ? blanks(header?.text) : [],
    bodyVars: blanks(body?.text),
    headerImage,
    unsupported,
  };
}

/** What Meta takes for a template's picture: a JPEG or PNG of at most 5 MB. */
export const PICTURE_TYPES = ["image/jpeg", "image/png"];
export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
/** Where the portal keeps the pictures it sends: a public bucket, so Meta can fetch them. */
export const PICTURE_BUCKET = "whatsapp_media";

/**
 * Whether a picture link is one the portal stored itself, in its public
 * pictures bucket on this project. Nothing else is sent: a link elsewhere
 * may refuse Meta (as the template's own sample picture does) and every
 * message would fail after Meta accepted it.
 */
export function isPortalPicture(link: string | null | undefined, projectUrl: string | null | undefined): boolean {
  try {
    const url = new URL(String(link));
    const project = new URL(String(projectUrl));
    return url.protocol === "https:" && url.origin === project.origin
      && url.pathname.startsWith(`/storage/v1/object/public/${PICTURE_BUCKET}/`)
      && !url.pathname.includes("..");
  } catch {
    return false;
  }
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

/** The "template" part of a send: which template, the values for its blanks, and its picture if it has one. */
export function templatePayload(t: Template, values: Record<string, string>, picture?: string | null) {
  const shape = templateShape(t);
  const named = t.parameter_format === "NAMED";
  const param = (k: string) => ({ type: "text", text: values[k] ?? "", ...(named ? { parameter_name: k } : {}) });
  const components: unknown[] = [];
  if (shape.headerImage) {
    if (!picture) throw new Error("This template needs a picture");
    components.push({ type: "header", parameters: [{ type: "image", image: { link: picture } }] });
  }
  if (shape.headerVars.length) components.push({ type: "header", parameters: shape.headerVars.map(param) });
  if (shape.bodyVars.length) components.push({ type: "body", parameters: shape.bodyVars.map(param) });
  return { name: t.name, language: { code: t.language }, ...(components.length ? { components } : {}) };
}
