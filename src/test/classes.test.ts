import { describe, it, expect } from "vitest";
import {
  ageLabel,
  websitePlaces,
  agesFor,
  parseAges,
  clock, timeRange, outsideHours, longDate, weeklyDates, indiaNow, placesTaken, trialState,
  instrumentKey, placesLine, type TrialClass, type TrialBooking,
} from "@/lib/classes";

const booking = (status: TrialBooking["status"], i = 0): TrialBooking => ({
  id: `b${i}`, created_at: `2027-01-01T00:00:0${i}Z`, name: "A", phone: "9820012345",
  category: null, kid_age: null, source: "phone", status, notes: null,
});

const trial = (over: Partial<TrialClass> = {}): TrialClass => ({
  id: "t1", instrument_id: "i", location_id: null, teacher_id: null,
  on_date: "2027-01-17", start_time: "10:00:00", duration_min: 60, places: 4,
  is_open: true, notes: null, trial_bookings: [], ...over,
});

describe("times, in India time as stored", () => {
  it("reads a clock time", () => {
    expect(clock("22:00:00")).toBe("10:00 pm");
    expect(clock("00:30")).toBe("12:30 am");
    expect(clock("12:00")).toBe("12:00 pm");
    expect(clock("14:15")).toBe("2:15 pm");
  });

  it("gives a range, naming am or pm once unless it crosses noon", () => {
    expect(timeRange("13:00:00", 60)).toBe("1:00–2:00 pm");
    expect(timeRange("11:30:00", 60)).toBe("11:30 am–12:30 pm");
    expect(timeRange("22:00:00", 60)).toBe("10:00–11:00 pm");
  });

  it("flags a class outside 7 am to 10 pm, which is usually a typo", () => {
    expect(outsideHours("22:00", 60)).toBe(true); // a 10 pm trial
    expect(outsideHours("21:00", 60)).toBe(false); // ends at 10 pm exactly
    expect(outsideHours("06:30", 60)).toBe(true);
    expect(outsideHours("10:00", 60)).toBe(false);
  });

  it("writes a date with its weekday", () => {
    expect(longDate("2027-01-17")).toBe("Sun 17 Jan 2027");
    expect(longDate("2027-01-12")).toBe("Tue 12 Jan 2027");
  });

  it("knows India's time whatever the viewer's clock", () => {
    // 16:45 UTC is 22:15 in India.
    expect(indiaNow(new Date("2027-01-17T16:45:00Z"))).toBe("2027-01-17T22:15");
  });
});

describe("a run of weekly trials", () => {
  it("is one class when there's no end date", () => {
    expect(weeklyDates("2027-01-17", null)).toEqual(["2027-01-17"]);
  });

  it("runs every week to the end date, including it", () => {
    const d = weeklyDates("2027-01-17", "2027-04-04");
    expect(d).toHaveLength(12);
    expect(d[0]).toBe("2027-01-17");
    expect(d[1]).toBe("2027-01-24");
    expect(d[11]).toBe("2027-04-04");
  });

  it("stops at a cap rather than running away", () => {
    expect(weeklyDates("2027-01-03", "2030-01-01", 52)).toHaveLength(52);
  });
});

