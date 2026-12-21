// Which website bookings take a place in a class.
//
// The same rule is in website_timetable, website_trials and the guard on
// website_bookings: change them together.
//
// No imports, so the portal's tests can check it without Deno.

/** How long a started, unpaid booking holds its place. */
export const HOLD_MINUTES = 15;

export interface PlaceRow {
  status: string;
  created_at: string;
  razorpay_payment_id?: string | null;
}

/** When a booking's hold on its place ends, in milliseconds. */
export const holdEnds = (b: Pick<PlaceRow, "created_at">) => Date.parse(b.created_at) + HOLD_MINUTES * 60_000;

/** Whether a booking takes a place right now. */
export function takesPlace(kind: "join" | "trial", b: PlaceRow, now = Date.now()): boolean {
  if (b.status === "pending" && holdEnds(b) > now) return true;
  // A paid join takes its place as an enrolment, counted separately; a paid
  // trial has only its booking to show for it.
  return kind === "trial" ? !!b.razorpay_payment_id : b.status === "processing";
}
