// Connecting BAM's WhatsApp Business number to the portal.
//
// The admin goes through Meta's signup window on the Database page; Meta
// hands the page a one-time code and the ids of the number. This function
// trades the code for a key, tells Meta to send this app the number's
// messages, and asks the phone for its contacts and past chats. Meta allows
// each of those two copies once per connection, within 24 hours of it.
//
// Settings, stored as function secrets: META_APP_ID, META_APP_SECRET,
// META_CONFIG_ID (the Embedded Signup configuration), and optionally
// META_GRAPH_VERSION. Every call requires a signed-in admin.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, json, serviceClient } from "../_shared/booking.ts";

const graphVersion = () => Deno.env.get("META_GRAPH_VERSION") || "v24.0";
const graph = (path: string) => `https://graph.facebook.com/${graphVersion()}/${path}`;

async function call(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(graph(path), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? `Meta said ${res.status}`);
  return body;
}

/** Ask the phone for its contacts and its past chats. */
async function requestSync(phoneNumberId: string, token: string): Promise<string | null> {
  const problems: string[] = [];
  for (const sync_type of ["smb_app_state_sync", "history"]) {
    try {
      await call(`${phoneNumberId}/smb_app_data`, token, {
        method: "POST",
        body: JSON.stringify({ messaging_product: "whatsapp", sync_type }),
      });
    } catch (e) {
      problems.push(`${sync_type === "history" ? "Past chats" : "Contacts"}: ${e instanceof Error ? e.message : e}`);
    }
  }
  return problems.length ? problems.join(" · ") : null;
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

  const appId = Deno.env.get("META_APP_ID");
  const appSecret = Deno.env.get("META_APP_SECRET");
  const configId = Deno.env.get("META_CONFIG_ID");

  try {
    const { action, code, waba_id, phone_number_id } = await req.json();

    // What the page needs to open Meta's window. None of it is secret.
    if (action === "settings") {
      return json({ appId: appId ?? null, configId: configId ?? null, version: graphVersion() });
    }
    if (!appId || !appSecret) return json({ error: "The Meta app isn't set up yet" }, 400);

    if (action === "connect") {
      if (!code || !waba_id || !phone_number_id) return json({ error: "Meta didn't send everything back. Try again." }, 400);

      const tokenUrl = new URL(graph("oauth/access_token"));
      tokenUrl.searchParams.set("client_id", appId);
      tokenUrl.searchParams.set("client_secret", appSecret);
      tokenUrl.searchParams.set("code", code);
      const exchanged = await (await fetch(tokenUrl)).json();
      const token = exchanged?.access_token;
      if (!token) return json({ error: exchanged?.error?.message ?? "Meta didn't accept the code" }, 400);

      // Send this app the number's messages. The number is already registered
      // on the Business app, so it isn't registered again here.
      await call(`${waba_id}/subscribed_apps`, token, { method: "POST" });
      const phone = await call(`${phone_number_id}?fields=display_phone_number,verified_name`, token);

      const { error } = await db.from("whatsapp_connection").upsert({
        waba_id,
        phone_number_id,
        display_phone: phone?.display_phone_number ?? null,
        verified_name: phone?.verified_name ?? null,
        connected_at: new Date().toISOString(),
        contacts_synced_at: null,
        history_synced_at: null,
        disconnected_at: null,
        sync_error: null,
      }, { onConflict: "phone_number_id" });
      if (error) throw error;
      await db.from("whatsapp_tokens").upsert({ phone_number_id, access_token: token, saved_at: new Date().toISOString() });

      const syncError = await requestSync(phone_number_id, token);
      if (syncError) await db.from("whatsapp_connection").update({ sync_error: syncError }).eq("phone_number_id", phone_number_id);
      return json({ ok: true, display_phone: phone?.display_phone_number, sync_error: syncError });
    }

    // Is the number still on the Business app and also on the platform?
    if (action === "check") {
      const { data: tok } = await db.from("whatsapp_tokens").select("access_token, phone_number_id")
        .order("saved_at", { ascending: false }).limit(1).maybeSingle();
      if (!tok) return json({ error: "Not connected" }, 400);
      const status = await call(`${tok.phone_number_id}?fields=is_on_biz_app,platform_type,display_phone_number`, tok.access_token);
      return json({ ok: true, ...status });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});
