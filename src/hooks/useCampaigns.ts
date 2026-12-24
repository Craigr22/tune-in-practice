import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { callWhatsApp, type SendResult } from "@/hooks/useWhatsAppSender";
import { toWhatsAppNumber, type AudienceFilter, type BlankRule, type Recipient } from "@/lib/broadcast";

export interface Campaign {
  id: string;
  created_at: string;
  updated_at: string;
  name: string;
  template_name: string;
  language: string;
  rules: Record<string, BlankRule>;
  audience: AudienceFilter;
  picture_path: string | null;
  media_name: string | null;
  stage_size: number;
  status: "ready" | "sending" | "paused" | "done" | "stopped";
  stages: number;
  sent: number;
  failed: number;
}

export interface CampaignStage {
  id: string;
  created_at: string;
  total: number;
  sent: number;
  failed: number;
}

/** Campaigns don't exist until their migration runs; until then there are none. */
const notMigrated = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "42703" || /whatsapp_campaigns|campaign_id/.test(e.message ?? ""));

/** Campaigns, newest first; null before the database update. */
export function useCampaigns() {
  return useQuery({
    queryKey: ["whatsapp-campaigns"],
    refetchInterval: 30_000,
    queryFn: async (): Promise<Campaign[] | null> => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_campaigns").select("*").order("created_at", { ascending: false }).limit(50);
      if (error) {
        if (notMigrated(error)) return null;
        throw error;
      }
      return data ?? [];
    },
  });
}

/** Each campaign's stages (its broadcasts), oldest first. */
export function useCampaignStages(campaignIds: string[]) {
  return useQuery({
    queryKey: ["whatsapp-campaign-stages", campaignIds],
    enabled: campaignIds.length > 0,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Record<string, CampaignStage[]>> => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_broadcasts").select("id, created_at, total, sent, failed, campaign_id")
        .in("campaign_id", campaignIds).order("created_at");
      if (error) {
        if (notMigrated(error)) return {};
        throw error;
      }
      const out: Record<string, CampaignStage[]> = {};
      for (const b of data ?? []) (out[b.campaign_id] ??= []).push(b);
      return out;
    },
  });
}

/** Every number a campaign has tried, so the next stage goes to new people. */
export function useCampaignTried(campaignId: string, stageIds: string[]) {
  return useQuery({
    queryKey: ["whatsapp-campaign-tried", campaignId, stageIds],
    queryFn: async (): Promise<Set<string>> => {
      const tried = new Set<string>();
      for (let i = 0; i < stageIds.length; i += 50) {
        for (let from = 0; ; from += 1000) {
          const { data, error } = await (supabase as any)
            .from("whatsapp_broadcast_recipients").select("phone")
            .in("broadcast_id", stageIds.slice(i, i + 50)).order("id").range(from, from + 999);
          if (error) throw error;
          for (const r of data ?? []) {
            const n = toWhatsAppNumber(r.phone);
            if (n) tried.add(n);
          }
          if (!data || data.length < 1000) break;
        }
      }
      return tried;
    },
  });
}

const refresh = (qc: ReturnType<typeof useQueryClient>) => {
  for (const key of ["whatsapp-campaigns", "whatsapp-campaign-stages", "whatsapp-campaign-tried", "whatsapp-broadcasts",
    "whatsapp-delivery-counts", "whatsapp-inbox", "whatsapp-messages", "db-enquiries", "db-activity"]) {
    qc.invalidateQueries({ queryKey: [key] });
  }
};

export type NewCampaign = Pick<Campaign, "name" | "template_name" | "language" | "rules" | "audience" | "picture_path" | "media_name" | "stage_size">;

export function useCreateCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: NewCampaign): Promise<Campaign> => {
      const { data, error } = await (supabase as any).from("whatsapp_campaigns").insert(c).select("*").single();
      if (error) {
        if (notMigrated(error)) throw new Error("Campaigns need this update's database changes. Ask Lovable to apply the latest migration.");
        throw error;
      }
      return data;
    },
    onSuccess: () => refresh(qc),
  });
}

/** Send a campaign's next stage. The server sends only to people it hasn't tried, up to the stage size, then stops. */
export function useSendStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { campaign: Pick<Campaign, "id" | "template_name" | "language">; recipients: Recipient[] }) =>
      callWhatsApp({
        action: "send",
        campaign_id: args.campaign.id,
        template: { name: args.campaign.template_name, language: args.campaign.language },
        recipients: args.recipients,
      }) as Promise<SendResult & { skipped?: number; done?: boolean }>,
    onSettled: () => refresh(qc),
  });
}

export function useSetCampaignStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "done" | "stopped" | "paused" }) => {
      const { error } = await (supabase as any).from("whatsapp_campaigns")
        .update({ status, updated_at: new Date().toISOString() }).eq("id", id).neq("status", "sending");
      if (error) throw error;
    },
    onSuccess: () => refresh(qc),
  });
}
