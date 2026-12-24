import { useMemo, useState } from "react";
import { Navigate, useSearchParams, useLocation, Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useInstruments } from "@/hooks/useTeachers";
import { useBatchList, useSetBatchOpen } from "@/hooks/useBatches";
import { useDeleteTrial, useSetBookingStatus, useTrialClasses, useUpdateTrial } from "@/hooks/useTrials";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import BatchFormDialog from "@/components/admin/BatchFormDialog";
import BatchDetailDialog from "@/components/admin/BatchDetailDialog";
import { BookTrialDialog, TrialFormDialog } from "@/components/admin/TrialDialogs";
import { whatsappLink } from "@/lib/people";
import { todayLocalIso } from "@/lib/date";
import {
  BOOKING_STATUS, CLASS_INSTRUMENTS, INSTRUMENT_LABELS, WEEK_ORDER, dayName, instrumentKey, longDate, outsideHours,
  ageLabel, placesLine, placesTaken, sourceLabel, timeRange, trialState, websitePlaces,
  type ClassInstrument, type TrialBooking, type TrialClass, type TrialState,
} from "@/lib/classes";

type Filter = "all" | ClassInstrument;

const FULL_DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Tag({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "muted" | "good" | "warn" }) {
  const tones = {
    plain: "bg-muted text-foreground",
    muted: "bg-muted text-muted-foreground",
    good: "bg-emerald-500/15 text-emerald-700",
    warn: "bg-amber-500/15 text-amber-700",
  };
  return <span className={`text-[11px] px-1.5 py-0.5 rounded-full whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

const STATE_TAG: Record<TrialState, { label: string; tone: "good" | "warn" | "muted" }> = {
  open: { label: "Open", tone: "good" },
  started: { label: "Started", tone: "good" },
  full: { label: "Full", tone: "warn" },
  closed: { label: "Closed", tone: "muted" },
  past: { label: "Finished", tone: "muted" },
};

/** Ukulele, violin, guitar and Early Music: regular classes and trial classes together. */
export default function AdminClasses({ mode = "all", embedded = false }: { mode?: "all" | "trials" | "regular"; embedded?: boolean } = {}) {
  const { role } = useAuth();
  const [params, setParams] = useSearchParams();
  const raw = params.get("instrument");
  const filter: Filter = CLASS_INSTRUMENTS.includes(raw as ClassInstrument) ? (raw as ClassInstrument) : "all";
  const setFilter = (f: Filter) => setParams(f === "all" ? {} : { instrument: f }, { replace: true });

  const { data: instruments = [] } = useInstruments();
  const { data: classes = [], isLoading: classesLoading, isError: classesError } = useBatchList();
  const [showPast, setShowPast] = useState(false);
  const { data: trials, isLoading: trialsLoading, isError: trialsError } = useTrialClasses();
  const { data: pastTrials } = useTrialClasses(true, showPast);

  const [classForm, setClassForm] = useState<any | null | undefined>(undefined); // undefined = closed
  const location = useLocation();
  const [studentsOf, setStudentsOf] = useState<string | null>(location.state?.batch ?? null);
  const [trialForm, setTrialForm] = useState<TrialClass | null | undefined>(undefined);
  const [booking, setBooking] = useState<TrialClass | null>(null);

  const byKey = useMemo(() => {
    const m = new Map<ClassInstrument, { id: string; name: string }>();
    for (const i of instruments as { id: string; name: string }[]) {
      const k = instrumentKey(i.name);
      if (k && !m.has(k)) m.set(k, i);
    }
    return m;
  }, [instruments]);

  const matches = (name: string | null | undefined) => {
    const k = instrumentKey(name);
    return (mode !== "all" && filter === "all") || (!!k && (filter === "all" || k === filter));
  };

  const shownClasses = useMemo(
    () => (classes as any[])
      .filter((b) => b.is_active && matches(b.instruments?.name))
      .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [classes, filter, mode],
  );
  const shownTrials = useMemo(() => (trials ?? []).filter((t) => matches(t.instruments?.name)), [trials, filter, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownPast = useMemo(() => (pastTrials ?? []).filter((t) => matches(t.instruments?.name)), [pastTrials, filter, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (role !== "admin") return <Navigate to="/" replace />;

  const showInstrument = filter === "all";
  const chosenId = filter === "all" ? undefined : byKey.get(filter)?.id;
  const missingInstrument = filter !== "all" && !byKey.has(filter);
  const label = (k: ClassInstrument) => byKey.get(k)?.name ?? INSTRUMENT_LABELS[k];

  return (
    <div className={embedded ? "min-w-0 space-y-6" : "max-w-5xl mx-auto p-4 sm:p-6 space-y-6"}>
      <div className="space-y-3">
        {!embedded && <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Batches</h1>
          <details className="relative">
            <summary className="cursor-pointer rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Add batch</summary>
            <div className="absolute right-0 z-10 mt-1 grid w-44 rounded-md border bg-card p-1 shadow-lg">
              <Button variant="ghost" disabled={missingInstrument} onClick={e => {
                e.currentTarget.closest("details")?.removeAttribute("open");
                setClassForm(null);
              }}>Regular class</Button>
              <Button variant="ghost" disabled={trialsLoading || trialsError || trials == null || missingInstrument} onClick={e => {
                e.currentTarget.closest("details")?.removeAttribute("open");
                setTrialForm(null);
              }}>Trial class</Button>
            </div>
          </details>
        </div>}
        <div className="flex gap-4 text-sm">
          {["classes", "trials"].map(type => <Link key={type}
            className={((mode === "trials") === (type === "trials")) ? "border-b-2 border-primary pb-1 font-semibold" : "text-muted-foreground"}
            to={"/admin/schedule/" + type + location.search}>{type === "classes" ? "Regular classes" : "Trial classes"}</Link>)}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Instrument">
          {(["all", ...CLASS_INSTRUMENTS] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-sm rounded-full border ${filter === f ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
            >
              {f === "all" ? "All" : label(f)}
            </button>
          ))}
        </div>
        {missingInstrument && (
          <p className="text-sm text-amber-700">
            {label(filter as ClassInstrument)} isn't set up as an instrument yet, so its classes can't be added.
          </p>
        )}
      </div>

      {/* Regular classes */}
      {mode !== "trials" && <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            {mode === "all" && <h2 className="text-lg font-semibold">Regular classes</h2>}
            <p className="text-xs text-muted-foreground">Edit a class to publish its timetable. Online joining closes when the first lesson starts.</p>
          </div>
          <Link to="/admin/schedule/records" className="text-sm text-sky-800 underline">Records & archive</Link>
        </div>
        {classesLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : classesError ? <p role="alert" className="text-sm text-destructive">Couldn't load classes. Try again.</p> : shownClasses.length === 0 ? (
          <p className="text-sm text-muted-foreground rounded-lg border p-4">No running classes{filter === "all" ? "" : ` for ${label(filter as ClassInstrument).toLowerCase()}`} yet.</p>
        ) : (
          WEEK_ORDER.filter((d) => shownClasses.some((b) => b.day_of_week === d)).map((d) => (
            <div key={d} className="space-y-2">
              <h3 className="text-sm font-medium text-muted-foreground">{FULL_DAY[d]}</h3>
              {shownClasses.filter((b) => b.day_of_week === d).map((b) => (
                <ClassCard
                  key={b.id}
                  b={b}
                  showInstrument={showInstrument}
                  onEdit={() => setClassForm(b)}
                  onStudents={() => setStudentsOf(b.id)}
                />
              ))}
            </div>
          ))
        )}

      </section>}

      {/* Trial classes */}
      {mode !== "regular" && <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            {mode !== "trials" && <h2 className="text-lg font-semibold">Trial classes</h2>}
            <p className="text-xs text-muted-foreground">One-off classes to try. Every booking takes a place, however it was made.</p>
          </div>
        </div>
        {trialsLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : trialsError ? <p role="alert" className="text-sm text-destructive">Couldn't load trial classes. Try again.</p> : trials === null ? (
          <p className="text-sm text-muted-foreground rounded-lg border p-4">
            Trial classes need this update's database changes. Ask Lovable to apply the latest migration.
          </p>
        ) : shownTrials.length === 0 ? (
          <p className="text-sm text-muted-foreground rounded-lg border p-4">No trial classes coming up.</p>
        ) : (
          <TrialList trials={shownTrials} showInstrument={showInstrument} onEdit={setTrialForm} onBook={setBooking} />
        )}
        {trials != null && (
          <div className="space-y-3">
            <Button variant="ghost" size="sm" onClick={() => setShowPast((v) => !v)}>
              {showPast ? "Hide past trials" : "Show past trials"}
            </Button>
            {showPast && (shownPast.length === 0
              ? <p className="text-sm text-muted-foreground">No past trials.</p>
              : <TrialList trials={shownPast} showInstrument={showInstrument} onEdit={setTrialForm} onBook={setBooking} />)}
          </div>
        )}
      </section>}

      <BatchFormDialog
        open={classForm !== undefined}
        batch={classForm ?? null}
        instrumentId={chosenId}
        onClose={() => setClassForm(undefined)}
      />
      <BatchDetailDialog batchId={studentsOf} onClose={() => setStudentsOf(null)} />
      <TrialFormDialog
        open={trialForm !== undefined}
        trial={trialForm ?? null}
        allInstruments
        instrumentId={chosenId}
        onClose={() => setTrialForm(undefined)}
      />
      <BookTrialDialog trial={booking} onClose={() => setBooking(null)} />
    </div>
  );
}

function ClassCard({ b, showInstrument, onEdit, onStudents }: {
  b: any;
  showInstrument: boolean;
  onEdit: () => void;
  onStudents: () => void;
}) {
  const setOpen = useSetBatchOpen();
  const cap = b.max_students ?? 0;
  const full = cap > 0 && b.enrolled >= cap;
  const canClose = "open_for_booking" in b;
  const open = b.open_for_booking !== false;
  const startsLater = b.semester_start && b.semester_start > todayLocalIso();

  const toggle = (v: boolean) =>
    setOpen.mutate({ id: b.id, open: v }, {
      onSuccess: () => toast.success(v ? `${b.code ?? "Class"} is taking new students` : `${b.code ?? "Class"} closed to new students`),
      onError: (e) => toast.error(e.message),
    });

  return (
    <div className={`rounded-lg border bg-card p-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center ${!open ? "opacity-75" : ""}`}>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded" style={{ background: "var(--paper-cool)", color: "var(--navy)" }}>
            {b.code ?? "—"}
          </span>
          <span className="font-medium">{dayName(b.day_of_week)} {timeRange(b.start_time, b.duration_min)}</span>
          {showInstrument && <span className="text-sm">{b.instruments?.name}</span>}
          {b.audience && <Tag>{b.audience}</Tag>}
          {ageLabel(b.min_age, b.max_age) && <Tag>{ageLabel(b.min_age, b.max_age)}</Tag>}
          {b.level && <Tag>{b.level}</Tag>}
          {"on_website" in b && <Tag tone={b.on_website ? "good" : "muted"}>{b.on_website ? "Listed on website" : "Hidden from website"}</Tag>}
          {!open && <Tag tone="muted">Not taking students</Tag>}
        </div>
        <div className="text-xs text-muted-foreground">
          {b.locations?.name ?? "No room"} · {b.teachers?.name ?? "No teacher yet"}
          {startsLater && <> · Starts {longDate(b.semester_start)}</>}
        </div>
        <div className={`text-xs ${full ? "text-amber-700 font-medium" : ""}`}>{placesLine(b.enrolled, cap)}</div>
        {b.on_website && open && cap > 0 && !full && "release_in_halves" in b && (() => {
          const w = websitePlaces(cap, b.enrolled, b.release_in_halves);
          return (
            <div className="text-xs text-muted-foreground">
              Website shows {w.left} {w.left === 1 ? "place" : "places"} left{w.firstHalf ? " · first half released" : ""}
            </div>
          );
        })()}
        {outsideHours(b.start_time, b.duration_min) && (
          <div className="text-xs text-amber-700">Outside BAM's hours (7 am to 10 pm)</div>
        )}
      </div>
      <div className="flex items-center gap-2 flex-wrap sm:justify-end">
        {canClose && (
          <label className="flex items-center gap-2 text-xs mr-1">
            <Switch checked={open} disabled={setOpen.isPending} onCheckedChange={toggle} aria-label={`${b.code ?? "Class"} taking new students`} />
            Online admissions
          </label>
        )}
        <Button variant="outline" size="sm" onClick={onStudents}>Students</Button>
        <Button variant="outline" size="sm" onClick={onEdit}>Edit</Button>
      </div>
    </div>
  );
}

function TrialList({ trials, showInstrument, onEdit, onBook }: {
  trials: TrialClass[];
  showInstrument: boolean;
  onEdit: (t: TrialClass) => void;
  onBook: (t: TrialClass) => void;
}) {
  const dates = [...new Set(trials.map((t) => t.on_date))];
  return (
    <div className="space-y-4">
      {dates.map((d) => (
        <div key={d} className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">{longDate(d)}</h3>
          {trials.filter((t) => t.on_date === d).map((t) => (
            <TrialCard key={t.id} t={t} showInstrument={showInstrument} onEdit={() => onEdit(t)} onBook={() => onBook(t)} />
          ))}
        </div>
      ))}
    </div>
  );
}

function TrialCard({ t, showInstrument, onEdit, onBook }: {
  t: TrialClass;
  showInstrument: boolean;
  onEdit: () => void;
  onBook: () => void;
}) {
  const update = useUpdateTrial();
  const del = useDeleteTrial();
  const state = trialState(t);
  const taken = placesTaken(t.trial_bookings);
  const bookable = state === "open" || state === "started";
  const tag = STATE_TAG[state];
  const why = state === "full" ? "It's full" : state === "closed" ? "It's closed" : state === "past" ? "It has finished" : "";

  const setOpen = (v: boolean) =>
    update.mutate({ id: t.id, is_open: v }, {
      onSuccess: () => toast.success(v ? "Trial open for booking" : "Trial closed. Everyone booked keeps their place."),
      onError: (e) => toast.error(e.message),
    });

  const remove = () => {
    if (!window.confirm(`Delete the ${t.instruments?.name ?? ""} trial on ${longDate(t.on_date)}?`)) return;
    del.mutate(t.id, { onSuccess: () => toast.success("Trial deleted"), onError: (e) => toast.error(e.message) });
  };

  return (
    <div className="rounded-lg border bg-card p-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium">{timeRange(t.start_time, t.duration_min)}</span>
            {showInstrument && <span className="text-sm">{t.instruments?.name}</span>}
            {t.audience && <Tag>{t.audience}</Tag>}
            {ageLabel(t.min_age, t.max_age) && <Tag>{ageLabel(t.min_age, t.max_age)}</Tag>}
            <Tag tone={tag.tone}>{tag.label}</Tag>
          </div>
          <div className="text-xs text-muted-foreground">
            {t.locations?.name ?? "No room yet"} · {t.teachers?.name ?? "No teacher yet"}
          </div>
          <div className={`text-xs ${taken >= t.places ? "text-amber-700 font-medium" : ""}`}>{placesLine(taken, t.places)}</div>
          {outsideHours(t.start_time, t.duration_min) && (
            <div className="flex items-center gap-1 text-xs text-amber-700">
              <AlertTriangle className="w-3.5 h-3.5" /> Outside BAM's hours (7 am to 10 pm)
            </div>
          )}
          {t.notes && <div className="text-xs text-muted-foreground italic">{t.notes}</div>}
        </div>
        <div className="flex items-center gap-2 flex-wrap sm:justify-end">
          {state !== "past" && (
            <label className="flex items-center gap-2 text-xs mr-1">
              <Switch checked={t.is_open} disabled={update.isPending} onCheckedChange={setOpen} aria-label="Open for booking" />
              Open
            </label>
          )}
          <Button size="sm" onClick={onBook} disabled={!bookable} title={why || undefined}>Add booking</Button>
          <Button variant="outline" size="sm" onClick={onEdit}>Edit</Button>
          {(t.trial_bookings ?? []).length === 0 && !t.website_attempts && (
            <Button variant="ghost" size="sm" onClick={remove} disabled={del.isPending}>Delete</Button>
          )}
        </div>
      </div>
      {(t.trial_bookings ?? []).length > 0 && (
        <ul className="border-t pt-2 space-y-2">
          {t.trial_bookings!.map((b) => <BookingRow key={b.id} b={b} />)}
        </ul>
      )}
    </div>
  );
}

export function BookingRow({ b }: { b: TrialBooking }) {
  const setStatus = useSetBookingStatus();
  const [confirming, setConfirming] = useState(false);
  const wa = whatsappLink(b.phone);
  const who = [b.category, b.category === "Kid" && b.kid_age ? `${b.kid_age} yrs` : null].filter(Boolean).join(", ");
  const change = (status: TrialBooking["status"]) =>
    setStatus.mutate({ id: b.id, status }, {
      onSuccess: () => { setConfirming(false); if (status === "cancelled") toast.success(`${b.name}'s booking cancelled. The place is free again.`); },
      onError: (e) => toast.error(e.message),
    });
  const cancelled = b.status === "cancelled";

  return (
    <li className={`flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between text-sm ${cancelled ? "opacity-60" : ""}`}>
      <div className="min-w-0">
        <span className={`font-medium ${cancelled ? "line-through" : ""}`}>{b.name}</span>
        {" · "}
        {wa ? <a href={wa} target="_blank" rel="noreferrer" className="underline underline-offset-2">{b.phone}</a> : b.phone}
        <span className="text-xs text-muted-foreground">
          {who && <> · {who}</>} · {sourceLabel(b.source)}
          {b.notes && <> · {b.notes}</>}
        </span>
      </div>
      <div className="flex items-center gap-1 flex-wrap">
        {b.website ? (
          <Tag tone={b.website === "paid" ? "good" : "warn"}>{b.website === "paid" ? "Paid online" : "Payment pending"}</Tag>
        ) : cancelled ? (
          <Tag tone="muted">Cancelled</Tag>
        ) : confirming ? (
          <>
            <span className="text-xs">Cancel this booking?</span>
            <Button variant="destructive" size="sm" disabled={setStatus.isPending} onClick={() => change("cancelled")}>Yes, cancel</Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>Keep</Button>
          </>
        ) : (
          <>
            {(["booked", "attended", "no_show"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={b.status === s}
                disabled={setStatus.isPending}
                onClick={() => b.status !== s && change(s)}
                className={`text-xs px-2 py-1 rounded-full border ${b.status === s ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
              >
                {BOOKING_STATUS[s]}
              </button>
            ))}
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>Cancel</Button>
          </>
        )}
      </div>
    </li>
  );
}
