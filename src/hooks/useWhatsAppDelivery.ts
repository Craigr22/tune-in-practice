import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { furthest, type Outcome } from "@/lib/whatsappDelivery";

/** These arrive by migration; before then there's simply nothing reported. */
const notMigrated = (e: { code?: string; message?: string }) => e.code === "42P01" || e.code === "PGRST205";

/** When Meta's latest report came in, or null when none ever has. */
export function useLastDeliveryReport() {
  return useQuery({
    queryKey: ["whatsapp-last-report"],
    refetchInterval: 30_000,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_statuses").select("received_at").order("received_at", { ascending: false }).limit(1).maybeSingle();
      if (error) {
        if (notMigrated(error)) return null;
        throw error;
      }
      return data?.received_at ?? null;
    },
  });
}

export interface DeliveryCounts {
  broadcast_id: string;
  reached: number;
  read: number;
  failed: number;
  waiting: number;
}

/** How each of these sends went, by its id. Empty before the database update. */
export function useDeliveryCounts(broadcastIds: string[]) {
  return useQuery({
    queryKey: ["whatsapp-delivery-counts", broadcastIds],
    enabled: broadcastIds.length > 0,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Record<string, DeliveryCounts>> => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_broadcast_counts").select("*").in("broadcast_id", broadcastIds);
      if (error) {
        if (notMigrated(error)) return {};
        throw error;
      }
      return Object.fromEntries((data ?? []).map((c: DeliveryCounts) => [c.broadcast_id, c]));
    },
  });
}

export interface RecipientOutcome {
  id: string;
  name: string | null;
  phone: string;
  outcome: Outcome;
  error_code: number | null;
  error: string | null;
}

/** What became of one send, person by person. */
export function useBroadcastOutcomes(broadcastId: string | null) {
  return useQuery({
    queryKey: ["whatsapp-broadcast-outcomes", broadcastId],
    enabled: !!broadcastId,
    refetchInterval: 30_000,
    queryFn: async (): Promise<RecipientOutcome[]> => {
      const { data, error } = await (supabase as any)
        .from("whatsapp_broadcast_outcomes")
        .select("id, name, phone, outcome, error_code, error")
        .eq("broadcast_id", broadcastId).order("name").order("id").limit(1000);
      if (!error) return data ?? [];
      if (!notMigrated(error)) throw error;
      // Before the database update, what's known is whether Meta took it.
      const old = await (supabase as any)
        .from("whatsapp_broadcast_recipients").select("id, name, phone, status, error")
        .eq("broadcast_id", broadcastId).order("name").limit(1000);
      if (old.error) throw old.error;
      return (old.data ?? []).map((r: any) => ({ ...r, outcome: r.status === "failed" ? "failed" : "accepted", error_code: null }));
    },
  });
}

/** How far each of these messages got, by message reference. */
export function useMessageOutcomes(wamids: string[]) {
  return useQuery({
    queryKey: ["whatsapp-message-outcomes", wamids],
    enabled: wamids.length > 0,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Record<string, { outcome: Outcome; error_code: number | null; error: string | null }>> => {
      const rows: { wamid: string; status: string; error_code: number | null; error: string | null }[] = [];
      // The references are long and go in the address, so a few at a time.
      for (let i = 0; i < wamids.length; i += 40) {
        const { data, error } = await (supabase as any)
          .from("whatsapp_statuses").select("wamid, status, error_code, error").in("wamid", wamids.slice(i, i + 40));
        if (error) {
          if (notMigrated(error)) return {};
          throw error;
        }
        rows.push(...(data ?? []));
      }
      return Object.fromEntries([...new Set(rows.map((r) => r.wamid))].map((id) => {
        const mine = rows.filter((r) => r.wamid === id);
        const failed = mine.find((r) => r.status === "failed");
        return [id, { outcome: furthest(mine.map((r) => r.status)), error_code: failed?.error_code ?? null, error: failed?.error ?? null }];
      }));
    },
  });
}
