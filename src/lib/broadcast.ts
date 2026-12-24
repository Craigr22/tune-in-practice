/**
 * Choosing who a WhatsApp template goes to, and what goes in its blanks.
 * Pure helpers, so they can be tested without a database.
 */
import { toWhatsAppNumber } from "../../supabase/functions/_shared/whatsappTemplates";
import type { Person } from "@/lib/people";

export { toWhatsAppNumber };

/** Take a deterministic, bounded number from the deduplicated selection. */
export function limitRecipients<T>(recipients: T[], count: number | null): T[] {
  if (count === null) return recipients;
  if (!Number.isInteger(count) || count < 1) return [];
  return recipients.slice(0, Math.min(count, 1000));
}

/** Where a blank's value comes from. */
export type ValueSource = "first" | "name" | "parent" | "what" | "fixed";

export const VALUE_SOURCES: { key: ValueSource; label: string }[] = [
  { key: "first", label: "First name" },
  { key: "name", label: "Full name" },
  { key: "parent", label: "Parent's name (or their name)" },
  { key: "what", label: "Instrument (learning or asked about)" },
  { key: "fixed", label: "The same text for everyone" },
];

export interface BlankRule {
  source: ValueSource;
  /** The text itself for "fixed"; otherwise what to use when someone has none. */
  text: string;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/**
 * What someone learns or asked about, as it reads in a message: "Ukulele",
 * not the class code the Database shows.
 */
function learning(p: Person): string {
  const instruments = (p.student?.enrollments ?? [])
    .filter((e) => e.status === "active")
    .map((e) => e.batches?.instruments?.name)
    .filter((n): n is string => !!n);
  const unique = [...new Set(instruments)];
  if (unique.length) return unique.join(" & ");
  return (p.enquiry?.course ?? (p.student ? "" : p.what)).trim();
}

export function valueFor(p: Person, rule: BlankRule): string {
  const own =
    rule.source === "first" ? firstName(p.name)
    : rule.source === "name" ? p.name.trim()
    : rule.source === "parent" ? (p.student?.parent_name?.trim() || p.name.trim())
    : rule.source === "what" ? learning(p)
    : "";
  return own || rule.text.trim();
}

export interface Recipient {
  name: string;
  phone: string;
  student_id: string | null;
  enquiry_id: string | null;
  values: Record<string, string>;
}

/**
 * The people chosen, as messages to send. Someone without a usable number
 * can't be sent to; two people on one number (siblings with a parent's
 * phone) get one message, addressed to the first.
 */
export function recipientsFor(people: Person[], rules: Record<string, BlankRule>) {
  const seen = new Set<string>();
  const recipients: Recipient[] = [];
  const noNumber: Person[] = [];
  let shared = 0;
  const missing = new Map<string, number>();
  for (const p of people) {
    const to = toWhatsAppNumber(p.phone);
    if (!to) { noNumber.push(p); continue; }
    if (seen.has(to)) { shared++; continue; }
    seen.add(to);
    const values: Record<string, string> = {};
    for (const [k, rule] of Object.entries(rules)) {
      values[k] = valueFor(p, rule);
      if (!values[k]) missing.set(k, (missing.get(k) ?? 0) + 1);
    }
    recipients.push({ name: p.name, phone: p.phone ?? to, student_id: p.student?.id ?? null, enquiry_id: p.enquiry?.id ?? null, values });
  }
  return { recipients, noNumber, shared, missing };
}

/** Who a send or campaign is for, as the People filters on Broadcasts choose it. */
export interface AudienceFilter {
  view: "all" | "students" | "enquiries" | "former";
  /** An enquiry status, or "" for any. */
  status: string;
  /** A course name, or "" for all. */
  course: string;
}

/** Whether someone matches the filters (the search box aside). */
export function matchesAudience(p: Person, f: AudienceFilter): boolean {
  if (f.view === "students" && p.kind !== "student" && p.kind !== "unplaced") return false;
  if (f.view === "enquiries" && p.kind !== "enquiry") return false;
  if (f.view === "former" && p.kind !== "former") return false;
  if (f.status && p.status !== f.status) return false;
  if (f.course && !(p.what + " " + (p.enquiry?.course ?? "")).toLowerCase().includes(f.course.toLowerCase())) return false;
  return true;
}

/**
 * Everyone a campaign is for: matching the filters, with a WhatsApp number,
 * and leaving out anyone who said they're not interested unless that's who
 * the filter asks for (as "Tick all shown" does).
 */
export function campaignAudience(people: Person[], f: AudienceFilter): Person[] {
  return people.filter((p) =>
    matchesAudience(p, f) &&
    !!toWhatsAppNumber(p.phone) &&
    (p.status !== "not_interested" || f.status === "not_interested"));
}

/** The filters in words: "Enquiries · Ukulele · Contacted". */
export function describeAudience(f: AudienceFilter, statusLabel: (s: string) => string = (s) => s): string {
  const who = { all: "Everyone", students: "Students", enquiries: "Enquiries", former: "Former students" }[f.view];
  return [who, f.course, f.status ? statusLabel(f.status) : ""].filter(Boolean).join(" · ");
}

/**
 * A campaign's next stage: the next people in the audience who haven't been
 * tried yet, up to the stage size, as messages. Also how many are left after
 * it, so the page can say when everyone has it.
 */
export function nextStage(
  people: Person[],
  f: AudienceFilter,
  rules: Record<string, BlankRule>,
  tried: Set<string>,
  size: number,
) {
  const { recipients } = recipientsFor(campaignAudience(people, f), rules);
  const fresh = recipients.filter((r) => !tried.has(toWhatsAppNumber(r.phone) ?? ""));
  const stage = fresh.slice(0, Math.max(0, Math.min(size, 1000)));
  return { stage, audience: recipients.length, remaining: fresh.length - stage.length, left: fresh.length };
}
