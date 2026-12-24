/**
 * The calendar by room: each room's week, one above the other, so classes
 * in different rooms at the same time don't squeeze each other, and each
 * one has room to say what it is.
 */
import { addDays, format, parse, startOfWeek } from "date-fns";

export interface RoomEntry {
  key: string;
  kind: "class" | "trial";
  room: string | null;
  /** "2027-01-12" */
  date: string;
  /** "16:00:00" */
  start: string;
  durationMin: number;
  code: string | null;
  instrument: string;
  /** "Kids · Ages 6–9 · Beginner", or null when there's nothing to say. */
  details: string | null;
  teacher: string | null;
  /** "3/6 students", "2 of 6 places taken". */
  places: string | null;
  cancelled: boolean;
  completed: boolean;
}

export interface RoomWeek {
  room: string;
  days: { date: string; entries: RoomEntry[] }[];
}

export const NO_ROOM = "No room yet";

const iso = (d: Date) => format(d, "yyyy-MM-dd");

/** The Monday of the week a date falls in. */
export function weekOf(date: Date | string): string {
  const d = typeof date === "string" ? parse(date, "yyyy-MM-dd", new Date()) : date;
  return iso(startOfWeek(d, { weekStartsOn: 1 }));
}

/** Monday to Sunday of the week starting on `monday`. */
export function weekDates(monday: string): string[] {
  const start = parse(monday, "yyyy-MM-dd", new Date());
  return Array.from({ length: 7 }, (_, i) => iso(addDays(start, i)));
}

/** Who a class is for, its ages and level, in one line. */
export function classDetails(audience?: string | null, ages?: string | null, level?: string | null): string | null {
  return [audience, ages, level].filter(Boolean).join(" · ") || null;
}

/**
 * Each room's week: rooms by name, with classes that have no room last; each
 * day's classes and trials by start time. Only rooms with something on that
 * week are shown.
 */
export function roomWeeks(entries: RoomEntry[], dates: string[]): RoomWeek[] {
  const inWeek = entries.filter((e) => dates.includes(e.date));
  const rooms = [...new Set(inWeek.map((e) => e.room ?? NO_ROOM))].sort((a, b) =>
    a === NO_ROOM ? 1 : b === NO_ROOM ? -1 : a.localeCompare(b, undefined, { numeric: true }),
  );
  return rooms.map((room) => ({
    room,
    days: dates.map((date) => ({
      date,
      entries: inWeek
        .filter((e) => (e.room ?? NO_ROOM) === room && e.date === date)
        .sort((a, b) => a.start.localeCompare(b.start) || (a.code ?? "").localeCompare(b.code ?? "")),
    })),
  }));
}
