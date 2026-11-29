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
