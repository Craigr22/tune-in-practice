// Messages to BAM's WhatsApp number, and what became of the ones it sent.
//
// They can arrive two ways, both carrying Meta's own payload:
//
// 1. Passed on by the small Lovable project that receives for the WhatsApp
//    connector, which can't deliver to this older kind of site. That project
//    signs the exact body it sends: x-bam-signature is the hex HMAC-SHA256
//    of it, made with WHATSAPP_RELAY_SECRET, which both projects hold.
// 2. Straight from Meta, if BAM ever has its own Meta app. Set this function's address as the callback URL in the Meta app dashboard
// (WhatsApp → Configuration), with WHATSAPP_VERIFY_TOKEN as the verify token,
// and subscribe to messages, smb_message_echoes, history, smb_app_state_sync
// and account_update. Meta signs each delivery with the app secret, stored
// as META_APP_SECRET.
//
// Only whichever secrets are set are accepted.

import { hmacHex, safeEqual, serviceClient } from "../_shared/booking.ts";
import { readWebhook, summarise } from "../_shared/whatsappEvents.ts";
import { replyToNewHiMessages } from "../_shared/whatsappHiReply.ts";
import { ALERT_TEMPLATE, relayForwards, type Relay } from "../_shared/whatsappForward.ts";
import { listTemplates, meta, ProviderError } from "../_shared/whatsappGateway.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

/** The database and WhatsApp, as the forwarding rules in whatsappForward.ts use them. */
function relayFor(db: SupabaseClient): Relay {
  const ok = <T>(res: { data: T; error: unknown }) => { if (res.error) throw res.error; return res.data; };
  const settings = () => db.from("whatsapp_forward_settings");
  return {
    settings: async () => ok(await settings().select("destination_phone, destination_name, link_code, link_code_expires_at, alert_sent_at").maybeSingle()),
    link: async (phone, name) => { ok(await settings().update({ destination_phone: phone, destination_name: name, linked_at: new Date().toISOString(), link_code: null, link_code_expires_at: null, alert_sent_at: null, updated_at: new Date().toISOString() }).eq("id", true)); },
    clearAlert: async () => { ok(await settings().update({ alert_sent_at: null }).eq("id", true)); },
    queue: async (rows) => { ok(await db.from("whatsapp_forwards").upsert(rows, { onConflict: "source_wamid", ignoreDuplicates: true })); },
    lastIncomingFrom: async (phone) => {
      const k = phone.replace(/\D/g, "").slice(-10);
      return ok(await db.from("whatsapp_messages").select("sent_at").eq("phone_key", k).eq("direction", "in").eq("source", "live")
        .order("sent_at", { ascending: false }).limit(1).maybeSingle())?.sent_at ?? null;
    },
    claim: async (limit) => ok(await db.rpc("claim_whatsapp_forwards", { p_limit: limit })) ?? [],
    waiting: async () => {
      const res = await db.from("whatsapp_forwards").select("id", { count: "exact", head: true }).eq("status", "waiting");
      if (res.error) throw res.error;
      return res.count ?? 0;
    },
    finish: async (id, patch) => { ok(await db.from("whatsapp_forwards").update(patch).eq("id", id)); },
    unsure: async (id, error) => { ok(await db.from("whatsapp_forwards").update({ error }).eq("id", id)); },
    forwardBySentId: async (wamid) => ok(await db.from("whatsapp_forwards").select("id, source_wamid, customer_phone, customer_name, kind, body, received_at").eq("forward_wamid", wamid).maybeSingle()),
    claimReply: async (row) => (ok(await db.from("whatsapp_forward_replies").upsert(row, { onConflict: "reply_wamid", ignoreDuplicates: true }).select("reply_wamid")) ?? []).length > 0,
    finishReply: async (replyWamid, patch) => { ok(await db.from("whatsapp_forward_replies").update(patch).eq("reply_wamid", replyWamid)); },
    claimAlert: async (olderThan, now) => (ok(await settings().update({ alert_sent_at: now }).eq("id", true)
      .or(`alert_sent_at.is.null,alert_sent_at.lt."${olderThan}"`).select("id")) ?? []).length > 0,
    setAlertAt: async (at) => { ok(await settings().update({ alert_sent_at: at }).eq("id", true)); },
    alertLanguage: async () => (await listTemplates()).find((t) => t.name === ALERT_TEMPLATE && t.status === "APPROVED")?.language ?? null,
    send: async (payload) => {
      const wamid = (await meta("messages", { method: "POST", body: JSON.stringify(payload) }))?.messages?.[0]?.id;
      if (!wamid) throw new Error("WhatsApp returned no message reference");
      return wamid;
    },
    saveOut: async (row) => {
      const { error } = await db.from("whatsapp_messages").upsert(row, { onConflict: "wamid", ignoreDuplicates: true });
      if (error) console.error("A forwarded message was sent but its copy couldn't be saved");
    },
    refused: (e) => e instanceof ProviderError,
    log: (message) => console.log(`WhatsApp forwarding: ${message}`),
  };
}

const text = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain" } });

