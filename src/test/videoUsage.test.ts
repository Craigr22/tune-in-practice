import { describe, expect, it } from "vitest";
import { usageLabel, videoUsage } from "@/lib/videoUsage";

describe("videoUsage", () => {
  const days = [
    { week_number: 5, day_number: 2, video_ids: ["a"] },
    { week_number: 3, day_number: 1, video_ids: ["a", "b"] },
    { week_number: 4, day_number: 3, video_ids: null },
  ];

  it("lists every day a clip is on, in course order", () => {
    const used = videoUsage(days);
    expect(used.get("a")).toEqual([{ week: 3, day: 1 }, { week: 5, day: 2 }]);
    expect(used.get("b")).toEqual([{ week: 3, day: 1 }]);
    expect(used.has("c")).toBe(false);
  });

  it("labels where a clip is used", () => {
    const used = videoUsage(days);
    expect(usageLabel(used.get("a"))).toBe("Week 3 · Day 1, Week 5 · Day 2");
    expect(usageLabel(used.get("c"))).toBe("Not in the course");
  });

  it("shortens a long list", () => {
    const list = [1, 2, 3, 4, 5].map((w) => ({ week: w, day: 1 }));
    expect(usageLabel(list)).toBe("Week 1 · Day 1, Week 2 · Day 1, Week 3 · Day 1 +2 more");
  });
});
