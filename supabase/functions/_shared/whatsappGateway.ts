// BAM's WhatsApp number, reached through Lovable's connector gateway.

import type { Template } from "./whatsappTemplates.ts";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/whatsapp";

export class ProviderError extends Error {
  constructor(public status: number, public details: string) { super(`WhatsApp [${status}]: ${details}`); }
}

/** The secrets still missing before anything can be sent. */
export function gatewayMissing(): string[] {
  return ["LOVABLE_API_KEY", "WHATSAPP_API_KEY"].filter((name) => !Deno.env.get(name));
}

export async function meta(path: string, init: RequestInit = {}) {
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

export async function listTemplates(): Promise<Template[]> {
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
