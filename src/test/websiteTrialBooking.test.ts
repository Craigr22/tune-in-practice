import { describe, expect, it } from "vitest";
import { placesTaken, trialInstant, trialLocal, websiteTrialBooking } from "@/lib/classes";

describe("website and staff trial availability", () => {
  const now = Date.parse("2027-01-01T10:00:00Z");
  const row = { id: "web", created_at: "2027-01-01T09:55:00Z", student_name: "Demo",
    phone: "9821111111", student_age: 8, status: "pending", razorpay_payment_id: null };
  it("round trips a 12:15 am India trial to the previous UTC day", () => {
    expect(trialInstant("2027-01-10", "00:15")).toBe("2027-01-09T18:45:00.000Z");
    expect(trialLocal("2027-01-09T18:45:00.000Z")).toEqual({ on_date: "2027-01-10", start_time: "00:15:00" });
  });
  it("includes a current checkout hold but not an expired one or failed order", () => {
    expect(websiteTrialBooking(row, now)?.website).toBe("pending");
    expect(websiteTrialBooking({ ...row, created_at: "2027-01-01T09:45:00Z" }, now)).toBeNull();
    expect(websiteTrialBooking({ ...row, status: "error" }, now)).toBeNull();
  });
  it("counts a paid booking even if it needs review", () => {
    const paid = websiteTrialBooking({ ...row, created_at: "2026-12-30T00:00:00Z", status: "error", razorpay_payment_id: "payment" }, now)!;
    expect(paid.website).toBe("paid");
    expect(placesTaken([paid])).toBe(1);
  });
});
