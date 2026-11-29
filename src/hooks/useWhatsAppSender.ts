import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import type { Template } from "../../supabase/functions/_shared/whatsappTemplates";
import type { Recipient } from "@/lib/broadcast";

export async function callWhatsApp(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("whatsapp-send", { body });
  if (error) {
    // The function's own message is more useful than "non-2xx status".
    const detail = await (error as any).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function useWhatsAppStatus() {
  return useQuery({ queryKey: ["whatsapp-status"], retry: false, queryFn: () => callWhatsApp({ action: "connection" }) as Promise<{ missing: string[]; phone?: { display_phone_number: string; verified_name: string; status: string }; receiving?: boolean }> });
}

export function useWhatsAppReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { phone: string; text: string }) => callWhatsApp({ action: "reply", ...args }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-inbox"] });
      qc.invalidateQueries({ queryKey: ["whatsapp-messages"] });
    },
  });
}

/** The number's templates; `missing` names any settings not yet added. */
export function useWhatsAppTemplates() {
  return useQuery({
    queryKey: ["whatsapp-templates"],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => callWhatsApp({ action: "templates" }) as Promise<{ missing: string[]; templates: Template[] }>,
    refetchInterval: 60_000,
  });
}

export interface SendResult {
  sent: number;
  warning?: string;
  failed: { name?: string; phone: string; error: string }[];
}

export function useSendTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { template: Template; recipients: Recipient[] }) =>
      callWhatsApp({
        action: "send",
        template: { name: args.template.name, language: args.template.language },
        recipients: args.recipients,
      }) as Promise<SendResult>,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-broadcasts"] });
      qc.invalidateQueries({ queryKey: ["whatsapp-inbox"] });
      qc.invalidateQueries({ queryKey: ["whatsapp-messages"] });
      qc.invalidateQueries({ queryKey: ["db-enquiries"] });
      qc.invalidateQueries({ queryKey: ["db-activity"] });
    },
  });
}

export interface Broadcast {
  id: string;
  created_at: string;
  template_name: string;
  preview: string | null;
  total: number;
  sent: number;
  failed: number;
}

/** Past sends, newest first; null before the database update. */
export function useBroadcasts() {
  return useQuery({
    queryKey: ["whatsapp-broadcasts"],
    queryFn: async (): Promise<Broadcast[] | null> => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_broadcasts")
        .select("id, created_at, template_name, preview, total, sent, failed")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) {
        if (error.code === "42P01" || error.code === "PGRST205" || /whatsapp_broadcasts/.test(error.message ?? "")) return null;
        throw error;
      }
      return data ?? [];
    },
  });
}

/** Who one send didn't reach, and why. */
export function useBroadcastFailures(broadcastId: string | null) {
  return useQuery({
    queryKey: ["whatsapp-broadcast-failures", broadcastId],
    enabled: !!broadcastId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_broadcast_recipients")
        .select("id, name, phone, error")
        .eq("broadcast_id", broadcastId)
        .eq("status", "failed")
        .order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string | null; phone: string; error: string | null }[];
    },
  });
}
