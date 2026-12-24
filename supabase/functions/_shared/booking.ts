// Settling a paid website booking.
//
// Joining a class makes the student, their place, the payment and their
// login. A trial class makes no student: the seat is kept and the person is
// filed as an enquiry on a trial, for whoever follows up. Either way the
// family and staff are then told (see bookingNotify.ts).
//
// Shared by the confirmation the website sends straight after payment and by
// Razorpay's own webhook, so that someone whose browser closes mid-payment
// still ends up booked. Whichever arrives first does the work; the other
// finds it done.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { indiaWhen, SEND_LOGIN_AUTOMATICALLY } from "./bookingMessages.ts";
import { tellPeople } from "./bookingNotify.ts";
import { holdEnds, takesPlace } from "./places.ts";

export { indiaWhen };

export const STUDENT_EMAIL_DOMAIN = "students.bam.invalid";
const CYCLE_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, semester: 6 };

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function razorpayKeys() {
  const keyId = Deno.env.get("RAZORPAY_KEY_ID");
  const secret = Deno.env.get("RAZORPAY_KEY_SECRET");
  if (!keyId || !secret) throw new Error("Online payment isn't set up yet");
  return { keyId, secret, auth: "Basic " + btoa(`${keyId}:${secret}`) };
}

/** Whether payments can be taken, and whether Razorpay can tell us about them itself. */
export function paymentsSetUp() {
  return {
    ready: !!Deno.env.get("RAZORPAY_KEY_ID") && !!Deno.env.get("RAZORPAY_KEY_SECRET"),
    webhook: !!Deno.env.get("RAZORPAY_WEBHOOK_SECRET"),
  };
}

/** Hex HMAC-SHA256, as Razorpay signs with. */
export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compare without leaking where two strings first differ. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); // India date

function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  target.setUTCDate(target.getUTCDate() - 1); // the period ends the day before the next one starts
  return target.toISOString().slice(0, 10);
}

function slug(name: string): string {
  return name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 40) || "student";
}

/** A short password that's easy to read out — the same shape the admin hands out. */
function newPassword(): string {
  const words = ["uku", "strum", "chord", "tune", "song", "beat"];
  const n = crypto.getRandomValues(new Uint32Array(2));
  return `${words[n[0] % words.length]}-${1000 + (n[1] % 9000)}`;
}

/** How Razorpay says it was paid, in the portal's own terms. */
async function paymentMethod(paymentId: string): Promise<"upi" | "card" | "bank"> {
  try {
    const { auth } = razorpayKeys();
    const res = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, { headers: { Authorization: auth } });
    const p = await res.json();
    if (p?.method === "upi") return "upi";
    if (p?.method === "card") return "card";
  } catch {
    /* fall through */
  }
  return "bank";
}

export interface Finalised {
  status: "paid" | "processing" | "error";
  kind?: "join" | "trial";
  username?: string | null;
  password?: string | null;
  batchId?: string;
}

/**
 * Settle a paid booking, then tell the family and staff about it.
 *
 * Safe to call twice for the same booking: only the call that moves the
 * booking from pending to processing does anything, or tells anyone.
 */
export async function finalise(db: SupabaseClient, bookingId: string, paymentId: string): Promise<Finalised> {
  const { result, settledNow } = await settle(db, bookingId, paymentId);
  if (settledNow) await tellPeople(db, bookingId);
  return result;
}

/** Whether there's still room for a booking that was paid after its hold ran out. */
async function stillRoom(db: SupabaseClient, b: any): Promise<boolean> {
  const trial = b.kind === "trial";
  const { data: cls, error } = trial
    ? await db.from("trial_classes").select("places").eq("id", b.trial_class_id).single()
    : await db.from("batches").select("max_students").eq("id", b.batch_id).single();
  if (error) throw error;
  const size = Number((trial ? (cls as any).places : (cls as any).max_students) ?? 0);
  if (!trial && size <= 0) return true; // no size limit

  const { data: others, error: oErr } = await db
    .from("website_bookings")
    .select("status, created_at, razorpay_payment_id")
    .eq(trial ? "trial_class_id" : "batch_id", trial ? b.trial_class_id : b.batch_id)
    .neq("id", b.id);
  if (oErr) throw oErr;
  const { count, error: cErr } = trial
    ? await db.from("trial_bookings").select("id", { count: "exact", head: true }).eq("trial_id", b.trial_class_id).neq("status", "cancelled")
    : await db.from("enrollments").select("id", { count: "exact", head: true }).eq("batch_id", b.batch_id).eq("status", "active");
  if (cErr) throw cErr;
  return (count ?? 0) + (others ?? []).filter((o: any) => takesPlace(b.kind, o)).length < size;
}

