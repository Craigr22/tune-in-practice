import { useEffect, useMemo, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { COURSES, ENQUIRY_STATUSES, KIND_LABEL, statusLabel, type Person } from "@/lib/people";
import { usePeopleDatabase } from "@/hooks/usePeopleDatabase";
import { useBroadcastFailures, useBroadcasts, useSendTemplate, useWhatsAppTemplates, type SendResult } from "@/hooks/useWhatsAppSender";
import { fill, templateShape, type Template } from "../../../supabase/functions/_shared/whatsappTemplates";
import { recipientsFor, toWhatsAppNumber, VALUE_SOURCES, type BlankRule, type ValueSource } from "@/lib/broadcast";

type View = "all" | "students" | "enquiries" | "former";
const SHOW = 200;
const MAX = 1000;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const templateKey = (t: Template) => `${t.name}|${t.language}`;

/** A sensible first guess for a blank: the first one is usually a name. */
const defaultRule = (i: number): BlankRule => ({ source: i === 0 ? "first" : "fixed", text: "" });

/**
 * Send an approved WhatsApp template to a group of people picked from the
 * Database: choose the template, say what fills each of its blanks, tick the
 * people, check the preview, send. Admins only.
 */
export default function WhatsApp() {
  const { people, loading } = usePeopleDatabase();
  const templatesQ = useWhatsAppTemplates();
  const send = useSendTemplate();

  /* ---------- the template and its blanks ---------- */
  const templates = templatesQ.data?.templates ?? [];
  const usable = templates.filter((t) => t.status === "APPROVED" && !templateShape(t).unsupported);
  const [chosenKey, setChosenKey] = useState("");
  const template = templates.find((t) => templateKey(t) === chosenKey) ?? null;
  const shape = template ? templateShape(template) : null;
  const vars = shape ? [...new Set([...shape.headerVars, ...shape.bodyVars])] : [];
  const [rules, setRules] = useState<Record<string, BlankRule>>({});
  useEffect(() => {
    setRules(Object.fromEntries(vars.map((v, i) => [v, defaultRule(i)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenKey]);
  const setRule = (v: string, patch: Partial<BlankRule>) => setRules((r) => ({ ...r, [v]: { ...r[v], ...patch } }));

  /* ---------- who it goes to ---------- */
  const [view, setView] = useState<View>("all");
  const [status, setStatus] = useState("");
  const [course, setCourse] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(SHOW);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return people.filter((p) => {
      if (view === "students" && p.kind !== "student" && p.kind !== "unplaced") return false;
      if (view === "enquiries" && p.kind !== "enquiry") return false;
      if (view === "former" && p.kind !== "former") return false;
      if (status && p.status !== status) return false;
      if (course && !(p.what + " " + (p.enquiry?.course ?? "")).toLowerCase().includes(course.toLowerCase())) return false;
      if (term && !p.name.toLowerCase().includes(term) && !(digits.length >= 3 && (p.phone ?? "").replace(/\D/g, "").includes(digits))) return false;
      return true;
    });
  }, [people, view, status, course, q]);

  const toggle = (p: Person) => setPicked((s) => {
    const next = new Set(s);
    next.has(p.key) ? next.delete(p.key) : next.add(p.key);
    return next;
  });
  // "Select all" leaves out people who said they're not interested, unless
  // that's exactly who is being shown.
  const selectAll = () => setPicked((s) => {
    const next = new Set(s);
    for (const p of shown) {
      if (!toWhatsAppNumber(p.phone)) continue;
      if (p.status === "not_interested" && status !== "not_interested") continue;
      next.add(p.key);
    }
    return next;
  });
  const clearShown = () => setPicked((s) => {
    const next = new Set(s);
    for (const p of shown) next.delete(p.key);
    return next;
  });

  const chosen = useMemo(() => people.filter((p) => picked.has(p.key)), [people, picked]);
  const plan = useMemo(() => recipientsFor(chosen, rules), [chosen, rules]);
  const sample = plan.recipients[0];
  const header = template?.components.find((c) => c.type === "HEADER")?.text;
  const body = template?.components.find((c) => c.type === "BODY")?.text;
  const footer = template?.components.find((c) => c.type === "FOOTER")?.text;
  const buttons = template?.components.find((c) => c.type === "BUTTONS")?.buttons ?? [];

  const blockers = [
    !template && "Choose a template",
    template && vars.some((v) => rules[v]?.source === "fixed" && !rules[v]?.text.trim()) && "Fill in the text for every blank",
    template && plan.missing.size > 0 && `Some people have nothing for ${[...plan.missing.keys()].map((k) => `{{${k}}}`).join(", ")} — add what to use instead`,
    !plan.recipients.length && "Tick the people to send to",
    plan.recipients.length > MAX && `Send to at most ${MAX} people at a time`,
  ].filter(Boolean) as string[];

  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const doSend = async () => {
    setConfirm(false);
    if (!template) return;
    try {
      const r = await send.mutateAsync({ template, recipients: plan.recipients });
      setResult(r);
      if (r.failed.length) toast.error(`Sent to ${r.sent}; ${r.failed.length} didn't go`);
      else toast.success(`Sent to ${r.sent} ${r.sent === 1 ? "person" : "people"}`);
      setPicked(new Set());
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't send");
    }
  };

  const tab = (v: View, label: string) => (
    <button
      key={v}
      onClick={() => { setView(v); setLimit(SHOW); }}
      className={`px-3 py-1.5 text-sm rounded-md ${view === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
    >
      {label}
    </button>
  );
  const select = "border rounded-md h-10 px-2 bg-background text-sm";
  const missingSettings = templatesQ.data?.missing ?? [];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">WhatsApp</h1>
        <p className="text-sm text-muted-foreground">Send an approved template to a group of people from the Database.</p>
      </div>

      {missingSettings.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm">
          Sending isn't set up yet: {missingSettings.join(", ")} still need adding as secrets in Lovable Cloud.
        </div>
      )}
      {templatesQ.isError && (
        <div className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
          Couldn't load the templates: {(templatesQ.error as Error).message}
        </div>
      )}

      {/* 1 · the template */}
      <section className="rounded-lg border p-4 space-y-4">
        <div className="font-medium">1 · Template</div>
        <select value={chosenKey} onChange={(e) => setChosenKey(e.target.value)} className={`${select} w-full max-w-md`} disabled={templatesQ.isLoading}>
          <option value="">{templatesQ.isLoading ? "Loading templates…" : usable.length ? "Choose a template" : "No approved templates yet"}</option>
          {usable.map((t) => <option key={templateKey(t)} value={templateKey(t)}>{t.name} · {t.language}{t.category ? ` · ${t.category.toLowerCase()}` : ""}</option>)}
        </select>
        {templates.length > usable.length && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">{templates.length - usable.length} template{templates.length - usable.length === 1 ? "" : "s"} can't be sent from here</summary>
            <ul className="mt-2 space-y-1">
              {templates.filter((t) => !usable.includes(t)).map((t) => (
                <li key={templateKey(t)}>
                  {t.name} · {t.language}: {t.status !== "APPROVED" ? `${t.status.toLowerCase()} by Meta` : templateShape(t).unsupported?.toLowerCase()}
                </li>
              ))}
            </ul>
          </details>
        )}

        {template && vars.length > 0 && (
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">What goes in each blank</div>
            {vars.map((v) => {
              const rule = rules[v] ?? defaultRule(0);
              return (
                <div key={v} className="flex flex-wrap items-center gap-2">
                  <code className="w-20 text-sm">{`{{${v}}}`}</code>
                  <select value={rule.source} onChange={(e) => setRule(v, { source: e.target.value as ValueSource })} className={select}>
                    {VALUE_SOURCES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                  <Input
                    value={rule.text}
                    onChange={(e) => setRule(v, { text: e.target.value })}
                    placeholder={rule.source === "fixed" ? "Text" : "If someone has none, use… (optional)"}
                    className="max-w-xs"
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2 · the people */}
      <section className="rounded-lg border p-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="font-medium">2 · People</div>
          <div className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{plan.recipients.length.toLocaleString()}</span> will get it
            {plan.shared > 0 && ` · ${plan.shared} share a number with someone ticked`}
            {picked.size > 0 && <> · <button className="underline" onClick={() => setPicked(new Set())}>untick everyone</button></>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {tab("all", "Everyone")}
          {tab("students", "Students")}
          {tab("enquiries", "Enquiries")}
          {tab("former", "Former students")}
        </div>
        <div className="flex flex-wrap gap-2">
          <Input placeholder="Search name or phone" value={q} onChange={(e) => { setQ(e.target.value); setLimit(SHOW); }} className="max-w-xs" />
          <select value={course} onChange={(e) => setCourse(e.target.value)} className={select}>
            <option value="">All courses</option>
            {COURSES.map((c) => <option key={c}>{c}</option>)}
          </select>
          {view !== "students" && view !== "former" && (
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={select}>
              <option value="">Any status</option>
              {ENQUIRY_STATUSES.filter((s) => s.key !== "joined").map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          )}
          <Button variant="outline" onClick={selectAll}>Tick all {shown.length.toLocaleString()} shown</Button>
          <Button variant="ghost" onClick={clearShown}>Untick shown</Button>
        </div>

        <div className="border rounded-lg overflow-x-auto max-h-[28rem] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted sticky top-0">
              <tr>
                <th className="p-3 w-10"></th>
                <th className="text-left p-3">Name</th>
                <th className="text-left p-3">Phone</th>
                <th className="text-left p-3">Who</th>
                <th className="text-left p-3">Class / interest</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Loading…</td></tr>}
              {shown.slice(0, limit).map((p) => {
                const ok = !!toWhatsAppNumber(p.phone);
                return (
                  <tr key={p.key} className={`border-t ${ok ? "hover:bg-muted/40 cursor-pointer" : "opacity-50"}`} onClick={() => ok && toggle(p)}>
                    <td className="p-3">
                      <input type="checkbox" checked={picked.has(p.key)} disabled={!ok} readOnly className="h-4 w-4" aria-label={`Send to ${p.name}`} />
                    </td>
                    <td className="p-3 font-medium">{p.name}</td>
                    <td className="p-3 text-muted-foreground tabular-nums whitespace-nowrap">{p.phone ?? "—"}{p.phone && !ok ? " (not WhatsApp)" : ""}</td>
                    <td className="p-3 text-muted-foreground whitespace-nowrap">{p.kind === "enquiry" ? statusLabel(p.status) : KIND_LABEL[p.kind]}</td>
                    <td className="p-3 text-muted-foreground">{p.what || "—"}</td>
                  </tr>
                );
              })}
              {!loading && shown.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Nobody matches.</td></tr>}
            </tbody>
          </table>
        </div>
        {shown.length > limit && (
          <div className="text-center">
            <Button variant="outline" onClick={() => setLimit((l) => l + 500)}>Show more ({(shown.length - limit).toLocaleString()} left)</Button>
          </div>
        )}
      </section>

      {/* 3 · check and send */}
      <section className="rounded-lg border p-4 space-y-3">
        <div className="font-medium">3 · Check and send</div>
        {template && sample ? (
          <div className="max-w-md rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border p-3 text-sm space-y-1">
            <div className="text-xs text-muted-foreground">What {sample.name} will get</div>
            {header && <div className="font-semibold">{fill(header, sample.values)}</div>}
            <div className="whitespace-pre-line">{fill(body, sample.values)}</div>
            {footer && <div className="text-xs text-muted-foreground">{footer}</div>}
            {buttons.length > 0 && <div className="pt-1 flex flex-wrap gap-1">{buttons.map((b, i) => <span key={i} className="text-xs border rounded px-2 py-0.5 bg-background">{b.text}</span>)}</div>}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Choose a template and tick some people to see a preview.</p>
        )}
        {blockers.length > 0 && <p className="text-sm text-muted-foreground">{blockers[0]}.</p>}
        <Button onClick={() => setConfirm(true)} disabled={blockers.length > 0 || send.isPending || missingSettings.length > 0}>
          <Send className="w-4 h-4 mr-1.5" />
          {send.isPending ? `Sending to ${plan.recipients.length}…` : `Send to ${plan.recipients.length.toLocaleString()} ${plan.recipients.length === 1 ? "person" : "people"}`}
        </Button>

        {result && (
          <div className="text-sm space-y-1">
            <div>Sent to {result.sent}. {result.failed.length ? `${result.failed.length} didn't go:` : "Everyone got it."}</div>
            {result.failed.length > 0 && (
              <ul className="text-muted-foreground max-h-40 overflow-y-auto">
                {result.failed.map((f, i) => <li key={i}>{f.name ?? f.phone}: {f.error}</li>)}
              </ul>
            )}
          </div>
        )}
      </section>

      <History />

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send “{template?.name}” to {plan.recipients.length.toLocaleString()} {plan.recipients.length === 1 ? "person" : "people"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Messages go straight out from BAM's WhatsApp number and can't be taken back. Meta charges per message.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doSend}>Send</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** What was sent before, and who it didn't reach. */
function History() {
  const { data: broadcasts } = useBroadcasts();
  const [open, setOpen] = useState<string | null>(null);
  const { data: failures = [] } = useBroadcastFailures(open);
  if (!broadcasts?.length) return null;
  return (
    <section className="rounded-lg border p-4 space-y-2">
      <div className="font-medium">Sent before</div>
      <ul className="divide-y text-sm">
        {broadcasts.map((b) => (
          <li key={b.id} className="py-2">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-muted-foreground w-32">{when(b.created_at)}</span>
              <span className="font-medium">{b.template_name}</span>
              <span className="text-muted-foreground">
                {b.sent} of {b.total} sent
                {b.failed > 0 && <> · <button className="underline" onClick={() => setOpen(open === b.id ? null : b.id)}>{b.failed} didn't go</button></>}
              </span>
            </div>
            {open === b.id && (
              <ul className="mt-1 pl-32 text-xs text-muted-foreground space-y-0.5">
                {failures.map((f) => <li key={f.id}>{f.name ?? f.phone}: {f.error}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
