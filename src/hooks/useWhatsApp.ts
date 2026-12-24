import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { phoneKey } from "@/lib/people";
import { newestFirst } from "@/lib/whatsappConversations";

export interface WhatsAppConnection {
  id: string;
  connected_at: string;
  waba_id: string;
  phone_number_id: string;
  display_phone: string | null;
  verified_name: string | null;
  contacts_synced_at: string | null;
  history_synced_at: string | null;
  sync_error: string | null;
  disconnected_at: string | null;
}

export interface WhatsAppMessage {
  id: string;
  wamid: string;
  direction: "in" | "out";
  kind: string;
  body: string | null;
  sent_at: string;
  source: "live" | "history";
  contact_phone?: string;
  contact_name?: string | null;
  /** The stored file sent with the message (picture, video, audio or document); its ending says which. */
  picture_path?: string | null;
  /** A sent document's file name. */
  media_name?: string | null;
}

/**
 * Recent messages, newest first. Replies are read on their own as well, so a
 * big broadcast can't push them out of the latest thousand.
 */
export function useWhatsAppInbox() {
  return useQuery({
    queryKey: ["whatsapp-inbox"],
    refetchInterval: 30_000,
    queryFn: async (): Promise<WhatsAppMessage[]> => {
      const columns = "id, wamid, direction, kind, body, sent_at, source, contact_phone, contact_name";
      const [all, replies] = await Promise.all([
        supabase.from("whatsapp_messages").select(columns).order("sent_at", { ascending: false }).limit(1000),
        supabase.from("whatsapp_messages").select(columns).eq("direction", "in").order("sent_at", { ascending: false }).limit(1000),
      ]);
      if (all.error) throw all.error;
      if (replies.error) throw replies.error;
      return newestFirst([...(all.data ?? []), ...(replies.data ?? [])] as WhatsAppMessage[]);
    },
  });
}

/** The WhatsApp tables arrive by migration; before then the page says so. */
const notMigrated = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /whatsapp_/.test(e.message ?? ""));

/** The latest connection, null when there's none, undefined before the migration. */
export function useWhatsAppConnection() {
  return useQuery({
    queryKey: ["whatsapp-connection"],
    queryFn: async (): Promise<WhatsAppConnection | null | undefined> => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_connection").select("*").order("connected_at", { ascending: false }).limit(1).maybeSingle();
      if (error) {
        if (notMigrated(error)) return undefined;
        throw error;
      }
      return data ?? null;
    },
  });
}

/** One person's WhatsApp messages with BAM, newest first. */
export function useWhatsAppMessages(phone: string | null | undefined) {
  const key = phoneKey(phone);
  return useQuery({
    queryKey: ["whatsapp-messages", key],
    enabled: !!key && key.length === 10,
    refetchInterval: 30_000,
    queryFn: async (): Promise<WhatsAppMessage[]> => {
      const read = (columns: string) => (supabase as any)
        .from("whatsapp_messages")
        .select(columns)
        .eq("phone_key", key)
        .order("sent_at", { ascending: false })
        .limit(100);
      const columns = "id, wamid, direction, kind, body, sent_at, source";
      let { data, error } = await read(`${columns}, picture_path, media_name`);
      // Until the files and pictures updates are applied, read the messages without them.
      if (error && /media_name/.test(error.message ?? "")) ({ data, error } = await read(`${columns}, picture_path`));
      if (error && /picture_path/.test(error.message ?? "")) ({ data, error } = await read(columns));
      if (error) {
        if (notMigrated(error)) return [];
        throw error;
      }
      return data ?? [];
    },
  });
}

async function connectFn(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("whatsapp-connect", { body });
  if (error) {
    // The function's own message is more useful than "non-2xx status".
    const detail = await (error as any).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

/** What the page needs to open Meta's signup window. */
export function useWhatsAppSettings(enabled: boolean) {
  return useQuery({
    queryKey: ["whatsapp-settings"],
    enabled,
    staleTime: Infinity,
    queryFn: () => connectFn({ action: "settings" }) as Promise<{ appId: string | null; configId: string | null; version: string }>,
  });
}

export function useConnectWhatsApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: { code: string; waba_id: string; phone_number_id: string }) =>
      connectFn({ action: "connect", ...ids }) as Promise<{ display_phone?: string; sync_error?: string | null }>,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["whatsapp-connection"] }),
  });
}

export function useCheckWhatsApp() {
  return useMutation({
    mutationFn: () => connectFn({ action: "check" }) as Promise<{ is_on_biz_app?: boolean; platform_type?: string; display_phone_number?: string }>,
  });
}
