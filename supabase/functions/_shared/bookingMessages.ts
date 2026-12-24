// What people are told when a website booking is paid: a confirmation for the
// family, and an alert for staff.
//
// Both are WhatsApp templates, which Meta has to approve before they can be
// sent. Each is found by its name below, so it switches itself on once a
// template with that name is approved in WhatsApp Manager, and stays off
// until then. Its blanks can be numbered or named; both lists are here.
//
// No imports, so the portal's tests can check it without Deno.

/**
 * Whether a new student's app login goes out by itself once they've paid to
 * join: the username in the family's WhatsApp confirmation, and the username
 * and password on the website's confirmation page. Off for now, at BAM's
 * request: the login is still made, and staff hand it out themselves from
 * People → Logins (setting a new password there gives them one to share).
 * Turning it back on needs no other change.
 */
export const SEND_LOGIN_AUTOMATICALLY = false;

export interface PaidBooking {
  kind: "join" | "trial";
  /** "paid", or "error" when it was paid but couldn't be set up. */
  status: string;
  studentName: string;
  parentName: string | null;
  studentAge: number | null;
  phone: string;
  instrument: string;
  /** The trial class, or a batch's first class. */
  startsAt: string | null;
  amount: number;
  username: string | null;
}

export interface Message {
  template: string;
  /** A value for each blank, under its number and its name. */
  values: Record<string, string>;
}

/** "Sun, 21 Dec, 10:00 am", in India time. */
export function indiaWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Meta refuses a blank with a line break or a run of spaces in it. */
const tidy = (v: string) => v.replace(/\s+/g, " ").trim();

function message(template: string, blanks: [name: string, value: string][]): Message {
  const values: Record<string, string> = {};
  blanks.forEach(([name, value], i) => {
    values[name] = values[String(i + 1)] = tidy(value);
  });
  return { template, values };
}

const when = (b: PaidBooking) => (b.startsAt ? indiaWhen(b.startsAt) : "a date we'll confirm");

/** The family's confirmation. None for a booking that still needs staff to finish it. */
export function familyMessage(b: PaidBooking): Message | null {
  if (b.status !== "paid") return null;
  const start: [string, string][] = [
    ["parent_name", b.parentName || b.studentName],
    ["student_name", b.studentName],
    ["instrument", b.instrument.toLowerCase()],
    ["when", when(b)],
  ];
  return b.kind === "trial"
    ? message("booking_trial_confirmed", start)
    : message("booking_batch_confirmed", SEND_LOGIN_AUTOMATICALLY ? [...start, ["username", b.username ?? ""]] : start);
}

/** The alert for staff, for every payment, and above all for one that needs their help. */
export function staffMessage(b: PaidBooking): Message {
  const instrument = b.instrument.charAt(0).toUpperCase() + b.instrument.slice(1).toLowerCase();
  const booked = `${instrument} ${b.kind === "trial" ? "trial class" : "batch"}`;
  return message("booking_alert", [
    ["student_name", b.studentName],
    ["student_age", b.studentAge ? String(b.studentAge) : "not given"],
    ["booking", b.status === "paid" ? booked : `${booked} (PAID BUT NOT SET UP, needs your help)`],
    ["when", when(b)],
    ["amount", `₹${b.amount.toLocaleString("en-IN")}`],
    ["phone", b.phone],
  ]);
}
