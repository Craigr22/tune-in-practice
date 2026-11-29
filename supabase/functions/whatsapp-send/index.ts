// Sending a WhatsApp template to a group of people the admin picked.
//
// Lists the number's approved templates, then sends one to each person with
// their own values in its blanks, recording who got it and who didn't. Each
// enquiry it reaches is noted in that enquiry's history as contact.
//
// Settings, stored as function secrets: WHATSAPP_ACCESS_TOKEN (a permanent
// token for BAM's WhatsApp business account), WHATSAPP_PHONE_NUMBER_ID,
// WHATSAPP_WABA_ID, and optionally META_GRAPH_VERSION. Every call requires
// a signed-in admin.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, json, serviceClient } from "../_shared/booking.ts";
import { fill, templatePayload, templateShape, toWhatsAppNumber, type Template } from "../_shared/whatsappTemplates.ts";

const MAX_RECIPIENTS = 1000;
/** Messages in flight at once: well inside Meta's limit, and kind to the function's time. */
const AT_ONCE = 10;

const graph = (path: string) => `https://graph.facebook.com/${Deno.env.get("META_GRAPH_VERSION") || "v24.0"}/${path}`;

function settings() {
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const wabaId = Deno.env.get("WHATSAPP_WABA_ID");
  const missing = [
    !token && "WHATSAPP_ACCESS_TOKEN",
    !phoneNumberId && "WHATSAPP_PHONE_NUMBER_ID",
    !wabaId && "WHATSAPP_WABA_ID",
  ].filter(Boolean) as string[];
  return { token: token ?? "", phoneNumberId: phoneNumberId ?? "", wabaId: wabaId ?? "", missing };
}

async function meta(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(graph(path), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error;
    throw new Error(e?.error_user_msg || e?.error_data?.details || e?.message || `Meta said ${res.status}`);
  }
  return body;
}

/** Every template on the account, following Meta's pages. */
async function listTemplates(wabaId: string, token: string): Promise<Template[]> {
  const out: Template[] = [];
  let path: string | null = `${wabaId}/message_templates?fields=name,language,status,category,parameter_format,components&limit=100`;
  while (path) {
    const page = await meta(path, token);
    out.push(...(page?.data ?? []));
    const next: string | undefined = page?.paging?.next;
    path = next ? next.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "") : null;
  }
  return out;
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
  if (!authHeader) return json({ error: "Not signed in" }, 401);
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return json({ error: "Not signed in" }, 401);
  const db = serviceClient();
  const { data: roles } = await db.from("user_roles").select("role").eq("user_id", user.id);
  if (!(roles ?? []).some((r: { role: string }) => r.role === "admin")) return json({ error: "Admins only" }, 403);

  const s = settings();
  try {
    const { action, template: templateRef, recipients } = await req.json();

    if (action === "templates") {
      if (s.missing.length) return json({ missing: s.missing, templates: [] });
      return json({ missing: [], templates: await listTemplates(s.wabaId, s.token) });
    }

    if (action === "send") {
      if (s.missing.length) return json({ error: `WhatsApp sending isn't set up yet (${s.missing.join(", ")} missing)` }, 400);
      const list = (recipients ?? []) as Recipient[];
      if (!list.length) return json({ error: "Nobody to send to" }, 400);
      if (list.length > MAX_RECIPIENTS) return json({ error: `Send to at most ${MAX_RECIPIENTS} people at a time` }, 400);

      // The template as Meta has it now, not as the page remembered it.
      const template = (await listTemplates(s.wabaId, s.token))
        .find((t) => t.name === templateRef?.name && t.language === templateRef?.language);
      if (!template) return json({ error: "That template no longer exists" }, 400);
      if (template.status !== "APPROVED") return json({ error: `That template is ${template.status.toLowerCase()}, not approved` }, 400);
      const shape = templateShape(template);
      if (shape.unsupported) return json({ error: `This template can't be sent from the portal: ${shape.unsupported.toLowerCase()}` }, 400);
      const needed = [...shape.headerVars, ...shape.bodyVars];

      const body = template.components.find((c) => c.type === "BODY")?.text;
      const { data: broadcast, error: bErr } = await db.from("whatsapp_broadcasts").insert({
        created_by: user.id,
        template_name: template.name,
        language: template.language,
        preview: fill(body, list[0].values),
        total: list.length,
      }).select("id").single();
      if (bErr) throw bErr;

      const results: { name?: string; phone: string; student_id?: string | null; enquiry_id?: string | null; status: "sent" | "failed"; error: string | null; wamid: string | null }[] = [];
      const sendOne = async (r: Recipient) => {
        const to = toWhatsAppNumber(r.phone);
        const base = { name: r.name, phone: r.phone, student_id: r.student_id ?? null, enquiry_id: r.enquiry_id ?? null };
        const empty = needed.filter((k) => !String(r.values?.[k] ?? "").trim());
        if (!to) return results.push({ ...base, status: "failed", error: "Not a WhatsApp number", wamid: null });
        if (empty.length) return results.push({ ...base, status: "failed", error: `Nothing to put in {{${empty[0]}}}`, wamid: null });
        try {
          const sent = await meta(`${s.phoneNumberId}/messages`, s.token, {
            method: "POST",
            body: JSON.stringify({
              messaging_product: "whatsapp",
              recipient_type: "individual",
              to,
              type: "template",
              template: templatePayload(template, r.values),
            }),
          });
          results.push({ ...base, status: "sent", error: null, wamid: sent?.messages?.[0]?.id ?? null });
        } catch (e) {
          results.push({ ...base, status: "failed", error: e instanceof Error ? e.message : String(e), wamid: null });
        }
      };
      for (let i = 0; i < list.length; i += AT_ONCE) await Promise.all(list.slice(i, i + AT_ONCE).map(sendOne));

      const sent = results.filter((r) => r.status === "sent");
      for (let i = 0; i < results.length; i += 500) {
        await db.from("whatsapp_broadcast_recipients").insert(results.slice(i, i + 500).map((r) => ({ ...r, broadcast_id: broadcast.id })));
      }
      await db.from("whatsapp_broadcasts").update({ sent: sent.length, failed: results.length - sent.length }).eq("id", broadcast.id);

      // Reaching an enquiry is contact: note it, and move a new one on.
      const reached = sent.filter((r) => r.enquiry_id).map((r) => r.enquiry_id!) ;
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
        failed: results.filter((r) => r.status === "failed").map((r) => ({ name: r.name, phone: r.phone, error: r.error })),
      });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});
