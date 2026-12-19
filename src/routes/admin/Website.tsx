import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { useInstruments } from "@/hooks/useTeachers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatINR } from "@/lib/finance";
import { toast } from "sonner";

/*
 * Everything the public website (bamacademyofmusic.com) shows and takes
 * bookings for. The website has no admin of its own: it reads the classes,
 * trial classes and fees set here, and its bookings arrive here.
 */

// The website's tables and columns come from their own database update, so
// they are only in the generated types once Lovable has applied it.
const db = supabase as any;

/** Tolerate the page being opened before its database update has run. */
const missing = (e: { code?: string; message?: string } | null) =>
  !!e &&
  (["42P01", "42703", "PGRST204", "PGRST205"].includes(e.code ?? "") ||
    /website_(fees|bookings)|trial_classes|on_website|trial_fee/.test(e.message ?? ""));

const IST = "Asia/Kolkata";
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const AUDIENCES = ["Kids", "Adults", "Women only"] as const;

/** "Sun, 21 Dec, 10:00 am" in India time. */
const fmtWhen = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: IST,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

/** "17:30:00" → "5:30 pm". */
const fmtTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(
    new Date(Date.UTC(2000, 0, 1, h, m || 0)),
  );
};

/** "2027-01-09" → "Sat, 9 Jan". */
const fmtDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  });

