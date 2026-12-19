// Sending a WhatsApp template to a group of people the admin picked.
//
// Lists the number's approved templates, then sends one to each person with
// their own values in its blanks (and the picture, for a template with one),
// recording who got it and who didn't. Each
// enquiry it reaches is noted in that enquiry's history as contact.
//
// Uses the linked WhatsApp connector. Every call requires a signed-in admin.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serviceClient } from "../_shared/booking.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { replyWindowOpen } from "../_shared/whatsappReply.ts";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
import { fill, isPicturePath, PICTURE_BUCKET, PICTURE_LINK_SECONDS, PICTURE_MAX_BYTES, PICTURE_TYPES, templatePayload, templateShape, toWhatsAppNumber, type Template } from "../_shared/whatsappTemplates.ts";

const MAX_RECIPIENTS = 1000;
/** Messages in flight at once: well inside Meta's limit, and kind to the function's time. */
const AT_ONCE = 10;

const GATEWAY_URL = "https://connector-gateway.lovable.dev/whatsapp";
class ProviderError extends Error {
  constructor(public status: number, public details: string) { super(`WhatsApp [${status}]: ${details}`); }
}
function settings() {
  const missing = [!Deno.env.get("LOVABLE_API_KEY") && "LOVABLE_API_KEY", !Deno.env.get("WHATSAPP_API_KEY") && "WHATSAPP_API_KEY"].filter(Boolean) as string[];
  return { missing };
}
async function meta(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("LOVABLE_API_KEY");
  const connection = Deno.env.get("WHATSAPP_API_KEY");
  if (!key || !connection) throw new Error("BAM's WhatsApp connection isn't linked yet");
  const res = await fetch(`${GATEWAY_URL}/${path}`, {
    ...init, headers: { Authorization: `Bearer ${key}`, "X-Connection-Api-Key": connection, "Content-Type": "application/json" },
  });
  const text = await res.text();
  if (!res.ok) { console.error(`WhatsApp request failed [${res.status}]: ${text}`); throw new ProviderError(res.status, text); }
  return JSON.parse(text);
}
async function listTemplates(): Promise<Template[]> {
  const out: Template[] = [];
  let after: string | undefined;
  do {
    const query = new URLSearchParams({ fields: "name,language,status,category,parameter_format,components", limit: "100" });
    if (after) query.set("after", after);
    const page = await meta(`message_templates?${query}`);
    out.push(...(page.data ?? []));
    after = page.paging?.next ? page.paging?.cursors?.after : undefined;
  } while (after);
  return out;
}
/**
 * Why Meta won't be able to fetch the picture, or null when it can. Checked
 * once before anything goes out: Meta accepts a message first and fetches
 * the picture later, so a bad link only shows up as every message failing.
 */
async function pictureProblem(link: string): Promise<string | null> {
  try {
    const res = await fetch(link);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const size = Number(res.headers.get("content-length") ?? 0);
    await res.body?.cancel();
    if (!res.ok) return `The picture's link doesn't open (${res.status}). Add the picture again`;
    if (!PICTURE_TYPES.includes(type)) return "The picture must be a JPEG or PNG";
    if (size > PICTURE_MAX_BYTES) return "The picture must be 5 MB or smaller";
    return null;
  } catch {
    return "The picture's link couldn't be checked. Try again";
  }
}

const RecipientSchema = z.object({
  name: z.string().max(255).optional(), phone: z.string().max(30).refine((p) => !!toWhatsAppNumber(p), "Invalid phone number"),
  student_id: z.string().uuid().nullable().optional(), enquiry_id: z.string().uuid().nullable().optional(),
  values: z.record(z.string().max(1024)),
});
const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("templates") }),
  z.object({ action: z.literal("connection") }),
  z.object({ action: z.literal("health") }),
  z.object({ action: z.literal("reply"), phone: z.string().max(30).refine((p) => !!toWhatsAppNumber(p), "Invalid phone number"), text: z.string().trim().min(1).max(4096) }),
  z.object({ action: z.literal("send"), template: z.object({ name: z.string().regex(/^[a-z0-9_]+$/).max(512), language: z.string().regex(/^[a-zA-Z_]+$/).max(20) }), picture_path: z.string().max(200).nullable().optional(), recipients: z.array(RecipientSchema).min(1).max(MAX_RECIPIENTS) }),
]);

