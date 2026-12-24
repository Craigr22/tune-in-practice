import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { useTeachers } from "@/hooks/useTeachers";
import { useSaveBatch, findTeacherClashes, type BatchInput } from "@/hooks/useBatches";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { onOrAfterDayOfWeek, todayLocalIso } from "@/lib/date";
import { AUDIENCES, EARLY_MUSIC_DEFAULTS, LEVELS, agesFor, instrumentKey, outsideHours } from "@/lib/classes";
import { AgeRangeFields } from "@/components/admin/AgeRangeFields";

/** Radix Select can't hold an empty value, so "not chosen" has a name. */
const NONE = "none";

const dayName = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? "class day" : d.toLocaleDateString(undefined, { weekday: "long" });
};

const fmtLong = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
};

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type BatchRow = {
  id: string;
  teacher_id: string | null;
  instrument_id: string;
  location_id: string;
  day_of_week: number;
  start_time: string;
  duration_min: number;
  max_students: number | null;
  semester_start: string | null;
  semester_end: string | null;
  level?: string | null;
  audience?: string | null;
  min_age?: number | null;
  max_age?: number | null;
  open_for_booking?: boolean;
  on_website?: boolean;
  release_in_halves?: boolean;
};

const blank = {
  teacher_id: "",
  instrument_id: "",
  location_id: "",
  day_of_week: "1",
  start_time: "17:00",
  duration_min: "60",
  max_students: "8",
  semester_start: todayLocalIso(),
  semester_end: "",
  level: NONE,
  audience: NONE,
  min_age: "",
  max_age: "",
  open_for_booking: true,
  on_website: false,
  release_in_halves: true,
};

/**
 * Picking Early Music for a class that doesn't yet say who it's for makes it
 * a kids' class for ages 3 to 6, which the admin can change.
 */
function withEarlyMusic<F extends typeof blank>(form: F, instruments: { id: string; name: string }[]): F {
  const name = instruments.find((i) => i.id === form.instrument_id)?.name;
  if (instrumentKey(name) !== "early" || form.audience !== NONE || form.min_age || form.max_age) return form;
  return { ...form, ...EARLY_MUSIC_DEFAULTS } as F;
}

