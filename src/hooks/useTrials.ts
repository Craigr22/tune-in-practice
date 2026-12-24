import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { indiaNow, trialInstant, trialLocal, websiteTrialBooking } from "@/lib/classes";
import type { TrialBooking, TrialClass } from "@/lib/classes";

/** Tolerate the page being opened before its migration has run. */
const missing = (e: { code?: string; message?: string } | null) =>
  !!e && (["42P01", "42703", "PGRST200", "PGRST204", "PGRST205"].includes(e.code ?? ""));

/** Postgres's own message, without its prefixes, is the one to show. */
function friendly(e: { message?: string; code?: string }): Error {
  if (e.code === "23505") return new Error("There's already a trial for that instrument at that time. Change its places instead.");
  if (e.code === "23503") return new Error("This trial has bookings, so it can't be deleted. Close it instead.");
  if (e.code === "PGRST204" && /audience|min_age|max_age/.test(e.message ?? "")) {
    return new Error("Who a trial is for, and its ages, need this update's database changes. Ask Lovable to apply the latest migration.");
  }
  return new Error(e.message ?? "Something went wrong");
}

const SELECT =
  "*, instruments(name), locations(name), teachers(name), trial_bookings(id, created_at, name, phone, category, kid_age, source, status, notes), website_bookings(id, created_at, student_name, phone, student_age, status, razorpay_payment_id)";

/** Trial classes from today on, or the past ones, newest first; null before the database update. */
export function useTrialClasses(past = false, enabled = true, range?: { start:string; end:string }) {
  return useQuery({
    queryKey: ["trial-classes", past, indiaNow().slice(0,10), range],
    refetchInterval: past ? false : 60000,
    enabled,
    queryFn: async (): Promise<TrialClass[] | null> => {
      const today = trialInstant(indiaNow().slice(0, 10), "00:00");
      let q = (supabase as any).from("trial_classes").select(SELECT);
      q = range
        ? q.gte("starts_at", trialInstant(range.start,"00:00")).lte("starts_at", range.end + "T23:59:59.999999+05:30").order("starts_at")
        : past
        ? q.lt("starts_at", today).order("starts_at", { ascending: false }).limit(60)
        : q.gte("starts_at", today).order("starts_at");
      const { data, error } = await q;
      if (error) {
        if (missing(error)) return null;
        throw error;
      }
      return (data ?? []).map((t: any) => ({
        ...t,
        ...trialLocal(t.starts_at),
        website_attempts: (t.website_bookings ?? []).length,
        trial_bookings: [
          ...(t.trial_bookings ?? []),
          ...(t.website_bookings ?? []).map((b: any) => websiteTrialBooking(b)).filter(Boolean),
        ].sort((a: TrialBooking, b: TrialBooking) => a.created_at.localeCompare(b.created_at)),
      }));
    },
  });
}

export interface TrialInput {
  instrument_id: string;
  location_id: string | null;
  teacher_id: string | null;
  start_time: string; // HH:MM:SS
  duration_min: number;
  places: number;
  is_open: boolean;
  notes: string | null;
  /** Left out before the database update, unless someone picks a group. */
  audience?: string | null;
  min_age?: number | null;
  max_age?: number | null;
}

const invalidate = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: ["trial-classes"] });
  qc.invalidateQueries({ queryKey: ["website"] });
};

/**
 * Add a trial on each of these dates. A date that already has a trial for
 * this instrument at this time is left as it is, so repeating is harmless.
 */
export function useAddTrials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ dates, ...values }: TrialInput & { dates: string[] }) => {
      const { start_time, ...rest } = values;
      const instants = dates.map((date) => trialInstant(date, start_time));
      const { data: existing, error: lookupError } = await (supabase as any).from("trial_classes")
        .select("starts_at").eq("instrument_id", rest.instrument_id).in("starts_at", instants);
      if (lookupError) throw friendly(lookupError);
      const taken = new Set((existing ?? []).map((r: { starts_at: string }) => new Date(r.starts_at).toISOString()));
      const rows = instants.filter((instant) => !taken.has(instant)).map((starts_at) => ({ ...rest, starts_at }));
      if (!rows.length) return { added: 0, skipped: instants.length };
      const { data, error } = await (supabase as any).from("trial_classes").insert(rows).select("id");
      if (error) throw friendly(error);
      return { added: data?.length ?? 0, skipped: instants.length - (data?.length ?? 0) };
    },
    onSuccess: () => invalidate(qc),
  });
}

export function useUpdateTrial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, on_date, start_time, ...values }: Partial<TrialInput> & { id: string; on_date?: string }) => {
      const patch = on_date && start_time ? { ...values, starts_at: trialInstant(on_date, start_time) } : values;
      const { error } = await (supabase as any).from("trial_classes").update(patch).eq("id", id);
      if (error) throw friendly(error);
    },
    onSuccess: () => invalidate(qc),
  });
}

export function useDeleteTrial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("trial_classes").delete().eq("id", id);
      if (error) throw friendly(error);
    },
    onSuccess: () => invalidate(qc),
  });
}

export interface BookingInput {
  trial_id: string;
  name: string;
  phone: string;
  source: string;
  category: string | null;
  kid_age: number | null;
  notes: string | null;
}

/** Take a place, through the server's count so the last place can't go twice. */
export function useBookTrial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (b: BookingInput) => {
      const { data, error } = await (supabase as any).rpc("book_trial", {
        _trial_id: b.trial_id,
        _name: b.name,
        _phone: b.phone,
        _source: b.source,
        _category: b.category,
        _kid_age: b.kid_age,
        _notes: b.notes,
      });
      if (error) throw friendly(error);
      return data as string;
    },
    onSuccess: () => {
      invalidate(qc);
      qc.invalidateQueries({ queryKey: ["db-enquiries"] });
      qc.invalidateQueries({ queryKey: ["db-activity"] });
    },
  });
}

export function useSetBookingStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TrialBooking["status"] }) => {
      const { error } = await (supabase as any).from("trial_bookings").update({ status }).eq("id", id);
      if (error) throw friendly(error);
    },
    onSuccess: () => invalidate(qc),
  });
}