interface Recipient {
  name?: string;
  phone: string;
  student_id?: string | null;
  enquiry_id?: string | null;
  values: Record<string, string>;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Not signed in" }, 401);
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: claimData, error: claimError } = await caller.auth.getClaims(authHeader.slice(7));
  const userId = claimData?.claims?.sub;
  if (claimError || !userId || claimData?.claims?.role !== "authenticated") return json({ error: "Not signed in" }, 401);
  const user = { id: userId as string };
  const db = serviceClient();
  const { data: roles } = await db.from("user_roles").select("role").eq("user_id", user.id);
  if (!(roles ?? []).some((r: { role: string }) => r.role === "admin")) return json({ error: "Admins only" }, 403);

  const s = settings();
  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.issues.map((i) => i.message).join("; ") }, 400);
    const input = parsed.data;
    const { action } = input;
    if (action === "connection") {
      if (s.missing.length) return json({ missing: s.missing });
      const phone = await meta("phone_number?fields=display_phone_number,verified_name,status");
      return json({ missing: [], phone });
    }
    if (action === "health") {
      if (s.missing.length) return json({ error: "BAM's WhatsApp connection isn't linked yet" }, 400);
      // Asked for one at a time, so one Meta or the connector won't answer
      // doesn't lose the rest.
      const fields = ["health_status", "name_status", "quality_rating", "whatsapp_business_manager_messaging_limit"];
      const answers = await Promise.all(fields.map(async (f) => {
        try { return [f, (await meta(`phone_number?fields=${f}`))?.[f] ?? null]; }
        catch { return [f, null]; }
      }));
      return json(Object.fromEntries(answers));
    }
    if (input.action === "reply") {
      const to = toWhatsAppNumber(input.phone);
      if (!to) return json({ error: "Invalid phone number" }, 400);
      const phone = await meta("phone_number?fields=display_phone_number");
      const { data: incoming, error: readError } = await db.from("whatsapp_messages").select("sent_at")
        .eq("contact_phone", to).eq("phone_number_id", phone.id).eq("direction", "in").order("sent_at", { ascending: false }).limit(1).maybeSingle();
      if (readError) throw readError;
      if (!replyWindowOpen(incoming?.sent_at)) return json({ error: "No incoming message within the last 24 hours. Send an approved template instead." }, 400);
      const sent = await meta("messages", { method: "POST", body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: input.text } }) });
      const wamid = sent.messages?.[0]?.id;
      if (!wamid) throw new Error("WhatsApp returned no message reference");
      const { error: savedError } = await db.from("whatsapp_messages").insert({ wamid, phone_number_id: phone.id, direction: "out", contact_phone: to, kind: "text", body: input.text, sent_at: new Date().toISOString(), source: "live" });
      if (savedError) return json({ ok: true, wamid, warning: "Meta accepted the reply, but its local record could not be saved. Do not resend." });
      return json({ ok: true, wamid });
    }

    if (action === "templates") {
      if (s.missing.length) return json({ missing: s.missing, templates: [] });
      return json({ missing: [], templates: await listTemplates() });
    }

    if (input.action === "send") {
      const templateRef = input.template;
      const recipients = input.recipients;
      if (s.missing.length) return json({ error: `WhatsApp sending isn't set up yet (${s.missing.join(", ")} missing)` }, 400);
      const seen = new Set<string>();
      const list = recipients.filter((r) => {
        const number = toWhatsAppNumber(r.phone);
        if (!number || seen.has(number)) return false;
        seen.add(number); return true;
      }) as Recipient[];
      if (!list.length) return json({ error: "Nobody to send to" }, 400);
      if (list.length > MAX_RECIPIENTS) return json({ error: `Send to at most ${MAX_RECIPIENTS} people at a time` }, 400);

      // The template as Meta has it now, not as the page remembered it.
      const template = (await listTemplates())
        .find((t) => t.name === templateRef?.name && t.language === templateRef?.language);
      if (!template) return json({ error: "That template no longer exists" }, 400);
      if (template.status !== "APPROVED") return json({ error: `That template is ${template.status.toLowerCase()}, not approved` }, 400);
      const shape = templateShape(template);
      if (shape.unsupported) return json({ error: `This template can't be sent from the portal: ${shape.unsupported.toLowerCase()}` }, 400);
      // The picture stays in a private bucket; Meta gets a signed link to it.
      let picturePath: string | null = null;
      let picture: string | null = null;
      if (shape.headerImage) {
        picturePath = input.picture_path ?? null;
        if (!picturePath) return json({ error: "This template has a picture. Add it before sending" }, 400);
        if (!isPicturePath(picturePath)) return json({ error: "Add the picture from the portal" }, 400);
        const { data: signed, error: signError } = await db.storage.from(PICTURE_BUCKET).createSignedUrl(picturePath, PICTURE_LINK_SECONDS);
        if (signError || !signed?.signedUrl) {
          if (/bucket not found/i.test(signError?.message ?? "")) return json({ error: "Sending pictures isn't switched on yet: the database update hasn't been applied. Nothing was sent" }, 400);
          return json({ error: "The picture couldn't be found. Add it again" }, 400);
        }
        picture = signed.signedUrl;
        const problem = await pictureProblem(picture);
        if (problem) return json({ error: problem }, 400);
      }
      const needed = [...shape.headerVars, ...shape.bodyVars];
      const phone = await meta("phone_number?fields=display_phone_number");

      const body = template.components.find((c) => c.type === "BODY")?.text;
      const { data: broadcast, error: bErr } = await db.from("whatsapp_broadcasts").insert({
        created_by: user.id,
        template_name: template.name,
        language: template.language,
        preview: fill(body, list[0].values),
        total: list.length,
        ...(picturePath ? { picture_path: picturePath } : {}),
      }).select("id").single();
      if (bErr && picturePath && /picture_path/.test(bErr.message ?? "")) {
        return json({ error: "Sending pictures isn't switched on yet: the database update hasn't been applied. Nothing was sent" }, 400);
      }
      if (bErr) throw bErr;

      const results: { name?: string; phone: string; student_id?: string | null; enquiry_id?: string | null; status: "sent" | "failed"; error: string | null; wamid: string | null }[] = [];
      const sendOne = async (r: Recipient) => {
        const to = toWhatsAppNumber(r.phone);
        const base = { name: r.name, phone: r.phone, student_id: r.student_id ?? null, enquiry_id: r.enquiry_id ?? null };
        const empty = needed.filter((k) => !String(r.values?.[k] ?? "").trim());
        if (!to) return results.push({ ...base, status: "failed", error: "Not a WhatsApp number", wamid: null });
        if (empty.length) return results.push({ ...base, status: "failed", error: `Nothing to put in {{${empty[0]}}}`, wamid: null });
        try {
          const sent = await meta("messages", {
            method: "POST",
            body: JSON.stringify({
              messaging_product: "whatsapp",
              recipient_type: "individual",
              to,
              type: "template",
              template: templatePayload(template, r.values, picture),
            }),
          });
          const wamid = sent?.messages?.[0]?.id;
          if (!wamid) throw new Error("WhatsApp returned no message reference");
          results.push({ ...base, status: "sent", error: null, wamid });
        } catch (e) {
          results.push({ ...base, status: "failed", error: e instanceof Error ? e.message : String(e), wamid: null });
        }
      };
      for (let i = 0; i < list.length; i += AT_ONCE) await Promise.all(list.slice(i, i + AT_ONCE).map(sendOne));

      const sent = results.filter((r) => r.status === "sent");
      const warnings: string[] = [];
      for (let i = 0; i < results.length; i += 500) {
        const { error } = await db.from("whatsapp_broadcast_recipients").insert(results.slice(i, i + 500).map((r) => ({ ...r, broadcast_id: broadcast.id })));
        if (error) warnings.push("Some recipient records could not be saved; do not resend accepted messages.");
      }
      const { error: summaryError } = await db.from("whatsapp_broadcasts").update({ sent: sent.length, failed: results.length - sent.length }).eq("id", broadcast.id);
      if (summaryError) warnings.push("The broadcast summary could not be updated.");
      const valuesByPhone = new Map(list.map((r) => [toWhatsAppNumber(r.phone), r.values]));
      for (let i = 0; i < sent.length; i += 500) {
        const { error } = await db.from("whatsapp_messages").upsert(sent.slice(i, i + 500).map((r) => ({
          wamid: r.wamid, phone_number_id: phone.id, direction: "out", contact_phone: toWhatsAppNumber(r.phone),
          contact_name: r.name ?? null, kind: "template", body: fill(body, valuesByPhone.get(toWhatsAppNumber(r.phone)) ?? {}),
          sent_at: new Date().toISOString(), source: "live", ...(picturePath ? { picture_path: picturePath } : {}),
        })), { onConflict: "wamid", ignoreDuplicates: true });
        if (error) warnings.push("Some accepted messages could not be saved in Messages; do not resend them.");
      }

      // Reaching an enquiry is contact: note it, and move a new one on.
      const reached = sent.flatMap((r) => r.enquiry_id ? [r.enquiry_id] : []);
      if (reached.length) {
        const now = new Date().toISOString();
        for (let i = 0; i < reached.length; i += 500) {
          const ids = reached.slice(i, i + 500);
          await db.from("enquiry_activity").insert(ids.map((id) => ({ enquiry_id: id, kind: "whatsapp", body: `Template: ${template.name}`, by_user: user.id })));
          await db.from("enquiries").update({ last_contact_at: now, updated_at: now }).in("id", ids);
          await db.from("enquiries").update({ status: "contacted" }).in("id", ids).eq("status", "new");
        }
      }

      return json({
        ok: true,
        broadcast_id: broadcast.id,
        sent: sent.length,
        warning: warnings.length ? [...new Set(warnings)].join(" ") : undefined,
        failed: results.filter((r) => r.status === "failed").map((r) => ({ name: r.name, phone: r.phone, error: r.error })),
      });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (e instanceof ProviderError) return json({ error: e.message, status: e.status, details: e.details }, e.status);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});
