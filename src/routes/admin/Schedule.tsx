import { useTrialClasses } from "@/hooks/useTrials";
import { BookingRow } from "./Classes";
import { longDate, clock, ageLabel, placesLine, placesTaken } from "@/lib/classes";
import { RoomWeekView } from "@/components/admin/RoomWeekView";
import { classDetails, weekDates, weekOf, type RoomEntry } from "@/lib/roomWeek";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Calendar, dateFnsLocalizer, Views, type Event } from "react-big-calendar";
import { useIsPhone } from "@/hooks/useIsPhone";
import { format, parse, startOfWeek, getDay } from "date-fns";
import { enUS } from "date-fns/locale";
import withDragAndDropModule from "react-big-calendar/lib/addons/dragAndDrop";
import "react-big-calendar/lib/css/react-big-calendar.css";
import "react-big-calendar/lib/addons/dragAndDrop/styles.css";
import "@/styles/calendar.css";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { useBatchList, useSetBatchActive } from "@/hooks/useBatches";
import { useBatchStats, useBatchStudents } from "@/hooks/useBatchStats";
import { BatchStatsLine } from "@/components/teacher/BatchStatsStrip";
import { useEnrolmentHistory } from "@/hooks/useAttrition";
import { attritionFor, attritionLine } from "@/lib/attrition";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Pencil, Users, Archive, RotateCcw, Ban } from "lucide-react";
import { toast } from "sonner";
import BatchDetailDialog from "@/components/admin/BatchDetailDialog";
import BatchFormDialog from "@/components/admin/BatchFormDialog";
import { calendarQueryRange, sessionDateTimes } from "@/lib/calendar";

const locales = { "en-US": enUS };
const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales });

// Sessions can be dragged to another day/time and resized to change length.
// The add-on is a CommonJS module: depending on the bundler its default
// export arrives as the function itself or wrapped in { default }.
const withDragAndDrop: typeof withDragAndDropModule =
  (withDragAndDropModule as any).default ?? withDragAndDropModule;
const DnDCalendar = withDragAndDrop(Calendar as any);

// Nicer, less cluttered labels than the rbc defaults.
const calendarFormats = {
  timeGutterFormat: (date: Date, _c: any, loc: any) => loc.format(date, "h a", _c),
  dayFormat: (date: Date, _c: any, loc: any) => loc.format(date, "EEE d", _c),
  weekdayFormat: (date: Date, _c: any, loc: any) => loc.format(date, "EEE", _c),
  eventTimeRangeFormat: ({ start, end }: { start: Date; end: Date }, _c: any, loc: any) =>
    `${loc.format(start, "h:mm", _c)}–${loc.format(end, "h:mm a", _c)}`,
};

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Row = {
  id: string;
  batch_id: string;
  scheduled_date: string;
  status: string;
  start_time: string | null;
  duration_min: number | null;
  batches: {
    id: string;
    is_active: boolean;
    code: string | null;
    start_time: string;
    duration_min: number;
    teacher_id: string | null;
    instrument_id: string;
    location_id: string | null;
    audience?: string | null;
    level?: string | null;
    min_age?: number | null;
    max_age?: number | null;
    teachers: { name: string } | null;
    instruments: { name: string } | null;
    locations: { name: string } | null;
  } | null;
};

// Distinct colors per room so the two studios read at a glance.
const ROOM_COLORS = [
  { bg: "hsl(221 83% 53%)", fg: "#fff" }, // blue
  { bg: "hsl(160 84% 39%)", fg: "#fff" }, // green
  { bg: "hsl(38 92% 50%)", fg: "#000" },  // amber
  { bg: "hsl(280 65% 60%)", fg: "#fff" }, // purple
];

