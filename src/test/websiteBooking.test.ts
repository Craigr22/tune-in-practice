import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { familyMessage, staffMessage, type PaidBooking } from "../../supabase/functions/_shared/bookingMessages";
import { holdEnds, takesPlace } from "../../supabase/functions/_shared/places";

/*
 * The website's booking, from holding a place to settling the payment, run
 * against a stand-in database. The functions are loaded by name so that
 * TypeScript doesn't check their Deno imports here.
 */

let db: any;
vi.mock("@supabase/supabase-js", () => ({ createClient: () => db }));
const load = (file: string) => import(/* @vite-ignore */ resolve(__dirname, "../../supabase/functions", file));
const shared = (name: string) => load(`_shared/${name}.ts`);
const fn = (name: string) => load(`${name}/index.ts`);

const BATCH = "aaaaaaaa-0000-4000-8000-000000000001";
const TRIAL = "bbbbbbbb-0000-4000-8000-000000000001";
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

/** Just enough of the Supabase client for these functions. */
function fakeDb(tables: Record<string, any[]>, rpc: Record<string, any> = {}) {
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const tests: ((r: any) => boolean)[] = [];
    let op = "select", payload: any, head = false;
    const run = () => {
      if (op === "insert") {
        const id = () => `cccccccc-0000-4000-8000-${String(rows.length + 1).padStart(12, "0")}`;
        return [payload].flat().map((r) => {
          const row = { id: id(), created_at: new Date().toISOString(), ...(name === "website_bookings" ? { status: "pending" } : {}), ...r };
          rows.push(row);
          return row;
        });
      }
      const hit = rows.filter((r) => tests.every((t) => t(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, payload));
      return hit;
    };
    const q: any = {
      select: (_: string, o?: any) => { head = !!o?.head; return q; },
      insert: (p: any) => { op = "insert"; payload = p; return q; },
      upsert: (p: any) => { op = "insert"; payload = p; return q; },
      update: (p: any) => { op = "update"; payload = p; return q; },
      eq: (k: string, v: any) => { tests.push((r) => r[k] === v); return q; },
      neq: (k: string, v: any) => { tests.push((r) => r[k] !== v); return q; },
      is: (k: string, v: any) => { tests.push((r) => (r[k] ?? null) === v); return q; },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => { const [data] = run(); return data ? { data, error: null } : { data: null, error: new Error("no rows") }; },
      then: (ok: any, bad: any) => Promise.resolve(head ? { count: run().length, data: null, error: null } : { data: run(), error: null }).then(ok, bad),
    };
    return q;
  };
  return {
    from,
    tables,
    rpc: async (name: string) => ({ data: rpc[name] ?? [], error: null }),
    auth: { admin: { createUser: async ({ email }: any) => ({ data: { user: { id: `user:${email}` } }, error: null }) } },
  };
}

const join = (over: object = {}) => ({
  id: "dddddddd-0000-4000-8000-000000000001", kind: "join", status: "pending", created_at: minutesAgo(3), batch_id: BATCH, trial_class_id: null,
  student_name: "Asha", parent_name: "Meera", student_age: 9, phone: "98200 12345", amount: 4000, notes: null, username: null, razorpay_payment_id: null,
  batches: { semester_start: "2027-01-10", start_time: "13:00:00", instruments: { name: "violin" } }, ...over,
});
const trial = (over: object = {}) => join({
  kind: "trial", batch_id: null, trial_class_id: TRIAL, amount: 1250, batches: null,
  trial_classes: { starts_at: "2027-01-03T04:30:00Z", instruments: { name: "violin" } }, ...over,
});
/** A class of four with three students in it. */
const classOfFour = () => ({
  batches: [{ id: BATCH, instrument_id: "i1", max_students: 4 }],
  enrollments: [1, 2, 3].map((n) => ({ student_id: `s${n}`, batch_id: BATCH, status: "active" })),
  website_fees: [{ instrument_id: "i1", amount: 4000, fee_cycle: "monthly" }],
});

