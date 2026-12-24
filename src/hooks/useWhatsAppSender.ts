import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import type { Template } from "../../supabase/functions/_shared/whatsappTemplates";
import { MEDIA, mediaFileProblem, mediaKindOfType, type MediaKind } from "../../supabase/functions/_shared/whatsappMedia";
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
    mutationFn: (args: { phone: string; text: string; media?: AddedMedia | null }) =>
      callWhatsApp({
        action: "reply",
        phone: args.phone,
        text: args.text,
        ...(args.media ? { media_path: args.media.path, media_name: args.media.name } : {}),
      }) as Promise<{ ok: true; wamid: string; warning?: string }>,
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
    mutationFn: (args: { template: Template; recipients: Recipient[]; media?: AddedMedia | null }) =>
      callWhatsApp({
        action: "send",
        template: { name: args.template.name, language: args.template.language },
        ...(args.media ? { picture_path: args.media.path, media_name: args.media.name } : {}),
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

/** A file added to send: its name in storage, what kind it is, its own name, and a local copy to preview. */
export interface AddedMedia {
  path: string;
  kind: MediaKind;
  name: string;
  preview: string;
}

/**
 * Store a file to send on WhatsApp, in the private whatsapp_media bucket:
 * a template's header file ("broadcasts/") or a reply's ("replies/").
 * Meta's limits decide what's allowed; `only` narrows it to one kind, for a
 * template header. The send function gives Meta a signed link to it.
 */
export function useAddWhatsAppMedia(folder: "broadcasts" | "replies") {
  return useMutation({
    mutationFn: async ({ file, only }: { file: File; only?: MediaKind | null }): Promise<AddedMedia> => {
      const problem = mediaFileProblem(file);
      if (problem) throw new Error(problem);
      const kind = mediaKindOfType(file.type)!;
      if (only && kind !== only) throw new Error(`This template needs a ${MEDIA[only].label}`);
      const path = `${folder}/${crypto.randomUUID()}.${MEDIA[kind].types[file.type.toLowerCase()]}`;
      const { error } = await supabase.storage
        .from("whatsapp_media")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        if (/bucket not found/i.test(error.message ?? "")) throw new Error("Sending files isn't switched on yet: the database update hasn't been applied.");
        if (/mime type|not supported|exceeded|too large|payload/i.test(error.message ?? "")) {
          throw new Error("Sending videos, audio and documents isn't switched on yet: ask Lovable to apply the latest migration. Pictures already work.");
        }
        throw error;
      }
      return { path, kind, name: file.name, preview: URL.createObjectURL(file) };
    },
  });
}

/** A short-lived link to show a sent file in the portal; null while loading or if it's gone. */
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