/** Today's date in India, as "YYYY-MM-DD". */
const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** A date and time typed in India time, as an instant. */
const istIso = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`).toISOString();

const errorText = (e: any) => e?.message ?? "Couldn't save";

// ---------------------------------------------------------------------------
// Data

interface Fee {
  instrument_id: string;
  amount: number | null;
  fee_cycle: "monthly" | "quarterly" | "semester";
  registration_fee: number;
  trial_fee: number | null;
  is_active: boolean;
}

interface WebsiteClass {
  id: string;
  code: string | null;
  day_of_week: number;
  start_time: string;
  max_students: number;
  semester_start: string | null;
  audience: string | null;
  on_website: boolean;
  instruments: { name: string } | null;
  teachers: { name: string } | null;
  enrolled: number;
}

interface TrialClass {
  id: string;
  instrument_id: string;
  starts_at: string;
  duration_min: number;
  places: number;
  is_open: boolean;
  instruments: { name: string } | null;
  booked: number;
  attempts: number;
}

/** Null until the database update has been applied. */
function usePortalQuery<T>(key: string, fn: () => Promise<{ data: T | null; error: any }>) {
  return useQuery({
    queryKey: ["website", key],
    queryFn: async (): Promise<T | null> => {
      const { data, error } = await fn();
      if (error) {
        if (missing(error)) return null;
        throw error;
      }
      return data;
    },
  });
}

const useFees = () => usePortalQuery<Fee[]>("fees", () => db.from("website_fees").select("*"));

function useClasses() {
  return usePortalQuery<WebsiteClass[]>("classes", async () => {
    const { data, error } = await db
      .from("batches")
      .select(
        "id, code, day_of_week, start_time, max_students, semester_start, audience, on_website, instruments(name), teachers(name), enrollments(count)",
      )
      .eq("is_active", true)
      .eq("enrollments.status", "active")
      .order("day_of_week")
      .order("start_time");
    const rows = (data ?? []).map((b: any) => ({ ...b, enrolled: b.enrollments?.[0]?.count ?? 0 }));
    rows.sort((a: WebsiteClass, b: WebsiteClass) =>
      (a.instruments?.name ?? "").localeCompare(b.instruments?.name ?? ""),
    );
    return { data: error ? null : rows, error };
  });
}

function useTrials() {
  return usePortalQuery<TrialClass[]>("trials", async () => {
    const since = new Date(Date.now() - 6 * 3600_000).toISOString();
    const { data, error } = await db
      .from("trial_classes")
      .select("id, instrument_id, starts_at, duration_min, places, is_open, instruments(name)")
      .gte("starts_at", since)
      .order("starts_at")
      .limit(100);
    if (error) return { data: null, error };
    const ids = (data ?? []).map((t: any) => t.id);
    const { data: bookings, error: bErr } = ids.length
      ? await db
          .from("website_bookings")
          .select("trial_class_id, razorpay_payment_id")
          .in("trial_class_id", ids)
      : { data: [], error: null };
    if (bErr) return { data: null, error: bErr };
    const rows = (data ?? []).map((t: any) => {
      const mine = (bookings ?? []).filter((b: any) => b.trial_class_id === t.id);
      return { ...t, booked: mine.filter((b: any) => b.razorpay_payment_id).length, attempts: mine.length };
    });
    return { data: rows, error: null };
  });
}

const useBookings = () =>
  usePortalQuery<any[]>("bookings", () =>
    db
      .from("website_bookings")
      .select(
        "id, created_at, kind, student_name, student_age, parent_name, phone, amount, status, username, notes, razorpay_payment_id, batches(code, day_of_week, start_time, instruments(name)), trial_classes(starts_at, instruments(name))",
      )
      .order("created_at", { ascending: false })
      .limit(50),
  );

/** Whether the Razorpay keys (and its webhook secret) are in place. */
function usePaymentSetup() {
  return useQuery({
    queryKey: ["website", "payments"],
    queryFn: async (): Promise<{ ready: boolean; webhook: boolean } | null> => {
      const { data, error } = await supabase.functions.invoke("website-checkout", { method: "GET" });
      return error ? null : data;
    },
    retry: false,
  });
}

function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["website"] });
}

// ---------------------------------------------------------------------------
// Page

export default function AdminWebsite() {
  const fees = useFees();
  const classes = useClasses();
  const trials = useTrials();
  const bookings = useBookings();
  const payments = usePaymentSetup();

  const loading = [fees, classes, trials, bookings].some((q) => q.isLoading);
  const notApplied = [fees, classes, trials, bookings].some((q) => q.data === null);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Website</h1>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Everything bamacademyofmusic.com shows and takes bookings for: which classes are offered, trial classes,
            fees, and who has booked. The website has no admin of its own; changes here show there straight away.
          </p>
        </div>
        <PaymentStatus setup={payments.data} loading={payments.isLoading} />
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : notApplied ? (
        <div className="rounded-lg border p-4 text-sm text-muted-foreground">
          Website booking isn't switched on yet: its database update hasn't been applied.
        </div>
      ) : (
        <>
          <ClassesSection classes={classes.data ?? []} />
          <TrialsSection trials={trials.data ?? []} />
          <FeesSection fees={fees.data ?? []} />
          <BookingsSection bookings={bookings.data ?? []} />
        </>
      )}
    </div>
  );
}

function PaymentStatus({ setup, loading }: { setup: { ready: boolean; webhook: boolean } | null | undefined; loading: boolean }) {
  if (loading) return null;
  const [tone, text] = !setup
    ? ["bg-muted text-muted-foreground", "Couldn't check online payments"]
    : !setup.ready
      ? ["bg-amber-500/15 text-amber-800", "Online payments not set up: add the Razorpay keys"]
      : !setup.webhook
        ? ["bg-amber-500/15 text-amber-800", "Payments on. Razorpay webhook not set up yet"]
        : ["bg-emerald-500/15 text-emerald-700", "Online payments on"];
  return <span className={`rounded-full px-3 py-1 text-xs font-medium ${tone}`}>{text}</span>;
}

function Section({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground max-w-3xl">{intro}</p>
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Classes

function ClassesSection({ classes }: { classes: WebsiteClass[] }) {
  const refresh = useRefresh();
  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<WebsiteClass, "audience" | "on_website">> }) => {
      const { error } = await db.from("batches").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e) => toast.error(errorText(e)),
  });
  const today = todayIst();

  return (
    <Section
      title="Classes on the website"
      intro="Switch on the classes the website should show. They appear in each course's weekly timetable, with who they're for; no student is named. One that hasn't started yet can also be joined online, until its first class, while it has places and its instrument has a joining fee below."
    >
      <div className="border rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="text-left p-3">Class</th>
              <th className="text-left p-3">Who it's for</th>
              <th className="text-left p-3">Places taken</th>
              <th className="text-left p-3">On the website</th>
            </tr>
          </thead>
          <tbody>
            {classes.map((c) => {
              const full = c.max_students > 0 && c.enrolled >= c.max_students;
              return (
                <tr key={c.id} className="border-t align-top">
                  <td className="p-3">
                    <div className="font-medium">
                      {c.instruments?.name ?? "Class"} · {DOW[c.day_of_week]} {fmtTime(c.start_time)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {[
                        c.teachers?.name,
                        c.code,
                        c.semester_start && c.semester_start > today ? `starts ${fmtDay(c.semester_start)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </td>
                  <td className="p-3">
                    <select
                      aria-label={`Who ${c.code ?? "this class"} is for`}
                      value={c.audience ?? ""}
                      onChange={(e) => update.mutate({ id: c.id, patch: { audience: e.target.value || null } })}
                      className="border rounded-md h-9 px-2 bg-background"
                    >
                      <option value="">Anyone</option>
                      {AUDIENCES.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 tabular-nums">
                    {c.enrolled} of {c.max_students}
                    {full && <span className="ml-2 text-xs text-muted-foreground">(full)</span>}
                  </td>
                  <td className="p-3">
                    <Switch
                      aria-label={`Show ${c.code ?? "this class"} on the website`}
                      checked={c.on_website}
                      onCheckedChange={(on) => update.mutate({ id: c.id, patch: { on_website: on } })}
                    />
                  </td>
                </tr>
              );
            })}
            {classes.length === 0 && (
              <tr>
                <td colSpan={4} className="p-6 text-center text-muted-foreground">
                  No running classes. Add them under Schedule.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Trial classes

function TrialsSection({ trials }: { trials: TrialClass[] }) {
  const refresh = useRefresh();
  const { data: instruments = [] } = useInstruments();
  const [form, setForm] = useState({ instrument_id: "", date: "", time: "10:00", duration: "45", places: "6", weeks: "1" });

  const add = useMutation({
    mutationFn: async () => {
      if (!form.instrument_id || !form.date || !form.time) throw new Error("Pick the instrument, date and time");
      const first = new Date(istIso(form.date, form.time));
      if (Number.isNaN(first.getTime())) throw new Error("That date or time doesn't look right");
      if (first.getTime() <= Date.now()) throw new Error("Pick a time in the future");
      const weeks = Math.min(Math.max(Number(form.weeks) || 1, 1), 12);
      // India has no daylight saving, so a week is always seven days of hours.
      const rows = Array.from({ length: weeks }, (_, i) => ({
        instrument_id: form.instrument_id,
        starts_at: new Date(first.getTime() + i * 7 * 86_400_000).toISOString(),
        duration_min: Number(form.duration) || 45,
        places: Number(form.places) || 6,
      }));
      const { error } = await db.from("trial_classes").insert(rows);
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n) => {
      toast.success(n === 1 ? "Trial class added" : `${n} trial classes added`);
      refresh();
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const setOpen = useMutation({
    mutationFn: async ({ id, is_open }: { id: string; is_open: boolean }) => {
      const { error } = await db.from("trial_classes").update({ is_open }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e) => toast.error(errorText(e)),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("trial_classes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Trial class removed");
      refresh();
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const field = "border rounded-md h-9 px-2 bg-background text-sm";

  return (
    <Section
      title="Trial classes"
      intro="Single classes a newcomer can book and pay for on the website. A paid trial appears under Bookings below and in the Database as an enquiry on a trial. Switch one off to stop bookings; one with bookings can't be removed."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
        className="flex flex-wrap items-end gap-3 rounded-lg border p-4"
      >
        <label className="text-xs font-medium">
          Instrument
          <select
            required
            value={form.instrument_id}
            onChange={(e) => setForm({ ...form, instrument_id: e.target.value })}
            className={`${field} mt-1 block`}
          >
            <option value="">Choose</option>
            {instruments.map((i: any) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium">
          Date
          <Input type="date" required min={todayIst()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="mt-1 h-9" />
        </label>
        <label className="text-xs font-medium">
          Time
          <Input type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className="mt-1 h-9" />
        </label>
        <label className="text-xs font-medium">
          Minutes
          <Input type="number" min={15} max={240} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} className="mt-1 h-9 w-20" />
        </label>
        <label className="text-xs font-medium">
          Places
          <Input type="number" min={1} max={50} value={form.places} onChange={(e) => setForm({ ...form, places: e.target.value })} className="mt-1 h-9 w-20" />
        </label>
        <label className="text-xs font-medium">
          Repeat
          <select value={form.weeks} onChange={(e) => setForm({ ...form, weeks: e.target.value })} className={`${field} mt-1 block`}>
            <option value="1">Just this date</option>
            <option value="4">Same time, 4 weeks</option>
            <option value="8">Same time, 8 weeks</option>
            <option value="12">Same time, 12 weeks</option>
          </select>
        </label>
        <Button type="submit" size="sm" disabled={add.isPending}>
          {add.isPending ? "Adding…" : "Add trial class"}
        </Button>
      </form>

      <div className="border rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="text-left p-3">When</th>
              <th className="text-left p-3">Instrument</th>
              <th className="text-left p-3">Booked</th>
              <th className="text-left p-3">Taking bookings</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {trials.map((t) => (
              <tr key={t.id} className="border-t">
                <td className="p-3 whitespace-nowrap">
                  {fmtWhen(t.starts_at)} <span className="text-xs text-muted-foreground">· {t.duration_min} min</span>
                </td>
                <td className="p-3">{t.instruments?.name}</td>
                <td className="p-3 tabular-nums">
                  {t.booked} of {t.places}
                </td>
                <td className="p-3">
                  <Switch
                    aria-label={`Take bookings for the trial on ${fmtWhen(t.starts_at)}`}
                    checked={t.is_open}
                    onCheckedChange={(is_open) => setOpen.mutate({ id: t.id, is_open })}
                  />
                </td>
                <td className="p-3 text-right">
                  {t.attempts === 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm(`Remove the ${t.instruments?.name ?? ""} trial on ${fmtWhen(t.starts_at)}?`)) remove.mutate(t.id);
                      }}
                    >
                      Remove
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {trials.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  No upcoming trial classes. Add one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Fees

function FeesSection({ fees }: { fees: Fee[] }) {
  const { data: instruments = [] } = useInstruments();
  return (
    <Section
      title="Fees"
      intro="What the website charges, per instrument. Joining takes the first fee (plus any one-off registration) and makes the student, their place in the class and their login. Leave a fee empty to keep that kind of booking offline."
    >
      <div className="border rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="text-left p-3">Instrument</th>
              <th className="text-left p-3">Joining fee (₹)</th>
              <th className="text-left p-3">Every</th>
              <th className="text-left p-3">One-off registration (₹)</th>
              <th className="text-left p-3">Trial class (₹)</th>
              <th className="text-left p-3"></th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {instruments.map((i: any) => {
              const fee = fees.find((f) => f.instrument_id === i.id);
              return <FeeRow key={`${i.id}:${fee?.amount ?? ""}:${fee?.trial_fee ?? ""}`} instrument={i} fee={fee} />;
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/** One instrument's prices on the website. */
function FeeRow({ instrument, fee }: { instrument: { id: string; name: string }; fee?: Fee }) {
  const refresh = useRefresh();
  const [amount, setAmount] = useState(fee?.amount != null ? String(fee.amount) : "");
  const [registration, setRegistration] = useState(fee ? String(fee.registration_fee) : "0");
  const [trial, setTrial] = useState(fee?.trial_fee != null ? String(fee.trial_fee) : "");
  const [cycle, setCycle] = useState<Fee["fee_cycle"]>(fee?.fee_cycle ?? "monthly");
  const [active, setActive] = useState(fee?.is_active ?? true);

  const save = useMutation({
    mutationFn: async () => {
      const money = (v: string, what: string) => {
        if (!v.trim()) return null;
        const n = Number(v);
        if (!(n > 0)) throw new Error(`Enter the ${what} as a number, or leave it empty`);
        return n;
      };
      const { error } = await db.from("website_fees").upsert({
        instrument_id: instrument.id,
        amount: money(amount, "joining fee"),
        fee_cycle: cycle,
        registration_fee: Number(registration) || 0,
        trial_fee: money(trial, "trial fee"),
        is_active: active,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${instrument.name} fees saved`);
      refresh();
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <tr className="border-t">
      <td className="p-3 font-medium">{instrument.name}</td>
      <td className="p-3">
        <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="e.g. 3500" className="w-28" aria-label={`${instrument.name} joining fee`} />
      </td>
      <td className="p-3">
        <select value={cycle} onChange={(e) => setCycle(e.target.value as Fee["fee_cycle"])} className="border rounded-md h-9 px-2 bg-background" aria-label={`${instrument.name} fee period`}>
          <option value="monthly">per month</option>
          <option value="quarterly">per quarter</option>
          <option value="semester">per semester</option>
        </select>
      </td>
      <td className="p-3">
        <Input value={registration} onChange={(e) => setRegistration(e.target.value)} inputMode="decimal" className="w-24" aria-label={`${instrument.name} registration fee`} />
      </td>
      <td className="p-3">
        <Input value={trial} onChange={(e) => setTrial(e.target.value)} inputMode="decimal" placeholder="e.g. 500" className="w-24" aria-label={`${instrument.name} trial class fee`} />
      </td>
      <td className="p-3">
        <label className="flex items-center gap-2 text-xs whitespace-nowrap">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Book online
        </label>
      </td>
      <td className="p-3 text-right">
        <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Bookings

function bookingStatus(b: any): { text: string; tone: string } {
  if (b.status === "paid") return { text: b.kind === "trial" ? "Trial booked" : "Joined", tone: "text-emerald-600" };
  if (b.status === "processing") return { text: "Paid, being set up", tone: "text-muted-foreground" };
  if (b.status === "error" && b.razorpay_payment_id) return { text: "Paid, needs you", tone: "text-red-600 font-medium" };
  if (b.status === "error") return { text: "Payment didn't start", tone: "text-muted-foreground" };
  return { text: "Started, not paid", tone: "text-muted-foreground" };
}

function BookingsSection({ bookings }: { bookings: any[] }) {
  return (
    <Section
      title="Bookings"
      intro="The latest 50 from the website. A paid joining booking becomes a student on its own, with their place, the payment and a login; a paid trial becomes an enquiry. Only one marked “Paid, needs you” needs anything from you."
    >
      <div className="border rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="text-left p-3">When</th>
              <th className="text-left p-3">Student</th>
              <th className="text-left p-3">For</th>
              <th className="text-left p-3">Amount</th>
              <th className="text-left p-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => {
              const status = bookingStatus(b);
              const what =
                b.kind === "trial"
                  ? `${b.trial_classes?.instruments?.name ?? ""} trial · ${b.trial_classes?.starts_at ? fmtWhen(b.trial_classes.starts_at) : ""}`
                  : [
                      b.batches?.instruments?.name,
                      b.batches ? `${DOW[b.batches.day_of_week]} ${fmtTime(b.batches.start_time)}` : null,
                      b.batches?.code,
                    ]
                      .filter(Boolean)
                      .join(" · ");
              return (
                <tr key={b.id} className="border-t align-top">
                  <td className="p-3 text-muted-foreground whitespace-nowrap">{fmtWhen(b.created_at)}</td>
                  <td className="p-3">
                    <div className="font-medium">
                      {b.student_name}
                      {b.student_age ? <span className="font-normal text-muted-foreground">, {b.student_age}</span> : null}
                    </div>
                    <div className="text-xs text-muted-foreground">{[b.parent_name, b.phone].filter(Boolean).join(" · ")}</div>
                    {b.username && <div className="text-xs font-mono mt-0.5">{b.username}</div>}
                  </td>
                  <td className="p-3">
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">{b.kind === "trial" ? "Trial" : "Join"}</span>
                    <div>{what}</div>
                  </td>
                  <td className="p-3 tabular-nums">{formatINR(Number(b.amount))}</td>
                  <td className="p-3">
                    <span className={status.tone}>{status.text}</span>
                    {b.notes && b.status !== "pending" && <div className="text-xs text-muted-foreground mt-0.5 max-w-xs">{b.notes}</div>}
                  </td>
                </tr>
              );
            })}
            {bookings.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  No bookings yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