Deno.serve(async (req) => {
  // Meta checks the address once, when it is saved in the dashboard.
  if (req.method === "GET") {
    const url = new URL(req.url);
    const expected = Deno.env.get("WHATSAPP_VERIFY_TOKEN");
    if (expected && url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === expected) {
      return text(url.searchParams.get("hub.challenge") ?? "");
    }
    return text("Forbidden", 403);
  }
  if (req.method !== "POST") return text("POST only", 405);

  const relayed = req.headers.get("x-bam-signature");
  const secret = Deno.env.get(relayed ? "WHATSAPP_RELAY_SECRET" : "META_APP_SECRET");
  if (!secret) return text("Webhook not configured", 500);
  const raw = await req.text();
  const signature = (relayed ?? req.headers.get("x-hub-signature-256") ?? "").replace(/^sha256=/, "");
  if (!safeEqual(await hmacHex(secret, raw), signature)) return text("Bad signature", 401);

  let payload: any;
  try { payload = JSON.parse(raw); } catch { return text("Not JSON", 400); }
  // Say so rather than accept a shape this can't read and lose what's in it.
  if (!Array.isArray(payload?.entry)) return text('Expected Meta\'s payload: {"object", "entry": [...]}', 422);

  try {
    const news = readWebhook(payload);
    const db = serviceClient();

    if (news.statuses.length) {
      // The same report can come twice; the first copy stays.
      const { error } = await db.from("whatsapp_statuses")
        .upsert(news.statuses, { onConflict: "wamid,status", ignoreDuplicates: true });
      if (error) throw error;
    }

    if (news.contacts.length) {
      const { error } = await db.from("whatsapp_contacts")
        .upsert(news.contacts.map((c) => ({ ...c, updated_at: new Date().toISOString() })), { onConflict: "phone_key" });
      if (error) throw error;
      await db.from("whatsapp_connection").update({ contacts_synced_at: new Date().toISOString() })
        .is("contacts_synced_at", null).is("disconnected_at", null);
    }

    if (news.messages.length) {
      // Meta may deliver the same message twice; the first copy stays.
      const { data: inserted, error } = await db.from("whatsapp_messages")
        .upsert(news.messages, { onConflict: "wamid", ignoreDuplicates: true }).select("*");
      if (error) throw error;
      // Only newly inserted rows are eligible: a repeated delivery inserts
      // nothing, so it cannot send the greeting twice.
      const greeting = replyToNewHiMessages(inserted ?? [], {
        connectedNumber: () => meta("phone_number?fields=display_phone_number"),
        forwardingDestination: async () => {
          const { data, error } = await db.from("whatsapp_forward_settings")
            .select("destination_phone").eq("id", true).maybeSingle();
          if (error) throw error;
          return data?.destination_phone ?? null;
        },
        send: (payload) => meta("messages", { method: "POST", body: JSON.stringify(payload) }),
        save: async (row) => {
          const { error } = await db.from("whatsapp_messages")
            .upsert(row, { onConflict: "wamid", ignoreDuplicates: true });
          if (error) throw error;
        },
        failed: (error) => console.error("WhatsApp Hi greeting failed", error),
      }).catch((error) => console.error("WhatsApp Hi greeting failed", error));
      const greetingRuntime = (globalThis as any).EdgeRuntime;
      if (greetingRuntime?.waitUntil) greetingRuntime.waitUntil(greeting);
      else await greeting;
      if (news.messages.some((m) => m.source === "history")) {
        await db.from("whatsapp_connection").update({ history_synced_at: new Date().toISOString() })
          .is("history_synced_at", null).is("disconnected_at", null);
      }

      // A message either way is contact with that enquiry; keep the latest.
      const latest = new Map<string, string>();
      for (const m of news.messages) {
        const k = m.contact_phone.slice(-10);
        if (k.length === 10 && (!latest.has(k) || latest.get(k)! < m.sent_at)) latest.set(k, m.sent_at);
      }
      // Past chats can name hundreds of people at once, so a few at a time.
      const pending = [...latest];
      for (let i = 0; i < pending.length; i += 25) {
        await Promise.all(pending.slice(i, i + 25).map(([k, at]) =>
          db.from("enquiries").update({ last_contact_at: at })
            .eq("phone_key", k).or(`last_contact_at.is.null,last_contact_at.lt."${at}"`)));
      }
    }

    // Pass customers' messages on to the linked staff phone, and its replies
    // back. Past chats are never passed on. A problem here must not make
    // whoever delivered this send it all again.
    const forwarding = relayForwards(news.messages, relayFor(db), Date.now(), news.messages[0]?.phone_number_id ?? news.statuses[0]?.phone_number_id ?? "")
      .catch((e) => console.error("WhatsApp forwarding failed:", e instanceof Error ? e.message : e));
    const runtime = (globalThis as any).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(forwarding);
    else await forwarding;

    for (const waba of news.disconnected) {
      await db.from("whatsapp_connection").update({ disconnected_at: new Date().toISOString() })
        .eq("waba_id", waba).is("disconnected_at", null);
    }

    // Accepting a delivery doesn't mean anything in it was kept, so say what was.
    const summary = summarise(news);
    console.log(`WhatsApp delivery (${relayed ? "relayed" : "direct"}): ${summary}`);
    return text(`ok; ${summary}`);
  } catch (e) {
    // A 500 asks whoever delivered it to try again later.
    console.error(e);
    return text("Something went wrong", 500);
  }
});
