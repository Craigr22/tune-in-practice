/**
 * Regular classes and trial classes: pure helpers, so they can be tested
 * without a database. All times are India time, as stored.
 */

import { addDaysIso } from "@/lib/date";

export const LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;
export const AUDIENCES = ["Kids", "Adults", "Women only"] as const;

/** The youngest and oldest ages a class can name. */
export const MIN_AGE = 1;
export const MAX_AGE = 99;

/** The ages offered for a kids' class or trial: 3 to 17. */
export const KID_AGES = Array.from({ length: 15 }, (_, i) => i + 3);

/** Only kids' classes and trials have ages; anything else saves none. */
export function agesFor(audience: string, from: string, to: string) {
  return audience === "Kids" ? parseAges(from, to) : { min_age: null, max_age: null };
}

/** "Ages 6–9", "Ages 9+", "Up to age 9", "Age 6", or null when it has none. */
export function ageLabel(min: number | null | undefined, max: number | null | undefined): string | null {
  const lo = min ?? null;
  const hi = max ?? null;
  if (lo == null && hi == null) return null;
  if (lo != null && hi == null) return `Ages ${lo}+`;
  if (lo == null) return `Up to age ${hi}`;
  return lo === hi ? `Age ${lo}` : `Ages ${lo}–${hi}`;
}

/**
 * Reads the two age boxes of a form. Empty boxes mean no limit. Returns the
 * ages, or why they can't be saved.
 */
export function parseAges(from: string, to: string): { min_age: number | null; max_age: number | null } | { error: string } {
  const read = (v: string) => (v.trim() === "" ? null : Number(v));
  const min = read(from);
  const max = read(to);
  const bad = (n: number | null) => n != null && !(Number.isInteger(n) && n >= MIN_AGE && n <= MAX_AGE);
  if (bad(min) || bad(max)) return { error: `Ages must be whole numbers from ${MIN_AGE} to ${MAX_AGE}` };
  if (min != null && max != null && min > max) return { error: "The youngest age is above the oldest" };
  return { min_age: min, max_age: max };
}

/** The instruments the Batches page covers, in the order they're shown; "early" is Early Music. */
export const CLASS_INSTRUMENTS = ["ukulele", "violin", "guitar", "early"] as const;
export type ClassInstrument = (typeof CLASS_INSTRUMENTS)[number];

/** What each is called when the database doesn't have it yet. */
export const INSTRUMENT_LABELS: Record<ClassInstrument, string> = {
  ukulele: "Ukulele", violin: "Violin", guitar: "Guitar", early: "Early Music",
};

/** Early Music is for little ones: a new class for it starts as Kids, ages 3 to 6. */
export const EARLY_MUSIC_DEFAULTS = { audience: "Kids", min_age: "3", max_age: "6" } as const;

export function instrumentKey(name: string | null | undefined): ClassInstrument | null {
  const n = String(name ?? "").toLowerCase();
  return CLASS_INSTRUMENTS.find((k) => n.startsWith(k)) ?? null;
}

/** BAM's opening hours, as minutes after midnight. */
export const OPEN_FROM = 7 * 60;
export const OPEN_UNTIL = 22 * 60;

