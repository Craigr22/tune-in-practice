import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, format, parse } from "date-fns";
import { Button } from "@/components/ui/button";
import { timeRange } from "@/lib/classes";
import { roomWeeks, weekDates, weekOf, type RoomEntry } from "@/lib/roomWeek";

const day = (iso: string) => parse(iso, "yyyy-MM-dd", new Date());

/**
 * The week by room: each room's classes and trials one room above the other,
 * a column per day, every class saying what it is, who it's for, who teaches
 * it and how full it is. Picking one opens it, as on the calendar.
 */
export function RoomWeekView({
  monday,
  onWeek,
  entries,
  colours,
  onOpen,
  loading = false,
}: {
  monday: string;
  onWeek: (monday: string) => void;
  entries: RoomEntry[];
  colours: Map<string, { bg: string; fg: string }>;
  onOpen: (entry: RoomEntry) => void;
  loading?: boolean;
}) {
  const dates = weekDates(monday);
  const weeks = roomWeeks(entries, dates);
  const today = format(new Date(), "yyyy-MM-dd");
  const move = (days: number) => onWeek(format(addDays(day(monday), days), "yyyy-MM-dd"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => move(-7)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => onWeek(weekOf(new Date()))}>This week</Button>
        <Button variant="outline" size="icon" aria-label="Next week" onClick={() => move(7)}><ChevronRight className="h-4 w-4" /></Button>
        <h2 className="ml-1 text-base font-semibold">
          {format(day(dates[0]), "d MMM")} – {format(day(dates[6]), "d MMM yyyy")}
        </h2>
      </div>

      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : !weeks.length ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No classes or trials this week.</p>
      ) : weeks.map((w) => {
        const c = colours.get(w.room);
        return (
          <section key={w.room} aria-label={w.room} className="rounded-lg border bg-card">
            <h3 className="flex items-center gap-2 border-b px-3 py-2 font-semibold">
              <span className="inline-block h-3 w-3 rounded-sm" style={{ background: c?.bg ?? "hsl(var(--muted-foreground))" }} />
              {w.room}
              <span className="text-xs font-normal text-muted-foreground">
                {w.days.reduce((n, d) => n + d.entries.filter((e) => !e.cancelled).length, 0)} this week
              </span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-7 md:divide-x">
              {w.days.map((d) => (
                <div key={d.date} className={`min-w-0 p-2 ${d.entries.length ? "" : "max-md:hidden"} ${d.date === today ? "bg-primary/5" : ""}`}>
                  <div className={`mb-2 text-xs font-medium ${d.date === today ? "text-primary" : "text-muted-foreground"}`}>
                    {format(day(d.date), "EEE d")}
                  </div>
                  <div className="space-y-2">
                    {d.entries.map((e) => <EntryCard key={e.key} e={e} edge={c?.bg} onOpen={() => onOpen(e)} />)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function EntryCard({ e, edge, onOpen }: { e: RoomEntry; edge?: string; onOpen: () => void }) {
  const trial = e.kind === "trial";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`block w-full rounded-md border p-2 text-left text-xs leading-snug transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary ${
        trial ? "bg-amber-50 text-amber-950 border-amber-200" : "bg-background"
      } ${e.cancelled ? "opacity-60" : ""}`}
      style={!trial && edge ? { borderLeft: `4px solid ${edge}` } : undefined}
    >
      <div className={`font-semibold ${e.cancelled ? "line-through" : ""}`}>{timeRange(e.start, e.durationMin)}</div>
      <div className="font-medium">
        {trial ? "Trial · " : e.code ? `${e.code} · ` : ""}{e.instrument}
      </div>
      {e.details && <div>{e.details}</div>}
      <div className="text-muted-foreground">{e.teacher ?? "No teacher yet"}</div>
      {e.places && <div className="text-muted-foreground">{e.places}</div>}
      {e.cancelled && <div className="font-medium">Cancelled</div>}
      {e.completed && <div className="text-muted-foreground">Done</div>}
    </button>
  );
}
