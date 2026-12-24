// Sending a WhatsApp template to a group of people the admin picked, and
// replying to one person with words or a file.
//
// Lists the number's approved templates, then sends one to each person with
// their own values in its blanks (and the picture, video or document, for a
// template whose header has one),
// recording who got it and who didn't. Each
// enquiry it reaches is noted in that enquiry's history as contact.
//
// Uses the linked WhatsApp connector. Every call requires a signed-in admin.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serviceClient } from "../_shared/booking.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { gatewayMissing, listTemplates, meta, ProviderError } from "../_shared/whatsappGateway.ts";
import { replyWindowOpen } from "../_shared/whatsappReply.ts";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
import { fill, PICTURE_BUCKET, PICTURE_LINK_SECONDS, templatePayload, templateShape, toWhatsAppNumber } from "../_shared/whatsappTemplates.ts";
import { documentName, isMediaPath, MEDIA, mediaKindOfPath, mediaObject, type MediaKind } from "../_shared/whatsappMedia.ts";

const MAX_RECIPIENTS = 1000;
/** Messages in flight at once: well inside Meta's limit, and kind to the function's time. */
const AT_ONCE = 10;

/**
 * Why Meta won't be able to fetch the file, or null when it can. Checked
 * once before anything goes out: Meta accepts a message first and fetches
 * the file later, so a bad link only shows up as every message failing.
 */
async function mediaProblem(link: string, kind: MediaKind): Promise<string | null> {
  const what = MEDIA[kind].label;
  try {
    const res = await fetch(link);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const size = Number(res.headers.get("content-length") ?? 0);
    await res.body?.cancel();
    if (!res.ok) return `The ${what}'s link doesn't open (${res.status}). Add the ${what} again`;
    if (!(type in MEDIA[kind].types)) return `That ${what} isn't a kind WhatsApp takes`;
    if (size > MEDIA[kind].maxBytes) return `The ${what} must be ${MEDIA[kind].maxBytes / 1024 / 1024} MB or smaller`;
    return null;
  } catch {
    return `The ${what}'s link couldn't be checked. Try again`;
  }
}

/**
 * A signed link Meta can fetch a stored file from, or why there isn't one.
 * Only names the portal gave are signed.
 */
async function signedMedia(db: ReturnType<typeof serviceClient>, path: string, kind: MediaKind): Promise<{ link: string } | { error: string }> {
  const what = MEDIA[kind].label;
  const { data: signed, error } = await db.storage.from(PICTURE_BUCKET).createSignedUrl(path, PICTURE_LINK_SECONDS);
  if (error || !signed?.signedUrl) {
    if (/bucket not found/i.test(error?.message ?? "")) return { error: "Sending files isn't switched on yet: the database update hasn't been applied. Nothing was sent" };
    return { error: `The ${what} couldn't be found. Add it again` };
  }
  const problem = await mediaProblem(signed.signedUrl, kind);
  return problem ? { error: problem } : { link: signed.signedUrl };
}

/** Save sent messages; before the update that adds media_name, save them without it. */
async function saveMessages(db: ReturnType<typeof serviceClient>, rows: Record<string, unknown>[], upsert = false) {
  const write = (r: Record<string, unknown>[]) => upsert
    ? db.from("whatsapp_messages").upsert(r, { onConflict: "wamid", ignoreDuplicates: true })
    : db.from("whatsapp_messages").insert(r);
  const { error } = await write(rows);
  if (error && /media_name/.test(error.message ?? "")) {
    return (await write(rows.map(({ media_name: _drop, ...rest }) => rest))).error;
  }
  return error;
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
  // Words, a file, or a file with words as its caption.
  z.object({ action: z.literal("reply"), phone: z.string().max(30).refine((p) => !!toWhatsAppNumber(p), "Invalid phone number"), text: z.string().trim().max(4096).optional().default(""), media_path: z.string().max(200).nullable().optional(), media_name: z.string().max(240).nullable().optional() }),
  z.object({ action: z.literal("send"), template: z.object({ name: z.string().regex(/^[a-z0-9_]+$/).max(512), language: z.string().regex(/^[a-zA-Z_]+$/).max(20) }), picture_path: z.string().max(200).nullable().optional(), media_name: z.string().max(240).nullable().optional(), campaign_id: z.string().uuid().nullable().optional(), recipients: z.array(RecipientSchema).min(1).max(MAX_RECIPIENTS) }),
]);

interface Campaign {
  id: string;
  template_name: string;
  language: string;
  picture_path: string | null;
  media_name: string | null;
  stage_size: number;
  stages: number;
  sent: number;
  failed: number;
}

