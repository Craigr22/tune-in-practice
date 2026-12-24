import { describe, expect, it } from "vitest";
import { classDetails, NO_ROOM, roomWeeks, weekDates, weekOf, type RoomEntry } from "@/lib/roomWeek";

const entry = (over: Partial<RoomEntry>): RoomEntry => ({
  key: Math.random().toString(), kind: "class", room: "Room 1", date: "2027-01-12", start: "16:00:00", durationMin: 60,
  code: "BAMVN08", instrument: "Violin", details: null, teacher: null, places: null, cancelled: false, completed: false, ...over,
});

describe("the calendar by room", () => {
  it("runs Monday to Sunday", () => {
    expect(weekOf("2027-01-14")).toBe("2027-01-11");
    expect(weekOf("2027-01-17")).toBe("2027-01-11");
    expect(weekDates("2027-01-11")).toEqual([
      "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17",
    ]);
  });

  it("puts each room's week one above the other, each day's classes by time", () => {
    const dates = weekDates("2027-01-11");
    const weeks = roomWeeks([
      entry({ room: "Room 2", code: "BAMGT01", start: "18:00:00", date: "2027-01-14" }),
      entry({ room: "Room 1", code: "BAMVN07", start: "17:00:00" }),
      entry({ room: "Room 1", code: "BAMVN08", start: "16:00:00" }),
      entry({ room: null, code: "BAMUK01", date: "2027-01-13" }),
      entry({ room: "Room 3", date: "2027-01-19" }), // next week
    ], dates);
    expect(weeks.map((w) => w.room)).toEqual(["Room 1", "Room 2", NO_ROOM]);
    expect(weeks[0].days[1].entries.map((e) => e.code)).toEqual(["BAMVN08", "BAMVN07"]);
    expect(weeks[0].days[0].entries).toEqual([]);
    expect(weeks[1].days[3].entries.map((e) => e.code)).toEqual(["BAMGT01"]);
  });

  it("says who a class is for, its ages and level in one line", () => {
    expect(classDetails("Kids", "Ages 6–9", "Beginner")).toBe("Kids · Ages 6–9 · Beginner");
    expect(classDetails("Adults", null, null)).toBe("Adults");
    expect(classDetails(null, null, null)).toBeNull();
  });
});
