import { supabase } from "@/lib/db";

// Cancellation retires the batch without deleting lessons or enrolment history.
export async function cancelEmptyBatch(id: string) {
  const { count, error } = await supabase
    .from("enrollments")
    .select("id", { count: "exact", head: true })
    .eq("batch_id", id)
    .in("status", ["active", "paused"]);
  if (error) throw error;
  if (count === null) throw new Error("Couldn't check the class's students. Please try again.");
  if (count > 0) throw new Error("Remove all students, including paused students, before cancelling this batch.");
  const { error: updateError } = await supabase.from("batches").update({ is_active: false }).eq("id", id);
  if (updateError) throw updateError;
}