import type { RenewalRow } from "./financeModel";

export function renewalPayment(r: RenewalRow, today: string) {
  return {
    studentId: r.student.id,
    batchId: r.batchId,
    amount: r.student.feeAmount,
    // An expired pack renews from today, not from a date already gone.
    periodStart: r.status === "expired" ? today : r.nextPeriod.start,
    periodEnd: r.status === "expired" ? undefined : r.nextPeriod.end,
  };
}