export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** "22:00:00" → "10:00 pm". */
export function clock(time: string | number): string {
  const total = typeof time === "number" ? time : minutesOf(time);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** "1:00–2:00 pm", or "11:30 am–12:30 pm" when it crosses noon. */
export function timeRange(start: string, durationMin: number): string {
  const from = clock(start);
  const to = clock(minutesOf(start) + durationMin);
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)}–${to}` : `${from}–${to}`;
}

/** Whether a class runs outside BAM's hours, which is usually a typo. */
export function outsideHours(start: string, durationMin: number): boolean {
  const s = minutesOf(start);
  return s < OPEN_FROM || s + durationMin > OPEN_UNTIL;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-17" → "Sun 17 Jan 2027". */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[day]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** The days of the week from Monday, as a school week reads. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const dayName = (dow: number) => DAYS[dow] ?? "";

/**
 * A trial on `first`, then the same weekday each week until `until`
 * (inclusive). No `until` means just the one.
 */
export function weeklyDates(first: string, until: string | null | undefined, max = 52): string[] {
  if (!first) return [];
  const out = [first];
  if (!until) return out;
  for (let d = addDaysIso(first, 7); d <= until && out.length < max; d = addDaysIso(d, 7)) out.push(d);
  return out;
}

/** "YYYY-MM-DDTHH:MM" in India now, whatever the viewer's own clock says. */
export function indiaNow(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16);
}

/** The database stores the instant; editing uses a date and local India time. */
export function trialInstant(date: string, time: string): string {
  return new Date(`${date}T${time.slice(0, 5)}:00+05:30`).toISOString();
}

export function trialLocal(instant: string): { on_date: string; start_time: string } {
  const local = indiaNow(new Date(instant));
  return { on_date: local.slice(0, 10), start_time: local.slice(11) + ":00" };
}

export function websiteTrialBooking(row: {
  id: string; created_at: string; student_name: string; phone: string;
  student_age: number | null; status: string; razorpay_payment_id: string | null;
}, now = Date.now()): TrialBooking | null {
  const paid = !!row.razorpay_payment_id;
  if (!paid && !(row.status === "pending" && new Date(row.created_at).getTime() > now - 900_000)) return null;
  return {
    id: row.id, created_at: row.created_at, name: row.student_name, phone: row.phone,
    category: null, kid_age: row.student_age, source: "website", status: "booked", notes: null,
    website: paid ? "paid" : "pending",
  };
}

export interface TrialBooking {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  category: string | null;
  kid_age: number | null;
  source: string;
  status: "booked" | "attended" | "no_show" | "cancelled";
  notes: string | null;
  /** Paid website reservations or live checkout holds are managed by the payment flow. */
  website?: "paid" | "pending";
}

export interface TrialClass {
  id: string;
  instrument_id: string;
  location_id: string | null;
  teacher_id: string | null;
  on_date: string;
  start_time: string;
  duration_min: number;
  places: number;
  is_open: boolean;
  notes: string | null;
  /** Kids, Adults or Women only; missing before the database update. */
  audience?: string | null;
  /** A kids' trial's ages; missing before the database update. */
  min_age?: number | null;
  max_age?: number | null;
  instruments?: { name: string } | null;
  locations?: { name: string } | null;
  teachers?: { name: string } | null;
  trial_bookings?: TrialBooking[];
  website_attempts?: number;
}

/** Everyone holding a place: booked, came, or didn't come. Cancelled frees it. */
export function placesTaken(bookings: TrialBooking[] | undefined): number {
  return (bookings ?? []).filter((b) => b.status !== "cancelled").length;
}

export type TrialState = "open" | "full" | "closed" | "started" | "past";

/**
 * Where a trial stands for a new booking. Staff can still book once it has
 * started (someone walks in); only once it has ended is it past.
 */
export function trialState(t: TrialClass, now: string = indiaNow()): TrialState {
  const start = `${t.on_date}T${t.start_time.slice(0, 5)}`;
  const endMin = minutesOf(t.start_time) + t.duration_min;
  const end = endMin >= 24 * 60
    ? `${addDaysIso(t.on_date, 1)}T${clockIso(endMin - 24 * 60)}`
    : `${t.on_date}T${clockIso(endMin)}`;
  if (end <= now) return "past";
  if (!t.is_open) return "closed";
  if (placesTaken(t.trial_bookings) >= t.places) return "full";
  if (start <= now) return "started";
  return "open";
}

const clockIso = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export const SOURCES = [
  { key: "phone", label: "Phone call" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "walk_in", label: "Walked in" },
  { key: "website", label: "Website" },
  { key: "other", label: "Other" },
] as const;

export const sourceLabel = (key: string) => SOURCES.find((s) => s.key === key)?.label ?? key;

export const BOOKING_STATUS: Record<TrialBooking["status"], string> = {
  booked: "Booked",
  attended: "Came",
  no_show: "Didn't come",
  cancelled: "Cancelled",
};

/**
 * How many places the website offers for a class, as website_timetable()
 * works it out: with halves on, the first half while it has more than one
 * place left, then the rest. Keep the two in step.
 */
export function websitePlaces(capacity: number, taken: number, halves: boolean): { left: number; firstHalf: boolean } {
  const all = Math.max(capacity - taken, 0);
  const firstHalf = Math.ceil(capacity / 2) - taken;
  return halves && capacity > 0 && firstHalf > 1 ? { left: firstHalf, firstHalf: true } : { left: all, firstHalf: false };
}

/** How full a class is, in words. */
export function placesLine(taken: number, places: number, noun = "places"): string {
  if (!places) return `${taken} booked`;
  return taken >= places ? `Full · ${taken} of ${places} ${noun}` : `${taken} of ${places} ${noun} taken`;
}