describe("places on a trial", () => {
  it("are held by everyone but those who cancelled", () => {
    expect(placesTaken([booking("booked", 1), booking("attended", 2), booking("no_show", 3), booking("cancelled", 4)])).toBe(3);
  });

  it("is open when it has room and hasn't started", () => {
    expect(trialState(trial(), "2027-01-17T09:59")).toBe("open");
  });

  it("is full when every place is taken, counting none that were cancelled", () => {
    const four = [1, 2, 3, 4].map((i) => booking("booked", i));
    expect(trialState(trial({ trial_bookings: four }), "2027-01-10T09:00")).toBe("full");
    expect(trialState(trial({ trial_bookings: [...four.slice(0, 3), booking("cancelled", 5)] }), "2027-01-10T09:00")).toBe("open");
  });

  it("is closed when BAM closes it, though people stay booked", () => {
    expect(trialState(trial({ is_open: false, trial_bookings: [booking("booked")] }), "2027-01-10T09:00")).toBe("closed");
  });

  it("can still take a walk-in once started, until it ends", () => {
    expect(trialState(trial(), "2027-01-17T10:30")).toBe("started");
    expect(trialState(trial(), "2027-01-17T11:00")).toBe("past");
  });

  it("handles one that runs past midnight", () => {
    const late = trial({ start_time: "23:30:00", duration_min: 60 });
    expect(trialState(late, "2027-01-17T23:59")).toBe("started");
    expect(trialState(late, "2027-01-18T00:29")).toBe("started");
    expect(trialState(late, "2027-01-18T00:30")).toBe("past");
  });

  it("says how full it is", () => {
    expect(placesLine(1, 4)).toBe("1 of 4 places taken");
    expect(placesLine(4, 4)).toBe("Full · 4 of 4 places");
    expect(placesLine(2, 0)).toBe("2 booked");
  });
});

describe("which instrument", () => {
  it("matches by name, whatever the case", () => {
    expect(instrumentKey("Violin")).toBe("violin");
    expect(instrumentKey("Guitar (acoustic)")).toBe("guitar");
    expect(instrumentKey("UKULELE")).toBe("ukulele");
    expect(instrumentKey("Early Music")).toBe("early");
    expect(instrumentKey("Piano")).toBeNull();
    expect(instrumentKey(null)).toBeNull();
  });
});

describe("ages on a class", () => {
  it("names the range the way the website shows it", () => {
    expect(ageLabel(6, 9)).toBe("Ages 6–9");
    expect(ageLabel(9, null)).toBe("Ages 9+");
    expect(ageLabel(null, 9)).toBe("Up to age 9");
    expect(ageLabel(6, 6)).toBe("Age 6");
    expect(ageLabel(null, null)).toBeNull();
    expect(ageLabel(undefined, undefined)).toBeNull();
  });

  it("reads the form's two boxes, empty meaning no limit", () => {
    expect(parseAges("6", "9")).toEqual({ min_age: 6, max_age: 9 });
    expect(parseAges("9", "")).toEqual({ min_age: 9, max_age: null });
    expect(parseAges(" ", "")).toEqual({ min_age: null, max_age: null });
  });

  it("refuses ages that can't be saved", () => {
    expect(parseAges("10", "9")).toHaveProperty("error");
    expect(parseAges("0", "")).toHaveProperty("error");
    expect(parseAges("6.5", "")).toHaveProperty("error");
    expect(parseAges("", "120")).toHaveProperty("error");
  });
});

describe("ages only for kids", () => {
  it("keeps a kids' class's ages and drops anyone else's", () => {
    expect(agesFor("Kids", "6", "9")).toEqual({ min_age: 6, max_age: 9 });
    expect(agesFor("Adults", "6", "9")).toEqual({ min_age: null, max_age: null });
    expect(agesFor("none", "9", "")).toEqual({ min_age: null, max_age: null });
    expect(agesFor("Kids", "10", "9")).toHaveProperty("error");
  });
});

describe("places offered on the website", () => {
  it("offers half a class first, then the rest once that half is down to its last place", () => {
    const shown = [0, 1, 2, 3, 4, 5, 6].map((taken) => websitePlaces(6, taken, true).left);
    expect(shown).toEqual([3, 2, 4, 3, 2, 1, 0]);
    expect(websitePlaces(6, 0, true).firstHalf).toBe(true);
    expect(websitePlaces(6, 2, true).firstHalf).toBe(false);
  });

  it("offers every place with halves off, and handles small classes", () => {
    expect(websitePlaces(6, 0, false).left).toBe(6);
    expect(websitePlaces(5, 0, true).left).toBe(3);
    expect(websitePlaces(1, 0, true).left).toBe(1);
    expect(websitePlaces(6, 7, true).left).toBe(0);
  });
});
