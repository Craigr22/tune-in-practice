import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { phoneKey } from "@/lib/people";

export interface ForwardSettings {
  destination_phone: string | null;
  destination_name: string | null;
  linked_at: string | null;
  link_code: string | null;
  link_code_expires_at: string | null;
  alert_sent_at: string | null;
}

export interface ForwardTask {
  id: string;
  customer_phone: string;
  customer_name: string | null;
  kind: string;
  body: string | null;
  received_at: string;
  status: "waiting" | "sending" | "sent" | "failed" | "expired";
  attempted_at: string | null;
  error: string | null;
}

const db = supabase as any;

/** Which phone messages are passed on to, null before the database update is applied. */
export function useForwardSettings() {
  return useQuery({
    queryKey: ["whatsapp-forward-settings"],
    refetchInterval: 5_000,
    queryFn: async (): Promise<ForwardSettings | null> => {
      const { data, error } = await db.from("whatsapp_forward_settings")
        .select("destination_phone, destination_name, linked_at, link_code, link_code_expires_at, alert_sent_at").maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
  });
}

/** When the linked phone last wrote to BAM: forwards only reach it for 24 hours after that. */
export function useForwardPhoneLastWrote(phone: string | null | undefined) {
  const key = phoneKey(phone);
  return useQuery({
    queryKey: ["whatsapp-forward-last-wrote", key],
    enabled: !!key && key.length === 10,
    refetchInterval: 30_000,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await db.from("whatsapp_messages").select("sent_at")
        .eq("phone_key", key).eq("direction", "in").eq("source", "live")
        .order("sent_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data?.sent_at ?? null;
    },
  });
}

/** The latest messages passed on, or waiting to be. */
export function useForwardTasks() {
  return useQuery({
    queryKey: ["whatsapp-forwards"],
    refetchInterval: 15_000,
    queryFn: async (): Promise<ForwardTask[]> => {
      const { data, error } = await db.from("whatsapp_forwards")
        .select("id, customer_phone, customer_name, kind, body, received_at, status, attempted_at, error")
        .order("received_at", { ascending: false }).order("id").limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useNewLinkCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<string> => {
      const { data, error } = await db.rpc("whatsapp_forward_new_code");
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["whatsapp-forward-settings"] }),
  });
}

export function useStopForwarding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("whatsapp_forward_unlink");
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-forward-settings"] });
      qc.invalidateQueries({ queryKey: ["whatsapp-forwards"] });
    },
  });
}