export default function AdminSchedule({ view = "calendar" }: { view?: "calendar" | "classes" }) {
  // A seven-column grid is unreadable on a phone; agenda lists the same
  // sessions as a scrollable list of days.
  const isPhone = useIsPhone();
  const [calView, setCalView] = useState<any>(isPhone ? Views.AGENDA : Views.WEEK);
  useEffect(() => { setCalView(isPhone ? Views.AGENDA : Views.WEEK); }, [isPhone]);
  /**
   * The views on offer change with the screen, but the chosen view only
   * catches up in the effect above — after a render. In between, the calendar
   * was asked for a view it had not been given (Week on a phone, Agenda on a
   * desktop), looked it up, found nothing, and threw. It took the whole admin
   * landing page with it whenever the width crossed the phone breakpoint,
   * including on first load. So the view it is given is always one it has.
   */
  const calViews = isPhone ? [Views.AGENDA, Views.DAY, Views.MONTH] : [Views.WEEK, Views.MONTH, Views.DAY];
  const shownView = calViews.includes(calView) ? calView : calViews[0];
  const isAgenda = shownView === Views.AGENDA;

  const { role } = useAuth();
  const qc = useQueryClient();
  const [formBatch, setFormBatch] = useState<any | null | undefined>(undefined); // undefined = closed
  const [selectedSession, setSelectedSession] = useState<Row | null>(null);
  const [sessionEdit, setSessionEdit] = useState({ date: "", time: "", duration: 60 });
  const location = useLocation();
  const [openBatch, setOpenBatch] = useState<string | null>(location.state?.batch ?? null);
  const [cancellingBatch, setCancellingBatch] = useState<any | null>(null);
  const [queryRange, setQueryRange] = useState(() => calendarQueryRange(null));
  // By room (each room's week, one above the other) or the time grid.
  const [layout, setLayout] = useState<"rooms" | "grid">("rooms");
  const [monday, setMonday] = useState(() => weekOf(new Date()));
  useEffect(() => {
    if (view !== "calendar") return;
    setQueryRange(layout === "rooms" ? { start: monday, end: weekDates(monday)[6] } : calendarQueryRange(null));
  }, [layout, monday, view]);
  const setActive = useSetBatchActive();

  const openSession = (session: Row) => {
    setSelectedSession(session);
    setSessionEdit({
      date: session.scheduled_date,
      time: (session.start_time ?? session.batches?.start_time ?? "00:00").slice(0, 5),
      duration: session.duration_min ?? session.batches?.duration_min ?? 60,
    });
  };

  const { data: sessions = [] } = useQuery({
    queryKey: ["admin-sessions", queryRange.start, queryRange.end],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sessions")
        .select("id, batch_id, scheduled_date, status, start_time, duration_min, batches!inner(id, is_active, code, start_time, duration_min, teacher_id, instrument_id, location_id, audience, level, min_age, max_age, teachers(name), instruments(name), locations(name))")
        .gte("scheduled_date", queryRange.start)
        .lte("scheduled_date", queryRange.end)
        .order("scheduled_date");
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
    enabled: role === "admin",
  });

  const [trialId, setTrialId] = useState<string | null>(location.state?.trial ?? null);
  const [sessionId, setSessionId] = useState<string | null>(location.state?.session ?? null);
  useEffect(() => {
    const session = sessions.find(s => s.id === sessionId);
    if (session) {
      openSession(session);
      setSessionId(null);
    }
  }, [sessions, sessionId]);
  const trials = useTrialClasses(false, view === "calendar", queryRange);
  const trial = trials.data?.find(t => t.id === trialId);
  const attendance = useQuery({
    queryKey: ["session-attendance", selectedSession?.id],
    enabled: !!selectedSession,
    queryFn: async () => {
      const { data, error } = await supabase.from("attendance")
        .select("status, students(name)").eq("session_id", selectedSession!.id);
      if (error) throw error;
      return data;
    },
  });

  const { data: classes = [] } = useBatchList();
  // How each running class is doing — the same five percentages its teacher sees.
  const activeIds = useMemo(() => classes.filter((b: any) => b.is_active).map((b: any) => b.id), [classes]);
  const { data: classStudents } = useBatchStudents(view === "classes" ? activeIds : []);
  const statBatches = useMemo(
    () => classes.filter((b: any) => b.is_active).map((b: any) => ({ ...b, students: classStudents?.get(b.id) ?? [] })),
    [classes, classStudents],
  );
  const { stats: classStats, loading: statsLoading } = useBatchStats(statBatches);
  // Who has left each class, for its attrition.
  const allIds = useMemo(() => classes.map((b: any) => b.id), [classes]);
  const { data: history } = useEnrolmentHistory(view === "classes" ? allIds : []);

  // Assign each distinct room a stable color (sorted by name for determinism).
  const roomColors = useMemo(() => {
    const names = Array.from(
      new Set(sessions.map((s) => s.batches?.locations?.name).filter(Boolean) as string[]),
    ).sort();
    const map = new Map<string, (typeof ROOM_COLORS)[number]>();
    names.forEach((name, i) => map.set(name, ROOM_COLORS[i % ROOM_COLORS.length]));
    return map;
  }, [sessions]);

  // Students in each class, from the class list this page already loads.
  const headcount = useMemo(
    () => new Map(classes.map((c: any) => [c.id, { enrolled: c.enrolled as number, cap: (c.max_students ?? 0) as number }])),
    [classes],
  );

  const events: Event[] = useMemo(() => sessions.filter((s) => s.batches && (s.batches.is_active || s.status === "completed")).map((s) => {
    const b = s.batches;
    if (!b) return {};
    // A session may override its class's usual time and length (from dragging).
    const { start, end } = sessionDateTimes(
      s.scheduled_date,
      s.start_time ?? b.start_time,
      s.duration_min ?? b.duration_min,
    );
    const room = b.locations?.name;
    const code = (b as any).code ? `${(b as any).code} · ` : "";
    // Straight after the code: a week-view block is narrow, and how many are
    // in the class is the first thing to read off it.
    const hc = headcount.get(s.batch_id);
    const students = hc
      ? `${hc.enrolled}${hc.cap > 0 ? `/${hc.cap}` : ""} ${hc.enrolled === 1 && !hc.cap ? "student" : "students"} · `
      : "";
    const details = classDetails(b.audience, ageLabel(b.min_age, b.max_age), b.level);
    const title = `${code}${students}${b.instruments?.name ?? "Class"}${details ? ` · ${details}` : ""} · ${b.teachers?.name ?? "TBA"}${room ? ` · ${room}` : ""}`;
    return { title, start, end, resource: s };
  }), [sessions, headcount]);

  // The same classes and trials, for the week by room.
  const roomEntries: RoomEntry[] = useMemo(() => [
    ...sessions.filter((s) => s.batches && (s.batches.is_active || s.status === "completed")).map((s): RoomEntry => {
      const b = s.batches!;
      const hc = headcount.get(s.batch_id);
      return {
        key: `s:${s.id}`,
        kind: "class",
        room: b.locations?.name ?? null,
        date: s.scheduled_date,
        start: s.start_time ?? b.start_time,
        durationMin: s.duration_min ?? b.duration_min,
        code: b.code,
        instrument: b.instruments?.name ?? "Class",
        details: classDetails(b.audience, ageLabel(b.min_age, b.max_age), b.level),
        teacher: b.teachers?.name ?? null,
        places: hc ? `${hc.enrolled}${hc.cap > 0 ? `/${hc.cap}` : ""} ${hc.enrolled === 1 && !hc.cap ? "student" : "students"}` : null,
        cancelled: s.status === "cancelled",
        completed: s.status === "completed",
      };
    }),
    ...(trials.data ?? []).map((t): RoomEntry => ({
      key: `t:${t.id}`,
      kind: "trial",
      room: t.locations?.name ?? null,
      date: t.on_date,
      start: t.start_time,
      durationMin: t.duration_min,
      code: null,
      instrument: t.instruments?.name ?? "Music",
      details: classDetails(t.audience, ageLabel(t.min_age, t.max_age)),
      teacher: t.teachers?.name ?? null,
      places: placesLine(placesTaken(t.trial_bookings), t.places),
      cancelled: false,
      completed: false,
    })),
  ], [sessions, headcount, trials.data]);

  /**
   * Dragging or resizing a session on the calendar. Writes the new date, and
   * a per-session time/length override — the class's usual slot is untouched,
   * so only this one lesson moves.
   */
  const moveSession = async ({ event, start, end }: any) => {
    if (event.resource?.trial) return;
    const s = event.resource as Row;
    if (!s?.id) return;
    if (s.status === "cancelled") return toast.error("This session is cancelled.");

    const d = new Date(start);
    const pad = (n: number) => String(n).padStart(2, "0");
    const scheduled_date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const start_time = `${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
    const duration_min = Math.max(15, Math.round((new Date(end).getTime() - d.getTime()) / 60000));

    const previous = {
      scheduled_date: s.scheduled_date,
      start_time: s.start_time,
      duration_min: s.duration_min,
    };
    const { error } = await supabase
      .from("sessions")
      .update({ scheduled_date, start_time, duration_min } as never)
      .eq("id", s.id);

    if (error) {
      toast.error(
        /column .* does not exist/i.test(error.message)
          ? "Moving sessions needs the latest migration applied."
          : error.message,
      );
      return;
    }
    toast.success(`Moved to ${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${start_time.slice(0, 5)}`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: undoError } = await supabase
            .from("sessions")
            .update(previous as never)
            .eq("id", s.id);
          if (undoError) toast.error(undoError.message);
          else {
            toast.success("Session restored");
            qc.invalidateQueries({ queryKey: ["admin-sessions"] });
          }
        },
      },
    });
    qc.invalidateQueries({ queryKey: ["admin-sessions"] });
  };

  if (role !== "admin") return <Navigate to="/" replace />;

  const cancelSession = async (id: string) => {
    const { error } = await supabase.from("sessions").update({ status: "cancelled" }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Session cancelled");
    qc.invalidateQueries({ queryKey: ["admin-sessions"] });
    setSelectedSession(null);
  };

  /** Keyboard-accessible alternative to calendar drag and resize. */
  const saveSessionTime = async () => {
    if (!selectedSession) return;
    const { error } = await supabase
      .from("sessions")
      .update({
        scheduled_date: sessionEdit.date,
        start_time: `${sessionEdit.time}:00`,
        duration_min: Math.max(15, sessionEdit.duration),
      } as never)
      .eq("id", selectedSession.id);
    if (error) return toast.error(error.message);
    toast.success("Session rescheduled");
    qc.invalidateQueries({ queryKey: ["admin-sessions"] });
    setSelectedSession(null);
  };

  const toggleArchive = (b: any) => {
    setActive.mutate(
      { id: b.id, is_active: !b.is_active },
      { onSuccess: () => toast.success(b.is_active ? "Class archived" : "Class restored") },
    );
  };

  return (
    <div className="max-w-7xl mx-auto p-3 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">{view === "calendar" ? "Calendar" : "Classes"}</h1>
        <div className="flex items-center gap-2">
          <Button asChild><Link to="/admin/schedule/classes">Manage batches</Link></Button>
        </div>
      </div>

      {view === "calendar" && (
        <div role="group" aria-label="Calendar layout" className="inline-flex overflow-hidden rounded-lg border">
          {([["rooms", "By room"], ["grid", "Time grid"]] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={layout === key}
              onClick={() => setLayout(key)}
              className={`px-3 py-1.5 text-sm font-medium ${layout === key ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {view === "calendar" && layout === "rooms" && (
        <>
          {trials.isError || trials.data === null ? <p role="alert">Trials unavailable.</p> : null}
          <RoomWeekView
            monday={monday}
            onWeek={setMonday}
            entries={roomEntries}
            colours={roomColors}
            onOpen={(e) => {
              if (e.kind === "trial") setTrialId(e.key.slice(2));
              else {
                const s = sessions.find((x) => `s:${x.id}` === e.key);
                if (s) openSession(s);
              }
            }}
          />
        </>
      )}

      {view === "calendar" && layout === "grid" && (
        <div className="space-y-3">
          {roomColors.size > 0 && (
            <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
              <span className="font-medium">Rooms:</span>
              {Array.from(roomColors.entries()).map(([name, c]) => (
                <span key={name} className="flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-sm" style={{ background: c.bg }} />
                  {name}
                </span>
              ))}
            </div>
          )}
          <div className="bg-card rounded-lg p-3 border" style={{ height: isPhone ? 560 : 720 }}>
          {trials.isError || trials.data === null ? <p role="alert">Trials unavailable.</p> : null}
          <DnDCalendar
            localizer={localizer}
            draggableAccessor={(ev: any) => !ev.resource?.trial && ev.resource?.status !== "cancelled"}
            resizable
            resizableAccessor={(ev: any) => !ev.resource?.trial}
            onEventDrop={moveSession}
            onEventResize={moveSession}
            events={[...events, ...(trials.data ?? []).map(t => ({
              title: "Trial · " + (t.instruments?.name ?? "Music") + " · " + (t.teachers?.name ?? "TBA"),
              ...sessionDateTimes(t.on_date, t.start_time, t.duration_min),
              resource: { trial: t.id },
            }))]}
            view={shownView}
            onView={(v: any) => setCalView(v)}
            onRangeChange={(range: any) => setQueryRange(calendarQueryRange(range))}
            views={calViews}
            length={30}
            formats={calendarFormats}
            min={new Date(0, 0, 0, 7, 0, 0)}
            max={new Date(0, 0, 0, 22, 0, 0)}
            scrollToTime={new Date(0, 0, 0, 10, 0, 0)}
            step={30}
            timeslots={2}
            dayLayoutAlgorithm="no-overlap"
            popup
            onSelectEvent={(ev: any) => ev.resource.trial ? setTrialId(ev.resource.trial) : openSession(ev.resource)}
            eventPropGetter={(ev) => {
              if ((ev as any).resource.trial) return { style: { background: "#fef3c7", color: "#78350f" } };
              const s = (ev as any).resource as Row;
              if (s.status === "cancelled") {
                return { style: { background: "hsl(var(--muted))", color: "hsl(var(--muted-foreground))", textDecoration: "line-through", border: "none" } };
              }
              const room = s.batches?.locations?.name;
              const c = (room && roomColors.get(room)) || { bg: "hsl(var(--primary))", fg: "hsl(var(--primary-foreground))" };
              // Agenda is a list: a full-bleed colour block per row is heavy and
              // hurts legibility, so the room shows as an edge instead.
              if (isAgenda) {
                return { style: { background: "transparent", color: "var(--ink)", borderLeft: `4px solid ${c.bg}` } };
              }
              return { style: { background: c.bg, color: c.fg, border: "none" } };
            }}
            style={{ height: "100%" }}
          />
          </div>
        </div>
      )}

      {view === "classes" && (
        <div className="border rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="text-left p-3 w-24">Class</th>
                <th className="text-left p-3">When</th>
                <th className="text-left p-3">Instrument</th>
                <th className="text-left p-3">Teacher</th>
                <th className="text-left p-3">Location</th>
                <th className="text-left p-3 w-44">Enrolled</th>
                <th className="text-right p-3 w-44">Actions</th>
              </tr>
            </thead>
            <tbody>
              {classes.map((b: any) => {
                const cap = b.max_students ?? 0;
                const full = cap > 0 && b.enrolled >= cap;
                const over = cap > 0 && b.enrolled > cap;
                const pct = cap > 0 ? Math.min(100, Math.round((b.enrolled / cap) * 100)) : 0;
                return (
                  <Fragment key={b.id}>
                  <tr className={`border-t ${!b.is_active ? "opacity-50" : ""}`}>
                    <td className="p-3">
                      <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded" style={{ background: "var(--paper-cool)", color: "var(--navy)" }}>
                        {b.code ?? "—"}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="font-medium">{DOW[b.day_of_week]} · {(b.start_time || "").slice(0, 5)}</div>
                      <div className="text-xs text-muted-foreground">{b.duration_min} min</div>
                    </td>
                    <td className="p-3">{b.instruments?.name ?? "—"}</td>
                    <td className="p-3">{b.teachers?.name ?? "TBA"}</td>
                    <td className="p-3 text-muted-foreground">{b.locations?.name ?? "—"}</td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium ${over ? "text-red-600" : full ? "text-amber-600" : ""}`}>
                          {b.enrolled}{cap > 0 ? ` / ${cap}` : ""}
                        </span>
                        {!b.is_active && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">archived</span>
                        )}
                      </div>
                      {cap > 0 && (
                        <div className="mt-1 h-1.5 w-28 rounded-full bg-muted overflow-hidden">
                          <div className={`h-full ${over ? "bg-red-500" : full ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" title="Manage students" aria-label={`Manage students in ${b.code ?? "class"}`} onClick={() => setOpenBatch(b.id)}>
                          <Users className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Edit class" aria-label={`Edit ${b.code ?? "class"}`} onClick={() => setFormBatch(b)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title={b.is_active ? "Archive class" : "Restore class"}
                          aria-label={`${b.is_active ? "Archive" : "Restore"} ${b.code ?? "class"}`}
                          onClick={() => toggleArchive(b)}
                        >
                          {b.is_active ? <Archive className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
                        </Button>
                        {b.is_active && b.enrolled === 0 && (
                          <Button variant="ghost" size="icon" title="Cancel batch" aria-label={`Cancel ${b.code ?? "batch"}`} onClick={() => setCancellingBatch(b)}>
                            <Ban className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {(() => {
                    const attrition = history ? attritionFor(history, b) : null;
                    const showStats = b.is_active && b.enrolled > 0;
                    if (!showStats && !attrition?.left) return null;
                    return (
                      <tr className={!b.is_active ? "opacity-50" : ""}>
                        <td></td>
                        <td colSpan={6} className="px-3 pb-3 pt-0">
                          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                            {showStats && <BatchStatsLine stats={classStats.get(b.id)} loading={statsLoading || !classStudents} />}
                            {attrition && (
                              <span className="text-xs whitespace-nowrap" title="Students de-registered, of everyone who has been in this class">
                                <span className="text-muted-foreground">Attrition</span>{" "}
                                <span className={`font-semibold ${attrition.left ? "text-red-600" : "text-emerald-600"}`}>
                                  {attritionLine(attrition)}
                                </span>
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })()}
                  </Fragment>
                );
              })}
              {classes.length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No classes yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!cancellingBatch} onOpenChange={(open) => { if (!open && !setActive.isPending) setCancellingBatch(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel {cancellingBatch?.code ?? "batch"}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Upcoming lessons will leave the calendar. Past lessons and student history are kept, and you can restore the batch later.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={setActive.isPending} onClick={() => setCancellingBatch(null)}>Keep batch</Button>
            <Button variant="destructive" disabled={setActive.isPending} onClick={() => {
              if (!cancellingBatch) return;
              setActive.mutate({ id: cancellingBatch.id, is_active: false, requireEmpty: true }, {
                onSuccess: () => { toast.success("Batch cancelled"); setCancellingBatch(null); },
                onError: (error) => toast.error(error.message),
              });
            }}>{setActive.isPending ? "Cancelling…" : "Cancel batch"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!trial} onOpenChange={open => !open && setTrialId(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{trial?.instruments?.name} trial attendance</DialogTitle>
          {trial && <p>{longDate(trial.on_date)} · {clock(trial.start_time)}</p>}
          {trial?.trial_bookings?.length ? <ul className="space-y-3">
            {trial.trial_bookings.map(b => <BookingRow key={b.id} b={b} />)}
          </ul> : <p>No bookings yet.</p>}
          <Link className="text-sky-800 underline" to="/admin/schedule/trials">Manage trial classes</Link>
        </DialogContent>
      </Dialog>
      <Dialog open={!!selectedSession} onOpenChange={(o) => !o && setSelectedSession(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Session</DialogTitle>
          </DialogHeader>
          {selectedSession && (
            <div className="space-y-3 text-sm">
              <div>{(selectedSession.batches as any)?.code ? `${(selectedSession.batches as any).code} · ` : ""}{selectedSession.batches?.instruments?.name} · {selectedSession.batches?.teachers?.name}</div>
              <div className="text-muted-foreground">
                {selectedSession.scheduled_date} · {(selectedSession.start_time ?? selectedSession.batches?.start_time)?.slice(0,5)} · {selectedSession.duration_min ?? selectedSession.batches?.duration_min}min
              </div>
              <div>Status: <span className="font-medium">{selectedSession.status}</span></div>
              <details>
                <summary className="cursor-pointer">Attendance</summary>
                {attendance.isError ? <p>Attendance unavailable.</p> : attendance.isLoading ? <p>Loading…</p>
                  : !attendance.data?.length ? <p>No attendance recorded.</p>
                  : attendance.data.map((row,i) => <div key={i}>{row.students?.name ?? "Student"} · {row.status}</div>)}
              </details>
              <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3 border rounded-md p-3">
                <legend className="px-1 text-xs font-semibold">Reschedule session</legend>
                <label className="text-xs font-medium">
                  Date
                  <input
                    className="mt-1 block w-full rounded-md border bg-background px-2 py-1.5"
                    type="date"
                    value={sessionEdit.date}
                    onChange={(event) => setSessionEdit((current) => ({ ...current, date: event.target.value }))}
                  />
                </label>
                <label className="text-xs font-medium">
                  Start time
                  <input
                    className="mt-1 block w-full rounded-md border bg-background px-2 py-1.5"
                    type="time"
                    value={sessionEdit.time}
                    onChange={(event) => setSessionEdit((current) => ({ ...current, time: event.target.value }))}
                  />
                </label>
                <label className="text-xs font-medium">
                  Duration (minutes)
                  <input
                    className="mt-1 block w-full rounded-md border bg-background px-2 py-1.5"
                    type="number"
                    min={15}
                    step={15}
                    value={sessionEdit.duration}
                    onChange={(event) => setSessionEdit((current) => ({ ...current, duration: Number(event.target.value) }))}
                  />
                </label>
                <Button className="sm:col-span-3" onClick={saveSessionTime} disabled={!sessionEdit.date || !sessionEdit.time}>
                  Save new time
                </Button>
              </fieldset>
              <div className="flex gap-2 pt-2">
                <Button variant="outline" onClick={() => { setOpenBatch(selectedSession.batch_id); setSelectedSession(null); }}>
                  Manage batch
                </Button>
                {selectedSession.status !== "cancelled" && (
                  <Button variant="destructive" onClick={() => cancelSession(selectedSession.id)}>
                    Cancel this session
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <BatchFormDialog
        open={formBatch !== undefined}
        batch={formBatch ?? null}
        onClose={() => setFormBatch(undefined)}
      />

      <BatchDetailDialog batchId={openBatch} onClose={() => setOpenBatch(null)} />
    </div>
  );
}
