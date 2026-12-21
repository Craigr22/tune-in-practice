// Starts a booking from the public website: checks there is a place, works
// out the price on the server, and opens a Razorpay order for it. Two kinds:
// joining a class ("join", the default) and a single trial class ("trial").
//
// Called by anyone — it is the website's front door — so everything it is
// sent is checked, and the amount is never taken from the request.
//
// Starting a booking holds a place for 15 minutes. Someone trying again sends
// the booking they already have as "resume": it carries on, with any details
// they corrected, rather than hold a second place in the same class.
//
// A GET says whether online payment is set up, so the website only offers
// booking when it will work.

import { corsHeaders, indiaWhen, json, paymentsSetUp, razorpayKeys, serviceClient } from "../_shared/booking.ts";
import { holdEnds } from "../_shared/places.ts";

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method === "GET") return json(paymentsSetUp());
  if (req.method !== "POST") return json({ error: "GET or POST only" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const kind = body.kind === "trial" ? "trial" : "join";
    const batchId = clean(body.batchId, 64);
    const trialId = clean(body.trialId, 64);
    const studentName = clean(body.studentName, 80);
    const parentName = clean(body.parentName, 80) || null;
    const phone = clean(body.phone, 20).replace(/[^\d+]/g, "");
    const email = clean(body.email, 120).toLowerCase() || null;
    const ageGroup = clean(body.ageGroup, 20) || null;
    const age = Number(body.studentAge);
    const studentAge = Number.isInteger(age) && age >= 1 && age <= 120 ? age : null;
    const resume = clean(body.resume, 64);

    if (!(kind === "trial" ? trialId : batchId) || studentName.length < 2) {
      return json({ error: `Please give the student's name and pick a ${kind === "trial" ? "trial class" : "class"}.` }, 400);
    }
    if (phone.replace(/\D/g, "").length < 10) return json({ error: "Please give a phone number we can reach you on." }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "That email address doesn't look right." }, 400);

    // Before anything is saved: a booking that can't be paid for would only
    // hold a place for nothing.
    if (!paymentsSetUp().ready) {
      return json({ error: "Online booking isn't open yet. Please message us to book." }, 503);
    }
    const { keyId, auth } = razorpayKeys();

    const db = serviceClient();
    let amount: number;
    let description: string;
    let full: boolean;

    if (kind === "trial") {
      const { data: trials, error } = await db.rpc("website_trials");
      if (error) throw error;
      const trial = (trials ?? []).find((t: any) => t.trial_id === trialId);
      if (!trial) return json({ error: "That trial class isn't taking bookings." }, 400);
      full = trial.seats_left <= 0;
      if (!trial.fee) return json({ error: "Trial classes for this instrument can't be booked online yet. Please message us." }, 400);
      amount = Number(trial.fee);
      description = `${trial.instrument} trial class, ${indiaWhen(trial.starts_at)}`;
    } else {
      const { data: classes, error } = await db.rpc("website_timetable");
      if (error) throw error;
      const cls = (classes ?? []).find((c: any) => c.batch_id === batchId);
      if (!cls) return json({ error: "That class isn't taking bookings." }, 400);
      // Everyone in a batch starts together, so joining online closes at its first class.
      const first = cls.starts_on ? new Date(`${cls.starts_on}T${String(cls.start_time).slice(0, 5)}:00+05:30`) : null;
      if (!first || first <= new Date()) {
        return json({ error: "That batch has already started. Please message us about joining." }, 400);
      }
      full = cls.seats_left !== null && cls.seats_left <= 0;
      if (!cls.fee) return json({ error: "Fees for this class aren't online yet. Please message us to join." }, 400);
      amount = Number(cls.fee) + Number(cls.registration_fee ?? 0);
      description = `${cls.instrument} · ${cls.code ?? "class"}`;
    }

    const person = {
      student_name: studentName,
      parent_name: parentName,
      phone,
      email,
      age_group: ageGroup,
      student_age: studentAge,
    };
    // What the website needs to open Razorpay for a booking.
    const checkout = (id: string, orderId: string, createdAt: string) => json({
      bookingId: id,
      orderId,
      keyId,
      amount: Math.round(amount * 100), // paise
      currency: "INR",
      description,
      prefill: { name: parentName ?? studentName, contact: phone, email: email ?? undefined },
      heldUntil: new Date(holdEnds({ created_at: createdAt })).toISOString(),
    });

    if (/^[0-9a-f-]{36}$/i.test(resume)) {
      const { data: earlier, error } = await db.from("website_bookings")
        .select("id, created_at, status, amount, razorpay_order_id, razorpay_payment_id")
        .eq("id", resume)
        .eq(kind === "trial" ? "trial_class_id" : "batch_id", kind === "trial" ? trialId : batchId)
        .maybeSingle();
      if (error) throw error;
      const paid = () => json({ error: "You've already paid for this booking. Reload the page to see it." }, 409);
      if (earlier?.razorpay_payment_id) return paid();
      if (earlier?.status === "pending" && earlier.razorpay_order_id && Number(earlier.amount) === amount && holdEnds(earlier) > Date.now()) {
        const { data: kept, error: kErr } = await db.from("website_bookings")
          .update(person).eq("id", earlier.id).eq("status", "pending").select("id").maybeSingle();
        if (kErr) throw kErr;
        return kept ? checkout(earlier.id, earlier.razorpay_order_id, earlier.created_at) : paid();
      }
    }
    if (full) {
      return json({ error: `Sorry, that ${kind === "trial" ? "trial class" : "class"} has just filled up. Please pick another.` }, 409);
    }

    const { data: booking, error: bErr } = await db.from("website_bookings").insert({
      kind,
      batch_id: kind === "join" ? batchId : null,
      trial_class_id: kind === "trial" ? trialId : null,
      ...person,
      amount,
    }).select("id, created_at").single();
    if (bErr?.code === "P0001") return json({ error: bErr.message }, 409);
    if (bErr) throw bErr;

    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: Math.round(amount * 100), // paise
        currency: "INR",
        receipt: booking.id,
        notes: { booking_id: booking.id, kind, for: description },
      }),
    });
    const order = await res.json();
    if (!res.ok || !order?.id) {
      await db.from("website_bookings").update({ status: "error", notes: `Razorpay order failed: ${JSON.stringify(order?.error ?? order)}` }).eq("id", booking.id);
      return json({ error: "We couldn't start the payment. Please try again in a moment." }, 502);
    }
    await db.from("website_bookings").update({ razorpay_order_id: order.id }).eq("id", booking.id);

    return checkout(booking.id, order.id, booking.created_at);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});