/**
 * For joining, make the student, their enrolment, the payment and their
 * login; for a trial, keep the seat and file the enquiry.
 */
async function settle(
  db: SupabaseClient,
  bookingId: string,
  paymentId: string,
): Promise<{ result: Finalised; settledNow: boolean }> {
  const { data: claimed } = await db
    .from("website_bookings")
    .update({ status: "processing", razorpay_payment_id: paymentId })
    .eq("id", bookingId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();

  if (!claimed) {
    const { data: b } = await db.from("website_bookings").select("status, kind, username, batch_id").eq("id", bookingId).maybeSingle();
    return {
      settledNow: false,
      result: {
        status: (b?.status as Finalised["status"]) ?? "error",
        kind: b?.kind,
        username: b?.username,
        batchId: b?.batch_id,
      },
    };
  }

  const b = claimed as any;

  // The place was only held for a while. Paid later than that, it may have
  // gone to someone else, and only staff can decide what to do about it.
  if (holdEnds(b) <= Date.now()) {
    const room = await stillRoom(db, b).catch((e) => {
      console.error("Couldn't check for a place; carrying on with the booking:", e);
      return true;
    });
    if (!room) {
      await db.from("website_bookings").update({
        status: "error",
        notes: "Paid after the 15-minute hold ran out, and the class had filled up by then, so no place was given. " +
          "Offer them another class, or refund the payment in Razorpay.",
      }).eq("id", bookingId);
      return { settledNow: true, result: { status: "error", kind: b.kind } };
    }
  }

  if (b.kind === "trial") {
    try {
      return { settledNow: true, result: await finaliseTrial(db, b) };
    } catch (e) {
      await db.from("website_bookings").update({
        status: "error",
        notes: `Paid for a trial, but recording it failed: ${e instanceof Error ? e.message : String(e)}`,
      }).eq("id", bookingId);
      return { settledNow: true, result: { status: "error", kind: "trial" } };
    }
  }

  try {
    const { data: batch } = await db.from("batches").select("id, instrument_id").eq("id", b.batch_id).single();
    const { data: fee } = await db.from("website_fees").select("amount, fee_cycle").eq("instrument_id", batch!.instrument_id).maybeSingle();
    const start = today();
    const cycle = (fee?.fee_cycle as string) ?? "monthly";

    const { data: student, error: sErr } = await db.from("students").insert({
      name: b.student_name,
      parent_name: b.parent_name,
      phone: b.phone,
      email: b.email,
      fee_amount: fee?.amount ?? b.amount,
      fee_cycle: cycle,
      fee_start_date: start,
      joined_on: start,
      is_active: true,
    }).select("id").single();
    if (sErr) throw sErr;

    const { error: eErr } = await db.from("enrollments").insert({ student_id: student.id, batch_id: b.batch_id, status: "active" });
    if (eErr) throw eErr;

    // Someone who enquired before booking: mark their enquiry as joined and
    // link it, so the database shows one person rather than two. A failure
    // here (no enquiries table yet, say) doesn't stop the booking.
    const key = String(b.phone ?? "").replace(/\D/g, "").slice(-10);
    if (key.length === 10) {
      try {
        await db.from("enquiries").update({ status: "joined", student_id: student.id, updated_at: new Date().toISOString() })
          .eq("phone_key", key).is("student_id", null);
      } catch {
        /* not essential */
      }
    }

    const method = await paymentMethod(paymentId);
    const payment = {
      student_id: student.id,
      amount: b.amount,
      paid_on: start,
      period_start: start,
      period_end: addMonthsIso(start, CYCLE_MONTHS[cycle] ?? 1),
      method,
      status: "paid",
      notes: `Website booking · Razorpay ${paymentId}`,
    };
    // The class a payment is for arrives by a later migration; without it the
    // payment is still recorded.
    let { error: pErr } = await db.from("payments").insert({ ...payment, batch_id: b.batch_id });
    if (pErr && /batch_id/.test(pErr.message)) ({ error: pErr } = await db.from("payments").insert(payment));
    if (pErr) throw pErr;

    // Their login: a username from their name, and a password to show them now.
    const password = newPassword();
    const base = slug(b.student_name);
    let username = "";
    let userId = "";
    for (let n = 1; n < 50 && !userId; n++) {
      username = n === 1 ? base : `${base}${n}`;
      const { data: taken } = await db.from("students").select("id").eq("login_username", username).maybeSingle();
      if (taken) continue;
      const { data: created, error } = await db.auth.admin.createUser({
        email: `${username}@${STUDENT_EMAIL_DOMAIN}`,
        password,
        email_confirm: true,
        user_metadata: { provisioned: true, name: b.student_name, via: "website" },
      });
      if (error && /already|registered|exists/i.test(error.message)) continue;
      if (error || !created?.user) throw error ?? new Error("Could not create the login");
      userId = created.user.id;
    }
    if (!userId) throw new Error("No username was free");

    await db.from("students").update({ user_id: userId, login_username: username }).eq("id", student.id);
    await db.from("user_roles").insert({ user_id: userId, role: "student" });
    await db.from("user_profiles").upsert(
      { user_id: userId, email: `${username}@${STUDENT_EMAIL_DOMAIN}`, name: b.student_name },
      { onConflict: "user_id" },
    );

    await db.from("website_bookings").update({
      status: "paid",
      paid_at: new Date().toISOString(),
      student_id: student.id,
      username,
      // Kept only until the confirmation page shows it, and not at all while
      // logins aren't handed out automatically.
      initial_password: SEND_LOGIN_AUTOMATICALLY ? password : null,
    }).eq("id", bookingId);

    return { settledNow: true, result: { status: "paid", kind: "join", username, password: SEND_LOGIN_AUTOMATICALLY ? password : null, batchId: b.batch_id } };
  } catch (e) {
    // The money has been taken, so this must not vanish: it stays on the
    // booking for an admin to finish by hand.
    await db.from("website_bookings").update({
      status: "error",
      notes: `Paid, but setting up the student failed: ${e instanceof Error ? e.message : String(e)}`,
    }).eq("id", bookingId);
    return { settledNow: true, result: { status: "error", kind: "join" } };
  }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A paid trial class. The seat is theirs as soon as the booking is marked
 * paid; filing them as an enquiry comes second, and if that fails the
 * booking says so rather than losing the payment.
 */
async function finaliseTrial(db: SupabaseClient, b: any): Promise<Finalised> {
  const { data: trial } = await db
    .from("trial_classes")
    .select("starts_at, instruments(name)")
    .eq("id", b.trial_class_id)
    .maybeSingle();
  const instrument = capitalise(String((trial as any)?.instruments?.name ?? ""));
  const when = trial?.starts_at ? indiaWhen(trial.starts_at) : "a trial class";
  const note =
    `Booked a ${instrument ? `${instrument.toLowerCase()} ` : ""}trial class on the website for ${when}, ` +
    `paid ₹${Number(b.amount)}.`;

  let enquiryId: string | null = null;
  let problem: string | null = null;
  try {
    enquiryId = await fileTrialEnquiry(db, b, instrument, note);
  } catch (e) {
    problem = `Trial booked and paid, but adding them to enquiries failed: ${e instanceof Error ? e.message : String(e)}`;
  }

  const { error } = await db.from("website_bookings").update({
    status: "paid",
    paid_at: new Date().toISOString(),
    enquiry_id: enquiryId,
    ...(problem ? { notes: problem } : {}),
  }).eq("id", b.id);
  if (error) throw error;

  return { status: "paid", kind: "trial" };
}

/**
 * Find the person among the enquiries by phone number, or add them, and mark
 * them as on a trial. Someone who has already joined stays "joined".
 */
async function fileTrialEnquiry(db: SupabaseClient, b: any, instrument: string, note: string): Promise<string | null> {
  const key = String(b.phone ?? "").replace(/\D/g, "").slice(-10);
  if (key.length !== 10) return null;
  const age = typeof b.student_age === "number" ? b.student_age : null;
  const kid = age !== null && age < 18;

  const find = async () =>
    (await db.from("enquiries").select("id, status, course").eq("phone_key", key).maybeSingle()).data;

  let enquiry = await find();
  if (enquiry) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (enquiry.status !== "joined") patch.status = "trial";
    if (!enquiry.course && instrument) patch.course = instrument;
    const { error } = await db.from("enquiries").update(patch).eq("id", enquiry.id);
    if (error) throw error;
  } else {
    const { data, error } = await db.from("enquiries").insert({
      name: b.student_name,
      phone: b.phone,
      course: instrument || null,
      category: kid ? "Kid" : null,
      kid_age: kid ? age : null,
      source: "Website",
      status: "trial",
      notes: b.parent_name && b.parent_name !== b.student_name ? `Parent: ${b.parent_name}` : null,
    }).select("id, status, course").single();
    // The same number was filed a moment ago (one enquiry per number): use that one.
    if (error && error.code !== "23505") throw error;
    enquiry = data ?? (await find());
  }
  if (!enquiry) return null;

  const { error: noteError } = await db.from("enquiry_activity").insert({ enquiry_id: enquiry.id, kind: "note", body: note });
  if (noteError) throw noteError;
  return enquiry.id;
}
