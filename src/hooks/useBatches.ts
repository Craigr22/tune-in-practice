import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { cancelEmptyBatch } from "@/lib/batchLifecycle";

export function useBatches() {
  return useQuery({
    queryKey: ["batches"],
    queryFn: async () => {
      const { data, error } = await supabase.from("batches").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });
}

// One row per batch ("class") with its joins and a live enrolled count.
export function useBatchList() {
  return useQuery({
    queryKey: ["batch-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("batches")
        // Every column, so a class's level, group and whether it's taking
        // students come with it once they exist, without failing before.
        .select("*, teachers(name), instruments(name), locations(name), enrollments(count)")
        // Count the students actually in the class. Without this a paused or
        // dropped enrolment still counted, so a class looked fuller than it is
        // and could read as full with seats free.
        .eq("enrollments.status", "active")
        .order("day_of_week")
        .order("start_time");
      if (error) throw error;
      return (data ?? []).map((b: any) => ({
        ...b,
        enrolled: b.enrollments?.[0]?.count ?? 0,
      }));
    },
  });
}

export type BatchInput = {
  teacher_id: string | null;
  instrument_id: string;
  location_id: string;
  day_of_week: number;
  start_time: string; // "HH:MM:SS"
  duration_min: number;
  max_students: number;
  semester_start: string;
  semester_end: string | null;
  level?: string | null;
  audience?: string | null;
  min_age?: number | null;
  max_age?: number | null;
  open_for_booking?: boolean;
  on_website?: boolean;
  release_in_halves?: boolean;
};

/** Columns added with the Classes page; a save before that database update leaves them out. */
const LATER_COLUMNS = ["level", "audience", "open_for_booking", "min_age", "max_age", "release_in_halves"] as const;

const lacksColumn = (e: { message?: string } | null) =>
  !!e && /column|schema cache/i.test(e.message ?? "") && LATER_COLUMNS.some((c) => (e.message ?? "").includes(`'${c}'`) || (e.message ?? "").includes(`"${c}"`) || (e.message ?? "").includes(`.${c}`));

/** Whether a save says anything with the later columns that would be lost without them. */
const usesLaterColumns = (v: Partial<BatchInput>) =>
  !!v.level || !!v.audience || v.open_for_booking === false || v.min_age != null || v.max_age != null || v.release_in_halves === false;

export function useSaveBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...values }: BatchInput & { id?: string }) => {
      const write = (v: Partial<BatchInput>) =>
        id ? supabase.from("batches").update(v as any).eq("id", id) : supabase.from("batches").insert(v as any);
      let { error } = await write(values);
      if (lacksColumn(error)) {
        if (usesLaterColumns(values)) {
          throw new Error("Level, group, ages and taking new students need this update's database changes. Ask Lovable to apply the latest migration.");
        }
        const rest: Partial<BatchInput> = { ...values };
        for (const c of LATER_COLUMNS) delete rest[c];
        ({ error } = await write(rest));
      }
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["batch-list"] });
      qc.invalidateQueries({ queryKey: ["finance-dataset"] });
      qc.invalidateQueries({ queryKey: ["website"] });
      qc.invalidateQueries({ queryKey: ["batches"] });
      qc.invalidateQueries({ queryKey: ["admin-sessions"] });
    },
  });
}

/** Open or close a class to new students; everyone already in it stays. */
export function useSetBatchOpen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, open }: { id: string; open: boolean }) => {
      const { error } = await supabase.from("batches").update({ open_for_booking: open } as any).eq("id", id);
      if (lacksColumn(error)) throw new Error("Closing a class needs this update's database changes. Ask Lovable to apply the latest migration.");
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["batch-list"] });
      qc.invalidateQueries({ queryKey: ["finance-dataset"] });
      qc.invalidateQueries({ queryKey: ["website"] });
      qc.invalidateQueries({ queryKey: ["batches"] });
    },
  });
}

// Archive / restore a class (soft toggle; sessions and enrollments keep their FK).
export function useSetBatchActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, is_active, requireEmpty }: { id: string; is_active: boolean; requireEmpty?: boolean }) => {
      if (!is_active && requireEmpty) return cancelEmptyBatch(id);
      const { error } = await supabase.from("batches").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["batch-list"] });
      qc.invalidateQueries({ queryKey: ["finance-dataset"] });
      qc.invalidateQueries({ queryKey: ["website"] });
      qc.invalidateQueries({ queryKey: ["batches"] });
      qc.invalidateQueries({ queryKey: ["admin-sessions"] });
    },
  });
}

// Returns active batches for a teacher on a given weekday whose time overlaps the
// proposed slot (excluding one batch id), used to warn about double-booking.
export async function findTeacherClashes(
  teacherId: string,
  dayOfWeek: number,
  startTime: string,
  durationMin: number,
  excludeId?: string,
) {
  const { data, error } = await supabase
    .from("batches")
    .select("id, start_time, duration_min, instruments(name), locations(name)")
    .eq("teacher_id", teacherId)
    .eq("day_of_week", dayOfWeek)
    .eq("is_active", true);
  if (error) throw error;
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const start = toMin(startTime);
  const end = start + durationMin;
  return (data ?? []).filter((b: any) => {
    if (excludeId && b.id === excludeId) return false;
    const bStart = toMin(b.start_time);
    const bEnd = bStart + (b.duration_min || 60);
    return start < bEnd && bStart < end; // overlap
  });
}
