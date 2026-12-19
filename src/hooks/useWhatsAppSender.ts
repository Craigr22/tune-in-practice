import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { PICTURE_MAX_BYTES, PICTURE_TYPES, type Template } from "../../supabase/functions/_shared/whatsappTemplates";
import type { Recipient } from "@/lib/broadcast";
import type { AccountHealth } from "@/lib/whatsappDelivery";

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
  return useQuery({ queryKey: ["whatsapp-status"], retry: false, queryFn: () => callWhatsApp({ action: "connection" }) as Promise<{ missing: string[]; phone?: { display_phone_number: string; verified_name: string; status: string }}> });
}

/** Meta's own view of whether BAM can send. Only fetched when asked for. */
export function useWhatsAppHealth() {
  return useQuery({
    queryKey: ["whatsapp-health"],
    enabled: false,
    retry: false,
    queryFn: () => callWhatsApp({ action: "health" }) as Promise<AccountHealth>,
  });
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
    mutationFn: (args: { template: Template; recipients: Recipient[]; picturePath?: string | null }) =>
      callWhatsApp({
        action: "send",
        template: { name: args.template.name, language: args.template.language },
        ...(args.picturePath ? { picture_path: args.picturePath } : {}),
        recipients: args.recipients,
      }) as Promise<SendResult>,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-broadcasts"] });
      qc.invalidateQueries({ queryKey: ["whatsapp-delivery-counts"] });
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

/** A picture added for a template: its name in storage, and a local copy to preview. */
export interface AddedPicture {
  path: string;
  preview: string;
}

/**
 * Store a picture for a template that has one, in the private pictures
 * bucket. JPEG or PNG, 5 MB at most: Meta's limits. The send function
 * gives Meta a signed link to it.
 */
export function useAddWhatsAppPicture() {
  return useMutation({
    mutationFn: async (file: File): Promise<AddedPicture> => {
      if (!PICTURE_TYPES.includes(file.type)) throw new Error("Choose a JPEG or PNG picture");
      if (file.size > PICTURE_MAX_BYTES) throw new Error("The picture must be 5 MB or smaller");
      const path = `broadcasts/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : "jpg"}`;
      const { error } = await supabase.storage
        .from("whatsapp_media")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        if (/bucket not found/i.test(error.message ?? "")) throw new Error("Sending pictures isn't switched on yet: the database update hasn't been applied.");
        throw error;
      }
      return { path, preview: URL.createObjectURL(file) };
    },
  });
}

/** A short-lived link to show a sent picture in the portal; null while loading or if it's gone. */
export function useSentPictureLink(path: string | null | undefined) {
  return useQuery({
    queryKey: ["whatsapp-picture", path],
    enabled: !!path,
    staleTime: 50 * 60_000,
    retry: false,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.storage.from("whatsapp_media").createSignedUrl(path!, 60 * 60);
      if (error) return null;
      return data?.signedUrl ?? null;
    },
  });
}
