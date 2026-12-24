// Telling the family and staff when a website booking is paid.
//
// This is the one WhatsApp send with no admin behind it. What stands in for
// one is the payment itself: it only runs after Razorpay's signature has been
// checked, once per booking, and it can only send the templates named in
// bookingMessages.ts, to the number on that booking and to the staff numbers
// in BOOKING_ALERT_NUMBERS (a secret: numbers separated by commas).
//
// Nothing here may stop a booking: a message that can't be sent is noted on
// the booking for staff to see.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { familyMessage, staffMessage, type Message, type PaidBooking } from "./bookingMessages.ts";
import { gatewayMissing, listTemplates, meta } from "./whatsappGateway.ts";
import { fill, templatePayload, templateShape, toWhatsAppNumber, type Template } from "./whatsappTemplates.ts";

/** Runs after the reply has gone, where the platform allows it, so nobody waits on WhatsApp to see their booking. */
export async function tellPeople(db: SupabaseClient, bookingId: string): Promise<void> {
  if (gatewayMissing().length) return;
  const work = send(db, bookingId).catch((e) => console.error(`Telling people about booking ${bookingId} failed:`, e));
  const runtime = (globalThis as any).EdgeRuntime;
  if (typeof runtime?.waitUntil === "function") runtime.waitUntil(work);
  else await work;
}

async function send(db: SupabaseClient, bookingId: string) {
  const { data, error } = await db
    .from("website_bookings")
    .select("kind, status, student_name, parent_name, student_age, phone, amount, username, notes, batches(semester_start, start_time, instruments(name)), trial_classes(starts_at, instruments(name))")
    .eq("id", bookingId)
    .single();
  if (error) throw error;
  const row = data as any;
  const booking: PaidBooking = {
    kind: row.kind,
    status: row.status,
    studentName: row.student_name,
    parentName: row.parent_name,
    studentAge: row.student_age,
    phone: row.phone,
    instrument: (row.trial_classes ?? row.batches)?.instruments?.name ?? "music",
    startsAt: row.trial_classes?.starts_at ??
      (row.batches?.semester_start ? `${row.batches.semester_start}T${row.batches.start_time}+05:30` : null),
    amount: Number(row.amount),
    username: row.username,
  };

  const templates = await listTemplates();
  const family = familyMessage(booking);
  if (family) {
    const problem = await sendOne(db, templates, family, booking.phone, booking.parentName ?? booking.studentName);
    if (problem) {
      const notes = [row.notes, `The WhatsApp confirmation wasn't sent: ${problem}`].filter(Boolean).join(" ");
      await db.from("website_bookings").update({ notes }).eq("id", bookingId);
    }
  }

  const staff = (Deno.env.get("BOOKING_ALERT_NUMBERS") ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  for (const number of staff) {
    const problem = await sendOne(null, templates, staffMessage(booking), number, "BAM staff");
    if (problem) console.error(`The booking alert for staff wasn't sent: ${problem}`);
  }
}

/**
 * Send one message. Returns why it couldn't be sent, or null when it was, or
 * when it's switched off because no template with its name is approved. With
 * a database it's also kept in Messages, like any other.
 */
async function sendOne(db: SupabaseClient | null, templates: Template[], message: Message, phone: string, name: string): Promise<string | null> {
  const template = templates.find((t) => t.name === message.template && t.status === "APPROVED");
  if (!template) return null;
  const shape = templateShape(template);
  if (shape.unsupported || shape.headerMedia) return "its template needs more than text";
  const gap = [...shape.headerVars, ...shape.bodyVars].find((blank) => !message.values[blank]);
  if (gap) return `there's nothing to put in its {{${gap}}}`;
  const to = toWhatsAppNumber(phone);
  if (!to) return "the number isn't one WhatsApp can use";

  try {
    const sent = await meta("messages", {
      method: "POST",
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "template",
        template: templatePayload(template, message.values),
      }),
    });
    const wamid = sent?.messages?.[0]?.id;
    if (!wamid) return "WhatsApp returned no message reference";
    if (db) {
      const number = await meta("phone_number?fields=display_phone_number");
      const { error } = await db.from("whatsapp_messages").upsert({
        wamid,
        phone_number_id: number.id,
        direction: "out",
        contact_phone: to,
        contact_name: name,
        kind: "template",
        body: fill(template.components.find((c) => c.type === "BODY")?.text, message.values),
        sent_at: new Date().toISOString(),
        source: "live",
      }, { onConflict: "wamid", ignoreDuplicates: true });
      if (error) console.error("A sent confirmation couldn't be kept in Messages:", error);
    }
    return null;
  } catch (e) {
    return (e instanceof Error ? e.message : String(e)).slice(0, 200);
  }
}
