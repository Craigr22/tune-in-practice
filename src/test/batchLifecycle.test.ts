import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), in: vi.fn(), update: vi.fn(), eq: vi.fn() }));
vi.mock("@/lib/db", () => ({ supabase: { from: mocks.from } }));
import { cancelEmptyBatch } from "@/lib/batchLifecycle";

describe("cancel an empty batch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.eq.mockResolvedValue({ error: null });
    mocks.update.mockReturnValue({ eq: mocks.eq });
    mocks.from.mockImplementation((table) => table === "enrollments"
      ? { select: () => ({ eq: () => ({ in: mocks.in }) }) }
      : { update: mocks.update });
  });

  it("cancels a batch after all its students have been removed without deleting history", async () => {
    mocks.in.mockResolvedValue({ count: 0, error: null });
    await cancelEmptyBatch("empty-batch");
    expect(mocks.in).toHaveBeenCalledWith("status", ["active", "paused"]);
    expect(mocks.update).toHaveBeenCalledWith({ is_active: false });
    expect(mocks.eq).toHaveBeenCalledWith("id", "empty-batch");
  });

  it("does not cancel while an active or paused student remains", async () => {
    mocks.in.mockResolvedValue({ count: 1, error: null });
    await expect(cancelEmptyBatch("occupied-batch")).rejects.toThrow("Remove all students");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("does not cancel if the student check fails", async () => {
    mocks.in.mockResolvedValue({ count: null, error: new Error("Network error") });
    await expect(cancelEmptyBatch("batch")).rejects.toThrow("Network error");
    expect(mocks.update).not.toHaveBeenCalled();
  });
});