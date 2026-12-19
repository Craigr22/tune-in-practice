import { Link } from "react-router-dom";
import AdminClasses from "./Classes";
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
  open_for_booking?: boolean;
  instruments: { name: string } | null;
  teachers: { name: string } | null;
  enrolled: number;
}

/** Null until the database update has been applied. */
function usePortalQuery<T>(key: string, fn: () => Promise<{ data: T | null; error: any }>, enabled = true) {
  return useQuery({
    queryKey: ["website", key],
    enabled,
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

const useFees = (enabled: boolean) => usePortalQuery<Fee[]>("fees", () => db.from("website_fees").select("*"), enabled);

function useClasses(enabled: boolean) {
  return usePortalQuery<WebsiteClass[]>("classes", async () => {
    const { data, error } = await db
      .from("batches")
      .select(
        "*, instruments(name), teachers(name), enrollments(count)",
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
  }, enabled);
}

const useBookings = (enabled: boolean) =>
  usePortalQuery<any[]>("bookings", () =>
    db
      .from("website_bookings")
      .select(
        "id, created_at, kind, student_name, student_age, parent_name, phone, amount, status, username, notes, razorpay_payment_id, batches(code, day_of_week, start_time, instruments(name)), trial_classes(starts_at, instruments(name))",
      )
      .order("created_at", { ascending: false })
      .limit(50),
    enabled,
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
  return () => { qc.invalidateQueries({ queryKey: ["website"] }); qc.invalidateQueries({ queryKey: ["batch-list"] }); };
}

// ---------------------------------------------------------------------------
// Page

export default function AdminWebsite({ part = "bookings" }: { part?: "bookings" | "trials" | "classes" | "fees" }) {
  const fees = useFees(part === "fees");
  const classes = useClasses(part === "classes");
  const bookings = useBookings(part === "bookings");
  const payments = usePaymentSetup();
  const active = part === "fees" ? fees : part === "classes" ? classes : bookings;

  return (
    <div className="min-w-0 p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Website</h1>
          <p className="text-sm text-muted-foreground">Manage public availability, fees and online bookings.</p>
        </div>
        <PaymentStatus setup={payments.data} loading={payments.isLoading} />
      </div>
      {part === "trials" ? <AdminClasses mode="trials" embedded /> :
        active.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> :
        active.isError ? <div role="alert" className="rounded-lg border p-4 text-sm">Couldn't load this page. <Button variant="outline" size="sm" onClick={() => active.refetch()}>Retry</Button></div> :
        active.data === null ? <div className="rounded-lg border p-4 text-sm text-muted-foreground">Website booking isn't switched on yet: its database update hasn't been applied.</div> :
        part === "classes" ? <ClassesSection classes={classes.data ?? []} /> :
        part === "fees" ? <FeesSection fees={fees.data ?? []} /> :
        <BookingsSection bookings={bookings.data ?? []} />}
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
      intro="Switch on the classes the website should show. They appear in each course's weekly timetable, with who they're for; no student is named. One that hasn't started yet can also be joined online, until its first class, while it has places and its instrument has a joining fee."
    >
      <Link to="/admin/schedule/classes" className="text-sm text-primary underline underline-offset-2">Manage class schedule and capacity</Link>
      <div className="min-w-0 border rounded-lg overflow-x-auto">
        <table className="block md:table w-full text-sm">
          <thead className="hidden md:table-header-group bg-muted">
            <tr>
              <th className="text-left p-3">Class</th>
              <th className="text-left p-3">Who it's for</th>
              <th className="text-left p-3">Places taken</th>
              <th className="text-left p-3">On the website</th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            {classes.map((c) => {
              const full = c.max_students > 0 && c.enrolled >= c.max_students;
              return (
                <tr key={c.id} className="grid grid-cols-2 md:table-row border-t align-top">
                  <td className="col-span-2 min-w-0 p-3">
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
                  <td className="min-w-0 p-3">
                    <span className="block md:hidden text-xs text-muted-foreground mb-1">Who it’s for</span>
                    <select
                      aria-label={`Who ${c.code ?? "this class"} is for`}
                      value={c.audience ?? ""}
                      onChange={(e) => update.mutate({ id: c.id, patch: { audience: e.target.value || null } })}
                      className="max-w-full border rounded-md h-9 px-2 bg-background"
                    >
                      <option value="">Anyone</option>
                      {AUDIENCES.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="min-w-0 p-3 tabular-nums">
                    <span className="block md:hidden text-xs text-muted-foreground mb-1">Places taken</span>
                    {c.enrolled} of {c.max_students}
                    {full && <span className="ml-2 text-xs text-muted-foreground">(full)</span>}
                    {c.open_for_booking === false && <span className="block text-xs text-amber-700">Closed to new students</span>}
                  </td>
                  <td className="col-span-2 min-w-0 p-3">
                    <span className="block md:hidden text-xs text-muted-foreground mb-1">On the website</span>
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
                <td colSpan={4} className="col-span-2 p-6 text-center text-muted-foreground">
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
// Fees

function FeesSection({ fees }: { fees: Fee[] }) {
  const { data: instruments = [] } = useInstruments();
  return (
    <Section
      title="Fees"
      intro="What the website charges, per instrument. Joining takes the first fee (plus any one-off registration) and makes the student, their place in the class and their login. Leave a fee empty to keep that kind of booking offline."
    >
      <div className="min-w-0 border rounded-lg overflow-x-auto">
        <table className="block md:table w-full text-sm">
          <thead className="hidden md:table-header-group bg-muted">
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
          <tbody className="block md:table-row-group">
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
    <tr className="grid grid-cols-2 md:table-row border-t">
      <td className="col-span-2 p-3 font-medium">{instrument.name}</td>
      <td className="min-w-0 p-3">
        <span className="block md:hidden text-xs text-muted-foreground mb-1">Joining fee (₹)</span>
        <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="e.g. 3500" className="w-full md:w-28" aria-label={`${instrument.name} joining fee`} />
      </td>
      <td className="min-w-0 p-3">
        <span className="block md:hidden text-xs text-muted-foreground mb-1">Every</span>
        <select value={cycle} onChange={(e) => setCycle(e.target.value as Fee["fee_cycle"])} className="max-w-full border rounded-md h-9 px-2 bg-background" aria-label={`${instrument.name} fee period`}>
          <option value="monthly">per month</option>
          <option value="quarterly">per quarter</option>
          <option value="semester">per semester</option>
        </select>
      </td>
      <td className="min-w-0 p-3">
        <span className="block md:hidden text-xs text-muted-foreground mb-1">Registration (₹)</span>
        <Input value={registration} onChange={(e) => setRegistration(e.target.value)} inputMode="decimal" className="w-full md:w-24" aria-label={`${instrument.name} registration fee`} />
      </td>
      <td className="min-w-0 p-3">
        <span className="block md:hidden text-xs text-muted-foreground mb-1">Trial fee (₹)</span>
        <Input value={trial} onChange={(e) => setTrial(e.target.value)} inputMode="decimal" placeholder="e.g. 500" className="w-full md:w-24" aria-label={`${instrument.name} trial class fee`} />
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
      <div className="min-w-0 border rounded-lg overflow-x-auto">
        <table className="block md:table w-full text-sm">
          <thead className="hidden md:table-header-group bg-muted">
            <tr>
              <th className="text-left p-3">When</th>
              <th className="text-left p-3">Student</th>
              <th className="text-left p-3">For</th>
              <th className="text-left p-3">Amount</th>
              <th className="text-left p-3">Status</th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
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
                <tr key={b.id} className="grid grid-cols-2 md:table-row border-t align-top">
                  <td className="col-span-2 min-w-0 p-3 text-muted-foreground md:whitespace-nowrap">{fmtWhen(b.created_at)}</td>
                  <td className="col-span-2 min-w-0 p-3 break-words">
                    <div className="font-medium">
                      {b.student_name}
                      {b.student_age ? <span className="font-normal text-muted-foreground">, {b.student_age}</span> : null}
                    </div>
                    <div className="text-xs text-muted-foreground">{[b.parent_name, b.phone].filter(Boolean).join(" · ")}</div>
                    {b.username && <div className="text-xs font-mono mt-0.5">{b.username}</div>}
                  </td>
                  <td className="col-span-2 min-w-0 p-3 break-words">
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">{b.kind === "trial" ? "Trial" : "Join"}</span>
                    <div>{what}</div>
                  </td>
                  <td className="min-w-0 p-3 tabular-nums">{formatINR(Number(b.amount))}</td>
                  <td className="min-w-0 p-3 break-words">
                    <span className={status.tone}>{status.text}</span>
                    {b.notes && b.status !== "pending" && <div className="text-xs text-muted-foreground mt-0.5 max-w-xs">{b.notes}</div>}
                  </td>
                </tr>
              );
            })}
            {bookings.length === 0 && (
              <tr>
                <td colSpan={5} className="col-span-2 p-6 text-center text-muted-foreground">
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