export default function BatchFormDialog({
  open,
  onClose,
  batch,
  instrumentId,
}: {
  open: boolean;
  onClose: () => void;
  batch?: BatchRow | null;
  /** For a new class: the instrument to start with. */
  instrumentId?: string;
}) {
  const editing = !!batch;
  const save = useSaveBatch();
  const { data: teachers = [] } = useTeachers();
  const { data: instruments = [] } = useQuery({
    queryKey: ["instruments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("instruments").select("*").eq("is_active", true);
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase.from("locations").select("*").eq("is_active", true);
      if (error) throw error;
      return data ?? [];
    },
  });

  const [form, setForm] = useState(blank);
  const [clashes, setClashes] = useState<any[]>([]);
  const syncKey = useRef<string | null>(null);

  // Populate form when the dialog opens (or the target batch changes).
  if (open) {
    const key = batch?.id ?? "new";
    if (syncKey.current !== key) {
      syncKey.current = key;
      setClashes([]);
      setForm(
        batch
          ? {
              teacher_id: batch.teacher_id ?? "",
              instrument_id: batch.instrument_id,
              location_id: batch.location_id,
              day_of_week: String(batch.day_of_week),
              start_time: (batch.start_time || "17:00:00").slice(0, 5),
              duration_min: String(batch.duration_min ?? 60),
              max_students: String(batch.max_students ?? 8),
              semester_start: batch.semester_start ?? todayLocalIso(),
              semester_end: batch.semester_end ?? "",
              level: batch.level ?? NONE,
              audience: batch.audience ?? NONE,
              min_age: batch.min_age == null ? "" : String(batch.min_age),
              max_age: batch.max_age == null ? "" : String(batch.max_age),
              open_for_booking: batch.open_for_booking ?? true,
              on_website: batch.on_website ?? false,
              release_in_halves: batch.release_in_halves ?? true,
            }
          : withEarlyMusic({ ...blank, semester_start: todayLocalIso(), instrument_id: instrumentId ?? "" }, instruments),
      );
    }
  } else if (syncKey.current !== null) {
    syncKey.current = null;
  }

  // A new class opened from Early Music before the instruments had loaded
  // gets Early Music's starting point once they have.
  useEffect(() => {
    if (open && !batch && instruments.length) setForm((f) => withEarlyMusic(f, instruments));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, batch, instruments.length]);

  // Re-check teacher double-booking whenever the relevant fields change.
  useEffect(() => {
    if (!open || !form.teacher_id) {
      setClashes([]);
      return;
    }
    let cancelled = false;
    findTeacherClashes(
      form.teacher_id,
      Number(form.day_of_week),
      form.start_time + ":00",
      Number(form.duration_min || 60),
      batch?.id,
    )
      .then((c) => !cancelled && setClashes(c))
      .catch(() => !cancelled && setClashes([]));
    return () => {
      cancelled = true;
    };
  }, [open, form.teacher_id, form.day_of_week, form.start_time, form.duration_min, batch?.id]);

  /** The class begins when it first meets, so the picked date snaps forward. */
  const firstClass = onOrAfterDayOfWeek(form.semester_start, Number(form.day_of_week));
  const snapped = firstClass !== form.semester_start;

  const submit = async () => {
    if (!form.instrument_id || !form.location_id) {
      return toast.error("Instrument and room are required");
    }
    const ages = agesFor(form.audience, form.min_age, form.max_age);
    if ("error" in ages) return toast.error(ages.error);
    const payload: BatchInput & { id?: string } = {
      id: batch?.id,
      teacher_id: form.teacher_id || null,
      instrument_id: form.instrument_id,
      location_id: form.location_id,
      day_of_week: Number(form.day_of_week),
      start_time: form.start_time + ":00",
      duration_min: Number(form.duration_min),
      max_students: Number(form.max_students || 0),
      semester_start: firstClass,
      semester_end: form.semester_end || null,
      ...(!batch || ("on_website" in batch && form.on_website !== batch.on_website) ? { on_website: form.on_website } : {}),
      ...(batch && "audience" in batch ? { audience: form.audience === NONE ? null : form.audience } : {}),
      // Before the database update a class loads without ages; it keeps
      // none rather than failing the save.
      ...(!batch || "min_age" in batch ? ages : {}),
      ...(!batch || "release_in_halves" in batch ? { release_in_halves: form.release_in_halves } : {}),
      // A class loaded without these (before the database update) keeps
      // whatever it has, rather than being reset.
      ...(!batch || "open_for_booking" in batch
        ? {
            level: form.level === NONE ? null : form.level,
            audience: form.audience === NONE ? null : form.audience,
            open_for_booking: form.open_for_booking,
          }
        : {}),
    };
    try {
      await save.mutateAsync(payload);
      toast.success(editing ? "Class updated" : "Class created and sessions generated");
      onClose();
    } catch (e: any) {
      toast.error(e.message ?? "Failed to save class");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit class" : "New class"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Label>Teacher</Label>
            <Select value={form.teacher_id || NONE} onValueChange={(v) => setForm({ ...form, teacher_id: v === NONE ? "" : v })}>
              <SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No teacher yet</SelectItem>
                {teachers.map((t: any) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Instrument</Label>
            <Select value={form.instrument_id} onValueChange={(v) => setForm(withEarlyMusic({ ...form, instrument_id: v }, instruments))}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {instruments.map((i: any) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Room</Label>
            <Select value={form.location_id} onValueChange={(v) => setForm({ ...form, location_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {locations.map((l: any) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Day of week</Label>
            <Select value={form.day_of_week} onValueChange={(v) => setForm({ ...form, day_of_week: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {DOW.map((d, i) => <SelectItem key={i} value={String(i)}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Start time</Label>
            <Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </div>
          <div>
            <Label>Duration (min)</Label>
            <Input type="number" value={form.duration_min} onChange={(e) => setForm({ ...form, duration_min: e.target.value })} />
          </div>
          <div>
            <Label>Capacity (max students)</Label>
            <Input type="number" min="1" value={form.max_students} onChange={(e) => setForm({ ...form, max_students: e.target.value })} />
          </div>
          <div>
            <Label>Start date</Label>
            <Input type="date" value={form.semester_start} onChange={(e) => setForm({ ...form, semester_start: e.target.value })} />
            <p className="text-xs text-muted-foreground mt-1">
              {snapped ? (
                <>
                  Starts <span className="font-medium text-foreground">{fmtLong(firstClass)}</span> — the
                  first {dayName(firstClass)} on or after your date.
                </>
              ) : (
                <>First class {fmtLong(firstClass)}. Week 1 of the course, and the first practice day.</>
              )}
            </p>
          </div>
          <div>
            <Label>End date (optional)</Label>
            <Input type="date" value={form.semester_end} onChange={(e) => setForm({ ...form, semester_end: e.target.value })} />
          </div>
          <div>
            <Label>Level</Label>
            <Select value={form.level} onValueChange={(v) => setForm({ ...form, level: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not set</SelectItem>
                {LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Who it's for</Label>
            <Select value={form.audience} onValueChange={(v) => setForm({ ...form, audience: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Anyone</SelectItem>
                {AUDIENCES.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {form.audience === "Kids" && (!batch || "min_age" in batch) && (
            <AgeRangeFields
              from={form.min_age}
              to={form.max_age}
              onChange={(min_age, max_age) => setForm({ ...form, min_age, max_age })}
            />
          )}
          {(!batch || "on_website" in batch) && <label className="col-span-2 flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>Show on website<span className="block text-xs text-muted-foreground">Publish in the public weekly timetable for violin, guitar or ukulele.</span></span>
            <Switch checked={form.on_website} onCheckedChange={v=>setForm({...form,on_website:v})} />
          </label>}
          {(!batch || "release_in_halves" in batch) && (
            <label className="col-span-2 flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
              <span>
                <span className="font-medium">Release places in two halves</span>
                <span className="block text-xs text-muted-foreground">
                  The website offers half the places first ({Math.ceil(Number(form.max_students || 0) / 2)} of {Number(form.max_students || 0)}), and the rest once that half is down to its last place.
                </span>
              </span>
              <Switch checked={form.release_in_halves} onCheckedChange={(v) => setForm({ ...form, release_in_halves: v })} />
            </label>
          )}
          <label className="col-span-2 flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>
              <span className="font-medium">Taking new students</span>
              <span className="block text-xs text-muted-foreground">Turn off to stop new online joiners. Students already in it stay.</span>
            </span>
            <Switch checked={form.open_for_booking} onCheckedChange={(v) => setForm({ ...form, open_for_booking: v })} />
          </label>
        </div>

        {outsideHours(form.start_time, Number(form.duration_min || 60)) && (
          <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <div>This runs outside BAM's hours (7 am to 10 pm). Check the time is right, including am or pm.</div>
          </div>
        )}

        {clashes.length > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              This teacher already has {clashes.length === 1 ? "a class" : `${clashes.length} classes`} that overlap
              {" "}{DOW[Number(form.day_of_week)]} at this time
              {clashes.map((c) => ` · ${c.instruments?.name ?? "Class"}${c.locations?.name ? ` (${c.locations.name})` : ""}`).join("")}.
              You can still save if this is intentional.
            </div>
          </div>
        )}

        {editing && (
          <p className="text-xs text-muted-foreground">
            Changing the day or time updates the class details and the calendar, but won’t move sessions that were
            already generated.
          </p>
        )}

        <DialogFooter>
          <button className="px-3 py-2 text-sm rounded-md border hover:bg-muted" onClick={onClose} disabled={save.isPending}>
            Cancel
          </button>
          <button
            className="px-3 py-2 text-sm rounded-md bg-primary text-primary-foreground disabled:opacity-50"
            onClick={submit}
            disabled={save.isPending}
          >
            {save.isPending ? "Saving…" : editing ? "Save changes" : "Create class"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