/** Every number a campaign has already tried, so nobody gets it twice. */
async function campaignNumbers(db: ReturnType<typeof serviceClient>, campaignId: string): Promise<Set<string>> {
  const { data: stages, error } = await db.from("whatsapp_broadcasts").select("id").eq("campaign_id", campaignId);
  if (error) throw error;
  const ids = (stages ?? []).map((b: { id: string }) => b.id);
  const tried = new Set<string>();
  for (let i = 0; i < ids.length; i += 50) {
    for (let from = 0; ; from += 1000) {
      const { data, error: readError } = await db.from("whatsapp_broadcast_recipients").select("phone")
        .in("broadcast_id", ids.slice(i, i + 50)).order("id").range(from, from + 999);
      if (readError) throw readError;
      for (const r of data ?? []) {
        const n = toWhatsAppNumber(r.phone);
        if (n) tried.add(n);
      }
      if (!data || data.length < 1000) break;
    }
  }
  return tried;
}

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

  const s = { missing: gatewayMissing() };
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
      const text = input.text ?? "";
      const path = input.media_path ?? null;
      if (!text && !path) return json({ error: "Write a reply or add a file" }, 400);
      const sendAndKeep = async (message: Record<string, unknown>, row: Record<string, unknown>) => {
        const sent = await meta("messages", { method: "POST", body: JSON.stringify({ messaging_product: "whatsapp", to, ...message }) });
        const wamid = sent.messages?.[0]?.id as string | undefined;
        if (!wamid) throw new Error("WhatsApp returned no message reference");
        const savedError = await saveMessages(db, [{ wamid, phone_number_id: phone.id, direction: "out", contact_phone: to, sent_at: new Date().toISOString(), source: "live", ...row }]);
        return { wamid, saved: !savedError };
      };
      if (!path) {
        const r = await sendAndKeep({ type: "text", text: { body: text } }, { kind: "text", body: text });
        if (!r.saved) return json({ ok: true, wamid: r.wamid, warning: "Meta accepted the reply, but its local record could not be saved. Do not resend." });
        return json({ ok: true, wamid: r.wamid });
      }
      const kind = isMediaPath(path) ? mediaKindOfPath(path) : null;
      if (!kind) return json({ error: "Add the file from the portal" }, 400);
      // Audio can't carry a caption, so its words follow as their own message.
      const caption = kind === "audio" ? "" : text;
      if (caption.length > 1024) return json({ error: "A caption can be at most 1,024 characters. Shorten it, or send the words separately" }, 400);
      const file = await signedMedia(db, path, kind);
      if ("error" in file) return json({ error: file.error }, 400);
      const name = kind === "document" ? documentName(input.media_name) : null;
      const first = await sendAndKeep(
        { type: kind, [kind]: mediaObject(kind, file.link, caption, name) },
        { kind, body: caption || null, picture_path: path, ...(name ? { media_name: name } : {}) },
      );
      let saved = first.saved;
      if (kind === "audio" && text) saved = (await sendAndKeep({ type: "text", text: { body: text } }, { kind: "text", body: text })).saved && saved;
      if (!saved) return json({ ok: true, wamid: first.wamid, warning: "Meta accepted the reply, but its local record could not be saved. Do not resend." });
      return json({ ok: true, wamid: first.wamid });
    }

    if (action === "templates") {
      if (s.missing.length) return json({ missing: s.missing, templates: [] });
      return json({ missing: [], templates: await listTemplates() });
    }

    if (input.action === "send") {
      if (s.missing.length) return json({ error: `WhatsApp sending isn't set up yet (${s.missing.join(", ")} missing)` }, 400);
      // A campaign's stage: claim it, so two stages can't go out at once.
      let campaign: Campaign | null = null;
      if (input.campaign_id) {
        const claimed = await db.from("whatsapp_campaigns").update({ status: "sending", updated_at: new Date().toISOString() })
          .eq("id", input.campaign_id).in("status", ["ready", "paused"]).select("*").maybeSingle();
        if (claimed.error) {
          if (/whatsapp_campaigns/.test(claimed.error.message ?? "")) return json({ error: "Campaigns need this update's database changes. Ask Lovable to apply the latest migration. Nothing was sent" }, 400);
          throw claimed.error;
        }
        if (!claimed.data) return json({ error: "This campaign isn't waiting at a checkpoint: a stage is already going out, or it was stopped or finished. Nothing was sent" }, 409);
        campaign = claimed.data as Campaign;
      }
      try {
      // A campaign sends what it was set up with, not what the page says now.
      const templateRef = campaign ? { name: campaign.template_name, language: campaign.language } : input.template;
      const recipients = input.recipients;
      const seen = new Set<string>();
      let list = recipients.filter((r) => {
        const number = toWhatsAppNumber(r.phone);
        if (!number || seen.has(number)) return false;
        seen.add(number); return true;
      }) as Recipient[];
      let skipped = 0;
      if (campaign) {
        // Nobody gets the same campaign twice, and a stage never runs past its checkpoint.
        const tried = await campaignNumbers(db, campaign.id);
        const fresh = list.filter((r) => !tried.has(toWhatsAppNumber(r.phone)!));
        skipped = list.length - fresh.length;
        list = fresh.slice(0, campaign.stage_size);
        if (!list.length) {
          await db.from("whatsapp_campaigns").update({ status: "done", updated_at: new Date().toISOString() }).eq("id", campaign.id);
          return json({ ok: true, sent: 0, failed: [], skipped, done: true });
        }
      }
      if (!list.length) return json({ error: "Nobody to send to" }, 400);
      if (list.length > MAX_RECIPIENTS) return json({ error: `Send to at most ${MAX_RECIPIENTS} people at a time` }, 400);

      // The template as Meta has it now, not as the page remembered it.
      const template = (await listTemplates())
        .find((t) => t.name === templateRef?.name && t.language === templateRef?.language);
      if (!template) return json({ error: "That template no longer exists" }, 400);
      if (template.status !== "APPROVED") return json({ error: `That template is ${template.status.toLowerCase()}, not approved` }, 400);
      const shape = templateShape(template);
      if (shape.unsupported) return json({ error: `This template can't be sent from the portal: ${shape.unsupported.toLowerCase()}` }, 400);
      // The header's picture, video or document stays in a private bucket;
      // Meta gets a signed link to it.
      let picturePath: string | null = null;
      let picture: string | null = null;
      const headerKind = shape.headerMedia;
      const fileName = headerKind === "document" ? documentName(campaign ? campaign.media_name : input.media_name) : null;
      if (headerKind) {
        const what = MEDIA[headerKind].label;
        picturePath = (campaign ? campaign.picture_path : input.picture_path) ?? null;
        if (!picturePath) return json({ error: `This template has a ${what}. Add it before sending` }, 400);
        if (!isMediaPath(picturePath) || mediaKindOfPath(picturePath) !== headerKind) return json({ error: `Add the template's ${what} from the portal` }, 400);
        const file = await signedMedia(db, picturePath, headerKind);
        if ("error" in file) return json({ error: file.error }, 400);
        picture = file.link;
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
        ...(campaign ? { campaign_id: campaign.id } : {}),
      }).select("id").single();
      if (bErr && picturePath && /picture_path/.test(bErr.message ?? "")) {
        return json({ error: "Sending files isn't switched on yet: the database update hasn't been applied. Nothing was sent" }, 400);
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
              template: templatePayload(template, r.values, picture, fileName),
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
        const error = await saveMessages(db, sent.slice(i, i + 500).map((r) => ({
          wamid: r.wamid, phone_number_id: phone.id, direction: "out", contact_phone: toWhatsAppNumber(r.phone),
          contact_name: r.name ?? null, kind: "template", body: fill(body, valuesByPhone.get(toWhatsAppNumber(r.phone)) ?? {}),
          sent_at: new Date().toISOString(), source: "live", ...(picturePath ? { picture_path: picturePath } : {}),
          ...(fileName ? { media_name: fileName } : {}),
        })), true);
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

      // The stage is done: the campaign waits at this checkpoint.
      if (campaign) {
        const { error: campaignError } = await db.from("whatsapp_campaigns").update({
          status: "paused", updated_at: new Date().toISOString(), stages: campaign.stages + 1,
          sent: campaign.sent + sent.length, failed: campaign.failed + (results.length - sent.length),
        }).eq("id", campaign.id);
        if (campaignError) warnings.push("The campaign's totals could not be updated.");
      }

      return json({
        ok: true,
        broadcast_id: broadcast.id,
        sent: sent.length,
        skipped,
        warning: warnings.length ? [...new Set(warnings)].join(" ") : undefined,
        failed: results.filter((r) => r.status === "failed").map((r) => ({ name: r.name, phone: r.phone, error: r.error })),
      });
      } finally {
        // However the stage ended, the campaign isn't left stuck "sending".
        if (campaign) await db.from("whatsapp_campaigns").update({ status: "paused", updated_at: new Date().toISOString() }).eq("id", campaign.id).eq("status", "sending");
      }
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (e instanceof ProviderError) return json({ error: e.message, status: e.status, details: e.details }, e.status);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});