let env: Record<string, string>;
let sent: any[];
beforeEach(() => {
  env = {};
  sent = [];
  vi.stubGlobal("Deno", { env: { get: (k: string) => env[k] }, serve: vi.fn() });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("who holds a place", () => {
  const at = (minutes: number, over: object = {}) => ({ status: "pending", created_at: minutesAgo(minutes), razorpay_payment_id: null, ...over });
  it("counts an unpaid booking for 15 minutes", () => {
    expect(takesPlace("join", at(14))).toBe(true);
    expect(takesPlace("join", at(16))).toBe(false);
    expect(holdEnds({ created_at: "2027-01-01T10:00:00Z" })).toBe(Date.parse("2027-01-01T10:15:00Z"));
  });
  it("counts a paid trial for good, and a paid join only until it's an enrolment", () => {
    expect(takesPlace("trial", at(900, { status: "paid", razorpay_payment_id: "p" }))).toBe(true);
    expect(takesPlace("join", at(900, { status: "paid", razorpay_payment_id: "p" }))).toBe(false);
    expect(takesPlace("join", at(20, { status: "processing", razorpay_payment_id: "p" }))).toBe(true);
  });
});

describe("settling a payment", () => {
  const settle = async (booking: any, tables: any) => {
    db = fakeDb({ ...tables, website_bookings: [booking, ...(tables.website_bookings ?? [])] });
    return (await shared("booking")).finalise(db, booking.id, "pay_1");
  };

  it("enrols someone who paid while their place was held", async () => {
    const result = await settle(join(), classOfFour());
    expect(result).toMatchObject({ status: "paid", kind: "join", username: "asha" });
    expect(db.tables.enrollments).toHaveLength(4);
    expect(db.tables.payments[0]).toMatchObject({ amount: 4000, status: "paid" });
  });

  it("still enrols someone who paid late, if there's room", async () => {
    expect((await settle(join({ created_at: minutesAgo(40) }), classOfFour())).status).toBe("paid");
  });

  it("doesn't squeeze a late payment into a class that has filled up", async () => {
    const full = classOfFour();
    full.enrollments.push({ student_id: "s4", batch_id: BATCH, status: "active" });
    const result = await settle(join({ created_at: minutesAgo(40) }), full);
    expect(result).toEqual({ status: "error", kind: "join" });
    expect(db.tables.enrollments).toHaveLength(4);
    expect(db.tables.students ?? []).toHaveLength(0);
    expect(db.tables.website_bookings[0]).toMatchObject({ status: "error", razorpay_payment_id: "pay_1" });
    expect(db.tables.website_bookings[0].notes).toMatch(/refund the payment/);
  });

  it("counts places others are paying for right now", async () => {
    const other = join({ id: "other", created_at: minutesAgo(2) });
    const result = await settle(join({ created_at: minutesAgo(40) }), { ...classOfFour(), website_bookings: [other] });
    expect(result.status).toBe("error");
  });

  it("treats a trial class the same way", async () => {
    const one = { trial_classes: [{ id: TRIAL, places: 1 }], trial_bookings: [{ trial_id: TRIAL, status: "booked" }] };
    expect((await settle(trial({ created_at: minutesAgo(40) }), one)).status).toBe("error");
    const cancelled = { ...one, trial_bookings: [{ trial_id: TRIAL, status: "cancelled" }] };
    expect((await settle(trial({ created_at: minutesAgo(40) }), cancelled)).status).toBe("paid");
  });
});

describe("telling people", () => {
  const template = (name: string, blanks: number, status = "APPROVED") => ({
    name, language: "en", status, components: [{ type: "BODY", text: Array.from({ length: blanks }, (_, i) => `{{${i + 1}}}`).join(" | ") }],
  });
  const whatsapp = (templates: any[], reply: () => Response = () => Response.json({ messages: [{ id: `wamid.${sent.length}` }] })) => {
    env = { LOVABLE_API_KEY: "k", WHATSAPP_API_KEY: "w", BOOKING_ALERT_NUMBERS: "9811111111, +91 98222 22222" };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: any) => {
      if (url.includes("message_templates")) return Response.json({ data: templates });
      if (url.includes("phone_number")) return Response.json({ id: "bam" });
      if (url.endsWith("/messages")) { sent.push(JSON.parse(init.body)); return reply(); }
      return new Response("{}", { status: 500 });
    }));
  };
  const pay = async (booking: any) => {
    db = fakeDb({ website_bookings: [booking], trial_classes: [{ id: TRIAL, places: 4, starts_at: "2027-01-03T04:30:00Z", instruments: { name: "violin" } }], ...classOfFour() });
    return (await shared("booking")).finalise(db, booking.id, "pay_1");
  };
  const values = (m: any) => m.template.components[0].parameters.map((p: any) => p.text);

  it("confirms a trial to the family, and alerts every staff number", async () => {
    whatsapp([template("booking_trial_confirmed", 4), template("booking_alert", 6)]);
    await pay(trial());
    expect(sent.map((m) => [m.to, m.template.name])).toEqual([
      ["919820012345", "booking_trial_confirmed"], ["919811111111", "booking_alert"], ["919822222222", "booking_alert"],
    ]);
    expect(values(sent[0])).toEqual(["Meera", "Asha", "violin", "Sun, 3 Jan, 10:00 am"]);
    expect(values(sent[1])).toEqual(["Asha", "9", "Violin trial class", "Sun, 3 Jan, 10:00 am", "₹1,250", "98200 12345"]);
    expect(db.tables.whatsapp_messages).toHaveLength(1);
    expect(db.tables.whatsapp_messages[0]).toMatchObject({ direction: "out", contact_phone: "919820012345", contact_name: "Meera" });
  });

  it("tells someone who joined their first class, but not their login while that's off", async () => {
    whatsapp([template("booking_batch_confirmed", 4)]);
    const result = await pay(join());
    expect(values(sent[0])).toEqual(["Meera", "Asha", "violin", "Sun, 10 Jan, 1:00 pm"]);
    // The login is made and kept for staff, but its password goes nowhere.
    expect(result).toMatchObject({ status: "paid", username: "asha", password: null });
    expect(db.tables.website_bookings[0]).toMatchObject({ username: "asha", initial_password: null });
  });

  it("holds back a confirmation whose template asks for the login, and says so for staff", async () => {
    whatsapp([template("booking_batch_confirmed", 5)]);
    expect((await pay(join())).status).toBe("paid");
    expect(sent).toHaveLength(0);
    expect(db.tables.website_bookings[0].notes).toMatch(/confirmation wasn't sent/);
  });

  it("tells nobody twice when Razorpay's own notice arrives as well", async () => {
    whatsapp([template("booking_trial_confirmed", 4)]);
    const booking = trial();
    await pay(booking);
    await (await shared("booking")).finalise(db, booking.id, "pay_1");
    expect(sent).toHaveLength(1);
  });

  it("sends nothing until a template with the right name is approved", async () => {
    whatsapp([template("booking_trial_confirmed", 4, "PENDING"), template("something_else", 1)]);
    await pay(trial());
    expect(sent).toHaveLength(0);
    expect(db.tables.website_bookings[0]).toMatchObject({ status: "paid", notes: null });
  });

  it("keeps the booking and tells staff when the confirmation can't be sent", async () => {
    whatsapp([template("booking_trial_confirmed", 4)], () => new Response("not a WhatsApp user", { status: 400 }));
    expect((await pay(trial())).status).toBe("paid");
    expect(db.tables.website_bookings[0].status).toBe("paid");
    expect(db.tables.website_bookings[0].notes).toMatch(/confirmation wasn't sent/);
  });

  it("alerts staff, not the family, about a payment that needs help", () => {
    const booking: PaidBooking = {
      kind: "join", status: "error", studentName: "Asha", parentName: null, studentAge: null, phone: "9820012345",
      instrument: "violin", startsAt: null, amount: 4000, username: null,
    };
    expect(familyMessage(booking)).toBeNull();
    expect(staffMessage(booking).values).toMatchObject({ booking: "Violin batch (PAID BUT NOT SET UP, needs your help)", student_age: "not given" });
    expect(familyMessage({ ...booking, status: "paid", studentName: "Asha\n  M", kind: "trial" })?.values["2"]).toBe("Asha M");
  });
});

describe("starting to pay", () => {
  const cls = (seats_left: number) => ({
    batch_id: BATCH, instrument: "violin", code: null, starts_on: "2099-01-11", start_time: "13:00:00", seats_left, fee: 4000, registration_fee: 0,
  });
  async function checkout(seatsLeft: number, bookings: any[], body: object) {
    env = { RAZORPAY_KEY_ID: "rzp", RAZORPAY_KEY_SECRET: "s" };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "order_new", amount: 400000, currency: "INR" })));
    db = fakeDb({ website_bookings: bookings }, { website_timetable: [cls(seatsLeft)] });
    vi.resetModules();
    await fn("website-checkout");
    const handler = (globalThis as any).Deno.serve.mock.calls.at(-1)[0];
    const res = await handler(new Request("http://x", { method: "POST", body: JSON.stringify({
      kind: "join", batchId: BATCH, studentName: "Asha", parentName: "Meera", phone: "9820012345", email: "m@example.com", studentAge: 9, ...body,
    }) }));
    return { status: res.status, body: await res.json() };
  }
  const mine = (over: object = {}) => ({ ...join({ created_at: minutesAgo(5) }), razorpay_order_id: "order_mine", ...over });

  it("holds a place for 15 minutes and says until when", async () => {
    const { status, body } = await checkout(1, [], {});
    expect(status).toBe(200);
    expect(body.orderId).toBe("order_new");
    expect(Date.parse(body.heldUntil) - Date.now()).toBeGreaterThan(14.9 * 60_000);
  });

  it("carries on with the visitor's own booking, even when it holds the last place", async () => {
    const { status, body } = await checkout(0, [mine()], { resume: mine().id, phone: "9820099999" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ bookingId: mine().id, orderId: "order_mine", amount: 400000 });
    expect(db.tables.website_bookings).toHaveLength(1);
    expect(db.tables.website_bookings[0].phone).toBe("9820099999");
  });

  it("tells anyone else the class is full", async () => {
    expect((await checkout(0, [mine()], {})).status).toBe(409);
  });

  it("starts afresh when the hold has run out, if there's room", async () => {
    const old = mine({ created_at: minutesAgo(16) });
    expect((await checkout(0, [old], { resume: old.id })).status).toBe(409);
    expect((await checkout(1, [old], { resume: old.id })).body.orderId).toBe("order_new");
  });

  it("never asks for a second payment", async () => {
    const paid = mine({ status: "paid", razorpay_payment_id: "pay_1" });
    const { status, body } = await checkout(1, [paid], { resume: paid.id });
    expect(status).toBe(409);
    expect(body.error).toMatch(/already paid/);
  });
});
