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
import { replyToNewMessages } from "../_shared/whatsappAutoReply.ts";
import { meta } from "../_shared/whatsappGateway.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const text = (body: string, status = 200) => new Response(body, { status, headers: { ...corsHeaders, "Content-Type": "text/plain" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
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
      // The unique message id claims each new incoming message once, including
      // concurrent relay retries. Keep the receiver's response fast for Meta.
      const reply = replyToNewMessages(inserted ?? [], {
        connectedNumber: () => meta("phone_number?fields=display_phone_number"),
        send: (payload) => meta("messages", { method: "POST", body: JSON.stringify(payload) }),
        save: async (row) => {
          const { error } = await db.from("whatsapp_messages")
            .upsert(row, { onConflict: "wamid", ignoreDuplicates: true });
          if (error) throw error;
        },
        failed: (error) => console.error("WhatsApp automatic call reply failed", error),
      }).catch((error) => console.error("WhatsApp automatic call reply failed", error));
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(reply);
      else await reply;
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
