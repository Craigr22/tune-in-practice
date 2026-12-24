import { useLocation } from "react-router-dom";
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useLocations } from "@/hooks/useLocations";
import { useInstruments, useTeachers } from "@/hooks/useTeachers";
import { useAddTrials, useBookTrial, useUpdateTrial } from "@/hooks/useTrials";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORIES } from "@/lib/people";
import {
  AUDIENCES, SOURCES, agesFor, indiaNow, instrumentKey, longDate, outsideHours, placesTaken, timeRange, weeklyDates, type TrialClass,
} from "@/lib/classes";
import { todayLocalIso } from "@/lib/date";
import { AgeRangeFields } from "@/components/admin/AgeRangeFields";

/** Radix Select can't hold an empty value, so "not chosen" has a name. */
const NONE = "none";

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

/**
 * Add trial classes (one, or the same time each week until a date), or
 * change one that exists.
 */
export function TrialFormDialog({
  open,
  onClose,
  trial,
  instrumentId,
  allInstruments = false,
}: {
  open: boolean;
  onClose: () => void;
  trial?: TrialClass | null;
  instrumentId?: string;
  allInstruments?: boolean;
}) {
  const editing = !!trial;
  const { data: instruments = [] } = useInstruments();
  const { data: teachers = [] } = useTeachers();
  const { data: locations = [] } = useLocations();
  const add = useAddTrials();
  const update = useUpdateTrial();
  const busy = add.isPending || update.isPending;

  const initial = () => ({
    instrument_id: trial?.instrument_id ?? instrumentId ?? "",
    location_id: trial?.location_id ?? NONE,
    teacher_id: trial?.teacher_id ?? NONE,
    on_date: trial?.on_date ?? "",
    until: "",
    start_time: (trial?.start_time ?? "10:00").slice(0, 5),
    duration_min: String(trial?.duration_min ?? 60),
    places: String(trial?.places ?? 4),
    is_open: trial?.is_open ?? true,
    notes: trial?.notes ?? "",
    audience: trial?.audience ?? NONE,
    min_age: trial?.min_age == null ? "" : String(trial.min_age),
    max_age: trial?.max_age == null ? "" : String(trial.max_age),
  });
  const [form, setForm] = useState(initial);
  const [syncedFor, setSyncedFor] = useState<string | null>(null);
  const key = open ? trial?.id ?? `new:${instrumentId ?? ""}` : null;
  if (key !== syncedFor) {
    setSyncedFor(key);
    if (open) setForm(initial());
  }
  const set = <K extends keyof ReturnType<typeof initial>>(k: K, v: ReturnType<typeof initial>[K]) => setForm((f) => ({ ...f, [k]: v }));

  const dates = editing ? [form.on_date] : weeklyDates(form.on_date, form.until || null);
  const tooFar = !editing && form.until && form.on_date && weeklyDates(form.on_date, form.until, 1000).length > 52;
  const duration = Number(form.duration_min || 0);
  const places = Number(form.places || 0);
  const taken = placesTaken(trial?.trial_bookings);
  const instrumentName = instruments.find((i: any) => i.id === form.instrument_id)?.name ?? "";

  const submit = async () => {
    if (!form.instrument_id) return toast.error("Pick the instrument");
    if (!form.on_date) return toast.error("Pick the date");
    if (!form.start_time) return toast.error("Pick the time");
    if (!editing && `${form.on_date}T${form.start_time}` <= indiaNow()) return toast.error("Pick a starting time in the future");
    if (!(duration >= 15 && duration <= 240)) return toast.error("Length must be 15 to 240 minutes");
    if (!(places >= 1 && places <= 50)) return toast.error("Places must be 1 to 50");
    if (!editing && form.until && form.until < form.on_date) return toast.error("Repeat-until is before the first date");
    if (tooFar) return toast.error("That's more than a year of weeks. Pick an earlier end date.");
    const ages = agesFor(form.audience, form.min_age, form.max_age);
    if ("error" in ages) return toast.error(ages.error);
    const hasAges = ages.min_age != null || ages.max_age != null;
    const values = {
      instrument_id: form.instrument_id,
      location_id: form.location_id === NONE ? null : form.location_id,
      teacher_id: form.teacher_id === NONE ? null : form.teacher_id,
      start_time: `${form.start_time}:00`,
      duration_min: duration,
      places,
      is_open: form.is_open,
      notes: form.notes.trim() || null,
      // A trial loaded before the database update has no audience to keep;
      // a new one only says it when a group is picked.
      ...(editing ? ("audience" in trial! ? { audience: form.audience === NONE ? null : form.audience } : {})
        : form.audience !== NONE ? { audience: form.audience } : {}),
      // Ages likewise: kept on a trial that has them, and only sent for a new
      // one when it's given some.
      ...(editing ? ("min_age" in trial! ? ages : {}) : hasAges ? ages : {}),
    };
    try {
      if (editing) {
        await update.mutateAsync({ id: trial!.id, on_date: form.on_date, ...values });
        toast.success("Trial class updated");
      } else {
        const r = await add.mutateAsync({ ...values, dates });
        toast.success(
          r.added === 1 ? "Trial class added" : `${r.added} trial classes added`,
          r.skipped ? { description: `${r.skipped} already existed at that time and were left as they were.` } : undefined,
        );
      }
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't save");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit trial class" : "Add trial classes"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Instrument</Label>
            <Select value={form.instrument_id} onValueChange={(v) => set("instrument_id", v)} disabled={editing}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {instruments.filter((i: any) => allInstruments || instrumentKey(i.name)).map((i: any) => (
                  <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Room</Label>
            <Select value={form.location_id} onValueChange={(v) => set("location_id", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not decided</SelectItem>
                {locations.filter((l: any) => l.is_active !== false || l.id === form.location_id).map((l: any) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label>Teacher</Label>
            <Select value={form.teacher_id} onValueChange={(v) => set("teacher_id", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No teacher yet</SelectItem>
                {teachers.map((t: any) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{editing ? "Date" : "First date"}</Label>
            <Input type="date" min={editing ? undefined : todayLocalIso()} value={form.on_date} onChange={(e) => set("on_date", e.target.value)} />
          </div>
          {!editing && (
            <div>
              <Label>Repeat weekly until</Label>
              <Input type="date" min={form.on_date || undefined} value={form.until} onChange={(e) => set("until", e.target.value)} />
            </div>
          )}
          <div>
            <Label>Start time</Label>
            <Input type="time" value={form.start_time} onChange={(e) => set("start_time", e.target.value)} />
          </div>
          <div>
            <Label>Length (min)</Label>
            <Input type="number" min={15} max={240} step={15} value={form.duration_min} onChange={(e) => set("duration_min", e.target.value)} />
          </div>
          <div>
            <Label>Places</Label>
            <Input type="number" min={1} max={50} value={form.places} onChange={(e) => set("places", e.target.value)} />
          </div>
          {(!editing || "audience" in trial!) && (
            <div className="col-span-2">
              <Label>Who it's for</Label>
              <Select value={form.audience} onValueChange={(v) => set("audience", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Anyone</SelectItem>
                  {AUDIENCES.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {form.audience === "Kids" && (!editing || "min_age" in trial!) && (
            <AgeRangeFields
              from={form.min_age}
              to={form.max_age}
              onChange={(min_age, max_age) => setForm((f) => ({ ...f, min_age, max_age }))}
            />
          )}
          <label className="col-span-2 flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>
              <span className="font-medium">Open for booking</span>
              <span className="block text-xs text-muted-foreground">Closing stops new bookings. People already booked keep their places.</span>
            </span>
            <Switch checked={form.is_open} onCheckedChange={(v) => set("is_open", v)} />
          </label>
          <div className="col-span-2">
            <Label>Notes (only staff see these)</Label>
            <Textarea rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </div>

        {!editing && form.on_date && form.start_time && (
          <p className="text-sm">
            {dates.length === 1
              ? <>Adds one {instrumentName.toLowerCase() || "trial"} trial on <span className="font-medium">{longDate(dates[0])}</span>, {timeRange(form.start_time, duration || 60)}.</>
              : <>Adds <span className="font-medium">{dates.length}</span> {instrumentName.toLowerCase() || "trial"} trials, every {longDate(dates[0]).slice(0, 3)} from <span className="font-medium">{longDate(dates[0])}</span> to <span className="font-medium">{longDate(dates[dates.length - 1])}</span>, {timeRange(form.start_time, duration || 60)}.</>}
          </p>
        )}
        {form.start_time && outsideHours(form.start_time, duration || 60) && (
          <Warning>This runs outside BAM's hours (7 am to 10 pm). Check the time is right, including am or pm.</Warning>
        )}
        {editing && places < taken && (
          <Warning>{taken} people are already booked. They keep their places, but no one else can book.</Warning>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? "Saving…" : editing ? "Save changes" : dates.length > 1 ? `Add ${dates.length} trials` : "Add trial"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Book someone who rang, messaged or walked in onto a trial. */
export function BookTrialDialog({ trial, onClose }: { trial: TrialClass | null; onClose: () => void }) {
  const book = useBookTrial();
  const phone = String(useLocation().state?.phone ?? "");
  const blank = { name: "", phone, category: NONE, kid_age: "", source: phone ? "whatsapp" : "phone", notes: "" };
  const [form, setForm] = useState(blank);
  const [syncedFor, setSyncedFor] = useState<string | null>(null);
  if ((trial?.id ?? null) !== syncedFor) {
    setSyncedFor(trial?.id ?? null);
    setForm(blank);
  }
  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setForm((f) => ({ ...f, [k]: v }));
  if (!trial) return null;

  const left = Math.max(0, trial.places - placesTaken(trial.trial_bookings));

  const submit = async () => {
    if (form.name.trim().length < 2) return toast.error("Give their name");
    if (form.phone.replace(/\D/g, "").length < 10) return toast.error("Give a phone number with at least 10 digits");
    const age = form.category === "Kid" && form.kid_age ? Number(form.kid_age) : null;
    if (age !== null && !(age > 0 && age < 19)) return toast.error("Check the child's age");
    try {
      await book.mutateAsync({
        trial_id: trial.id,
        name: form.name.trim(),
        phone: form.phone.trim(),
        source: form.source,
        category: form.category === NONE ? null : form.category,
        kid_age: age,
        notes: form.notes.trim() || null,
      });
      toast.success(`Booked ${form.name.trim()}`, { description: "They're marked Trial booked in People." });
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't book");
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !book.isPending && onClose()}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Book a trial</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {trial.instruments?.name} · {longDate(trial.on_date)} · {timeRange(trial.start_time, trial.duration_min)}
          {" · "}{left} {left === 1 ? "place" : "places"} left
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Label>Name of the person coming</Label>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="off" />
          </div>
          <div className="col-span-2">
            <Label>Phone</Label>
            <Input type="tel" inputMode="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="off" />
          </div>
          <div>
            <Label>Who</Label>
            <Select value={form.category} onValueChange={(v) => set("category", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not said</SelectItem>
                {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {form.category === "Kid" ? (
            <div>
              <Label>Age</Label>
              <Input type="number" min={1} max={18} value={form.kid_age} onChange={(e) => set("kid_age", e.target.value)} />
            </div>
          ) : <div />}
          <div className="col-span-2">
            <Label>How they booked</Label>
            <Select value={form.source} onValueChange={(v) => set("source", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SOURCES.filter((s) => s.key !== "website").map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label>Notes (optional)</Label>
            <Textarea rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={book.isPending}>Cancel</Button>
          <Button onClick={submit} disabled={book.isPending}>{book.isPending ? "Booking…" : "Book"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
