import { type ChangeEvent, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ImagePlus, Send } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { COURSES, ENQUIRY_STATUSES, KIND_LABEL, statusLabel, type Person } from "@/lib/people";
import { usePeopleDatabase } from "@/hooks/usePeopleDatabase";
import { WhatsAppInbox } from "@/components/admin/WhatsAppInbox";
import { WhatsAppHealth } from "@/components/admin/WhatsAppHealth";
import { useBroadcastOutcomes, useDeliveryCounts } from "@/hooks/useWhatsAppDelivery";
import { failureReason, OUTCOME_LABEL } from "@/lib/whatsappDelivery";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAddWhatsAppMedia, useWhatsAppStatus, useBroadcasts, useSendTemplate, useWhatsAppTemplates, type AddedMedia, type SendResult } from "@/hooks/useWhatsAppSender";
import { fill, templateShape, type Template } from "../../../supabase/functions/_shared/whatsappTemplates";
import { MEDIA } from "../../../supabase/functions/_shared/whatsappMedia";
import { limitRecipients, matchesAudience, nextStage, recipientsFor, toWhatsAppNumber, VALUE_SOURCES, type BlankRule, type ValueSource } from "@/lib/broadcast";
import { useCreateCampaign, useSendStage } from "@/hooks/useCampaigns";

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
/** Messages is the inbox (replies within 24 hours); Broadcasts sends a template to many people. */
/** The picture, video or document added for a template's header, as the recipient will get it. */
function HeaderFile({ file, wide = false }: { file: AddedMedia; wide?: boolean }) {
  if (file.kind === "image") return <img src={file.preview} alt={wide ? "" : "The picture that will be sent"} className={wide ? "w-full rounded" : "h-32 max-w-full w-auto rounded border bg-muted object-contain"} />;
  if (file.kind === "video") return <video src={file.preview} controls className={wide ? "w-full rounded" : "h-32 max-w-full rounded border bg-muted"} aria-label="The video that will be sent" />;
  return <div className="rounded border bg-background px-3 py-2 text-sm">📄 {file.name}</div>;
}

export default function WhatsApp({ part = "messages" }: { part?: "messages" | "broadcasts" }) {
  const { people, loading } = usePeopleDatabase();
  const templatesQ = useWhatsAppTemplates();
  const send = useSendTemplate();
  const connection = useWhatsAppStatus();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  // Selected people, a trial number, or a campaign sent in stages.
  const [mode, setMode] = useState(searchParams.has("campaign") ? "campaign" : "selection");
  const [campaignName, setCampaignName] = useState("");
  const [stageSize, setStageSize] = useState("500");
  const createCampaign = useCreateCampaign();
  const sendStage = useSendStage();
  const [sendCount, setSendCount] = useState("");
  const [trialPhone, setTrialPhone] = useState("");
  const [trialName, setTrialName] = useState("");

  /* ---------- the template and its blanks ---------- */
  const templates = templatesQ.data?.templates ?? [];
  const usable = templates.filter((t) => t.status === "APPROVED" && !templateShape(t).unsupported);
  const [chosenKey, setChosenKey] = useState("");
  const template = templates.find((t) => templateKey(t) === chosenKey) ?? null;
  const shape = template ? templateShape(template) : null;
  const vars = shape ? [...new Set([...shape.headerVars, ...shape.bodyVars])] : [];
  const [rules, setRules] = useState<Record<string, BlankRule>>({});
  // A template with a picture, video or document header needs that file with every send.
  const headerKind = shape?.headerMedia ?? null;
  const headerWhat = headerKind ? MEDIA[headerKind].label : "";
  const [picture, setPicture] = useState<AddedMedia | null>(null);
  const [referenceBroken, setReferenceBroken] = useState(false);
  const addPicture = useAddWhatsAppMedia("broadcasts");
  useEffect(() => {
    setRules(Object.fromEntries(vars.map((v, i) => [v, defaultRule(i)])));
    setPicture(null);
    setReferenceBroken(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenKey]);
  /** The picture Meta approved the template with: shown to match, never sent. */
  const approvedPicture = template?.components.find((c) => c.type === "HEADER")?.example?.header_handle?.[0];
  const onPicture = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setPicture(await addPicture.mutateAsync({ file, only: headerKind }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Couldn't add the ${headerWhat}`);
    }
  };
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
      if (!matchesAudience(p, { view, status, course })) return false;
      if (term && !p.name.toLowerCase().includes(term) && !(digits.length >= 3 && (p.phone ?? "").replace(/\D/g, "").includes(digits))) return false;
      return true;
    });
  }, [people, view, status, course, q]);

  const toggle = (p: Person) => setPicked((s) => {
    const next = new Set(s);
    if (next.has(p.key)) next.delete(p.key);
    else next.add(p.key);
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
  const trialValues = Object.fromEntries(Object.entries(rules).map(([k, rule]) => [k,
    rule.source === "first" ? trialName.trim().split(/\s+/)[0] || rule.text.trim()
    : rule.source === "name" || rule.source === "parent" ? trialName.trim() || rule.text.trim()
    : rule.text.trim()]));
  // A campaign goes to everyone matching the filters, a stage at a time.
  const stageNumber = Number(stageSize);
  const stageOk = Number.isInteger(stageNumber) && stageNumber >= 1 && stageNumber <= MAX;
  const firstStage = useMemo(
    () => (mode === "campaign" ? nextStage(people, { view, status, course }, rules, new Set(), stageOk ? stageNumber : 0) : null),
    [mode, people, view, status, course, rules, stageOk, stageNumber],
  );
  const recipients = mode === "trial"
    ? toWhatsAppNumber(trialPhone) ? [{ name: trialName.trim() || "Trial recipient", phone: trialPhone, student_id: null, enquiry_id: null, values: trialValues }] : []
    : mode === "campaign" ? firstStage?.stage ?? []
    : limitRecipients(plan.recipients, sendCount === "" ? null : Number(sendCount));
  const sample = recipients[0];
  const header = template?.components.find((c) => c.type === "HEADER")?.text;
  const body = template?.components.find((c) => c.type === "BODY")?.text;
  const footer = template?.components.find((c) => c.type === "FOOTER")?.text;
  const buttons = template?.components.find((c) => c.type === "BUTTONS")?.buttons ?? [];

  const blockers = [
    !template && "Choose a template",
    headerKind && !picture && `Add the template's ${headerWhat}`,
    template && vars.some((v) => rules[v]?.source === "fixed" && !rules[v]?.text.trim()) && "Fill in the text for every blank",
    template && recipients.some((r) => vars.some((v) => !r.values[v]?.trim())) && "Fill every blank for the selected recipients",
    mode === "campaign" && !campaignName.trim() && "Name the campaign",
    mode === "campaign" && !stageOk && `Choose a checkpoint from 1 to ${MAX} people`,
    !recipients.length && (mode === "trial" ? "Enter a valid trial phone number" : mode === "campaign" ? "Nobody with a WhatsApp number matches these filters" : "Tick people and choose a valid send count"),
    recipients.length > MAX && `Send to at most ${MAX} people at a time`,
  ].filter(Boolean) as string[];

  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const doSend = async () => {
    setConfirm(false);
    if (!template) return;
    if (mode === "campaign") {
      try {
        const campaign = await createCampaign.mutateAsync({
          name: campaignName.trim(),
          template_name: template.name,
          language: template.language,
          rules,
          audience: { view, status, course },
          picture_path: headerKind ? picture?.path ?? null : null,
          media_name: headerKind ? picture?.name ?? null : null,
          stage_size: stageNumber,
        });
        const r = await sendStage.mutateAsync({ campaign, recipients });
        toast.success(`Meta accepted ${r.sent}${r.failed.length ? `; ${r.failed.length} failed` : ""}. “${campaign.name}” is waiting at its first checkpoint in Marketing.`);
        if (r.warning) toast.warning(r.warning);
        navigate("/admin/whatsapp/marketing");
      } catch (e: any) {
        toast.error(e?.message ?? "Couldn't start the campaign");
      }
      return;
    }
    try {
      const r = await send.mutateAsync({ template, recipients, media: headerKind ? picture : null });
      setResult(r);
      if (r.warning) toast.warning(r.warning);
      if (r.failed.length) toast.error(`Meta accepted ${r.sent}; ${r.failed.length} failed`);
      else toast.success(`Meta accepted ${r.sent} message${r.sent === 1 ? "" : "s"}; delivery not yet confirmed`);
      if (mode === "selection") {
        const processed = new Set(recipients.map((r) => toWhatsAppNumber(r.phone)));
        setPicked(new Set(chosen.filter((p) => !processed.has(toWhatsAppNumber(p.phone))).map((p) => p.key)));
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't send");
    }
  };

  const tab = (v: View, label: string) => (
    <Button
      variant={view === v ? "default" : "ghost"}
      key={v}
      onClick={() => { setView(v); setLimit(SHOW); }}
      className={`px-3 py-1.5 text-sm rounded-md ${view === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
    >
      {label}
    </Button>
  );
  const select = "border rounded-md h-10 px-2 bg-background text-sm";
  const missingSettings = templatesQ.data?.missing ?? [];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">WhatsApp</h1>
        {connection.data?.phone && <p className="text-sm text-muted-foreground">{connection.data.phone.verified_name} · {connection.data.phone.display_phone_number} · {connection.data.phone.status}</p>}
        {connection.isError && <p className="text-sm text-destructive">{(connection.error as Error).message}</p>}
      </div>

      {part === "messages" && <WhatsAppInbox />}
      {part === "broadcasts" && (<div className="space-y-6">
      {missingSettings.length > 0 && (
        <div className="border bg-muted p-4 text-sm">
          BAM’s WhatsApp connection is not ready for sending.
        </div>
      )}
      {templatesQ.isError && (
        <div className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
          Couldn't load the templates: {(templatesQ.error as Error).message}
        </div>
      )}

      {templatesQ.isSuccess && !usable.length && <p className="text-sm text-muted-foreground">No approved templates yet. Meta is reviewing the trial template; approval can take up to 48 hours.</p>}
      <WhatsAppHealth />

      {/* 1 · the template */}
      <section className="border-t pt-4 space-y-4">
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

        {template?.category === "MARKETING" && (
          <p className="text-sm text-muted-foreground max-w-2xl">
            This is a marketing template. Meta limits how many of these each person gets, so it can accept one and still not deliver it.
            For news about someone's own classes, such as a reminder or a changed time, ask Meta to approve a utility template.
            Offers and promotions must stay marketing.
          </p>
        )}

        {headerKind && (
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground capitalize">{headerWhat}</div>
            <p className="text-sm text-muted-foreground max-w-2xl">
              This template has a {headerWhat}, sent with every message. Add it here:{" "}
              {headerKind === "image" ? "a JPEG or PNG of up to 5 MB" : headerKind === "video" ? "an MP4 of up to 16 MB" : "a PDF, Word, Excel or PowerPoint file of up to 16 MB; people see its file name"}.
              It is stored privately; Meta gets a link to it for a week, to fetch it when sending.
            </p>
            <div className="flex flex-wrap items-end gap-4">
              {picture ? (
                <HeaderFile file={picture} />
              ) : headerKind === "image" && approvedPicture && !referenceBroken ? (
                <figure className="space-y-1">
                  <img src={approvedPicture} alt="The picture Meta approved with this template" onError={() => setReferenceBroken(true)} className="h-32 max-w-full w-auto rounded border bg-muted object-contain opacity-70" />
                  <figcaption className="text-xs text-muted-foreground">Approved with this picture. Add it again to send it.</figcaption>
                </figure>
              ) : null}
              <Button asChild variant="outline" disabled={addPicture.isPending}>
                <label className="cursor-pointer">
                  <input type="file" accept={Object.keys(MEDIA[headerKind].types).join(",")} className="sr-only" onChange={onPicture} disabled={addPicture.isPending} />
                  <ImagePlus className="w-4 h-4 mr-1.5" />
                  {addPicture.isPending ? "Adding…" : picture ? `Change ${headerWhat}` : `Add ${headerWhat}`}
                </label>
              </Button>
            </div>
          </div>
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

      <Tabs value={mode} onValueChange={setMode}>
        <TabsList><TabsTrigger value="selection">Selected people</TabsTrigger><TabsTrigger value="campaign">Campaign in stages</TabsTrigger><TabsTrigger value="trial">Trial number</TabsTrigger></TabsList>
      </Tabs>
      {mode === "trial" && <section className="border-t pt-4 space-y-3">
        <h2 className="font-medium">Trial recipient</h2>
        <div className="flex flex-wrap gap-3">
          <Input aria-label="Trial phone number" placeholder="Phone with country code" value={trialPhone} maxLength={30} onChange={(e) => setTrialPhone(e.target.value)} className="max-w-xs" />
          <Input aria-label="Trial recipient name" placeholder="Name (optional)" value={trialName} maxLength={255} onChange={(e) => setTrialName(e.target.value)} className="max-w-xs" />
        </div>
      </section>}
      {(mode === "selection" || mode === "campaign") && <>
      {/* 2 · the people */}
      <section className="border-t pt-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="font-medium">2 · People</div>
          {mode === "campaign" ? (
            <div className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{(firstStage?.audience ?? 0).toLocaleString()}</span> people match these filters
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{plan.recipients.length.toLocaleString()}</span> selected numbers
              {plan.shared > 0 && ` · ${plan.shared} share a number with someone ticked`}
              {picked.size > 0 && <> · <button className="underline" onClick={() => setPicked(new Set())}>untick everyone</button></>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {tab("all", "Everyone")}
          {tab("students", "Students")}
          {tab("enquiries", "Enquiries")}
          {tab("former", "Former students")}
        </div>
        <div className="flex flex-wrap gap-2">
          {mode === "selection" && <Input placeholder="Search name or phone" value={q} onChange={(e) => { setQ(e.target.value); setLimit(SHOW); }} className="max-w-xs" />}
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
          {mode === "selection" && <>
            <Button variant="outline" onClick={selectAll}>Tick all {shown.length.toLocaleString()} shown</Button>
            <Button variant="ghost" onClick={clearShown}>Untick shown</Button>
          </>}
        </div>

        {mode === "campaign" && (
          <div className="rounded-lg border p-4 space-y-3 max-w-2xl">
            <div className="flex flex-wrap gap-3">
              <label className="text-sm font-medium space-y-1">
                <span className="block">Campaign name</span>
                <Input value={campaignName} maxLength={120} placeholder="e.g. New year violin" onChange={(e) => setCampaignName(e.target.value)} className="w-64" />
              </label>
              <label className="text-sm font-medium space-y-1">
                <span className="block">Stop after every</span>
                <span className="flex items-center gap-2">
                  <Input type="number" min={1} max={MAX} value={stageSize} onChange={(e) => setStageSize(e.target.value)} className="w-28" aria-label="People per stage" />
                  <span className="font-normal text-muted-foreground">people</span>
                </span>
              </label>
            </div>
            <p className="text-sm text-muted-foreground">
              The first {stageOk ? stageNumber.toLocaleString() : "stage"} get it now. Then it stops at that checkpoint until you
              send the next stage from Marketing → Campaigns, after seeing how many were reached and read. People who said
              they're not interested are left out, nobody gets it twice, and anyone who matches these filters later joins the
              next stage.
            </p>
          </div>
        )}

        {mode === "selection" && <>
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
        </>}
      </section>

      {mode === "selection" && <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="send-count" className="text-sm font-medium">Send to the first</label>
        <Input id="send-count" type="number" min={1} max={Math.min(MAX, plan.recipients.length)} value={sendCount} placeholder="All selected" className="w-36" onChange={(e) => setSendCount(e.target.value)} />
        <span className="text-sm text-muted-foreground">of {plan.recipients.length.toLocaleString()} selected numbers, in list order</span>
      </div>}
      </>}
      {/* 3 · check and send */}
      <section className="border-t pt-4 space-y-3">
        <div className="font-medium">3 · Check and send</div>
        {template && sample ? (
          <div className="max-w-md rounded-lg bg-muted border p-3 text-sm space-y-1">
            <div className="text-xs text-muted-foreground">What {sample.name} will get</div>
            {headerKind && (picture
              ? <HeaderFile file={picture} wide />
              : <div className="rounded border border-dashed bg-background p-6 text-center text-xs text-muted-foreground first-letter:uppercase">{headerWhat} not added yet</div>)}
            {header && <div className="font-semibold">{fill(header, sample.values)}</div>}
            <div className="whitespace-pre-line">{fill(body, sample.values)}</div>
            {footer && <div className="text-xs text-muted-foreground">{footer}</div>}
            {buttons.length > 0 && <div className="pt-1 flex flex-wrap gap-1">{buttons.map((b, i) => <span key={i} className="text-xs border rounded px-2 py-0.5 bg-background">{b.text}</span>)}</div>}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{mode === "campaign" ? "Choose a template to see a preview." : "Choose a template and tick some people to see a preview."}</p>
        )}
        {blockers.length > 0 && <p className="text-sm text-muted-foreground">{blockers[0]}.</p>}
        <Button onClick={() => setConfirm(true)} disabled={blockers.length > 0 || send.isPending || sendStage.isPending || createCampaign.isPending || missingSettings.length > 0}>
          <Send className="w-4 h-4 mr-1.5" />
          {send.isPending || sendStage.isPending ? `Sending to ${recipients.length}…`
            : mode === "campaign" ? `Start campaign: send the first ${recipients.length.toLocaleString()}`
            : `Send to ${recipients.length.toLocaleString()} ${recipients.length === 1 ? "person" : "people"}`}
        </Button>

        {result && (
          <div className="text-sm space-y-1">
            <div>Meta accepted {result.sent}. Delivery is not yet confirmed. {result.failed.length > 0 && `${result.failed.length} failed:`}</div>
            {result.failed.length > 0 && (
              <ul className="text-muted-foreground max-h-40 overflow-y-auto">
                {result.failed.map((f, i) => <li key={i}>{f.name ?? f.phone}: {failureReason(null, f.error)}</li>)}
              </ul>
            )}
          </div>
        )}
      </section>

      <History />
      </div>)}

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {mode === "campaign"
                ? `Start “${campaignName.trim()}”: send “${template?.name}” to the first ${recipients.length.toLocaleString()} of ${(firstStage?.audience ?? 0).toLocaleString()}?`
                : `Send “${template?.name}” to ${recipients.length.toLocaleString()} ${recipients.length === 1 ? "person" : "people"}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {mode === "campaign" && "Then it stops at this checkpoint until you send the next stage from Marketing. "}
              {headerKind && `Each message includes the ${headerWhat} shown in the preview. `}
              Messages go out from BAM’s WhatsApp number and can’t be taken back. Meta may charge for template messages. Acceptance does not confirm delivery.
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

/** What was sent before, and what became of each message. */
function History() {
  const { data: broadcasts } = useBroadcasts();
  const { data: counts = {} } = useDeliveryCounts((broadcasts ?? []).map((b) => b.id));
  const [open, setOpen] = useState<string | null>(null);
  const outcomes = useBroadcastOutcomes(open);
  if (!broadcasts?.length) return null;
  return (
    <section className="border-t pt-4 space-y-2">
      <div className="font-medium">Sent before</div>
      <ul className="divide-y text-sm">
        {broadcasts.map((b) => {
          const c = counts[b.id];
          return (
            <li key={b.id} className="py-2">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-muted-foreground w-32">{when(b.created_at)}</span>
                <span className="font-medium">{b.template_name}</span>
                <span className="text-muted-foreground">
                  {c
                    ? [
                        `${c.reached} of ${b.total} delivered`,
                        c.read > 0 && `${c.read} read`,
                        c.failed > 0 && `${c.failed} failed`,
                        c.waiting > 0 && `${c.waiting} not confirmed`,
                      ].filter(Boolean).join(" · ")
                    : `${b.sent} of ${b.total} accepted by Meta`}
                </span>
                <button className="underline text-muted-foreground" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>
                  {open === b.id ? "Hide people" : "See people"}
                </button>
              </div>
              {open === b.id && (
                outcomes.isError ? <p className="mt-1 text-xs text-destructive">Couldn't load: {(outcomes.error as Error).message}</p>
                : outcomes.isLoading ? <p className="mt-1 text-xs text-muted-foreground">Loading…</p>
                : (
                  <ul className="mt-1 sm:pl-32 text-xs text-muted-foreground space-y-0.5 max-h-60 overflow-y-auto">
                    {(outcomes.data ?? []).map((r) => (
                      <li key={r.id} className="break-words">
                        {r.name ?? r.phone}:{" "}
                        <span className={r.outcome === "failed" ? "text-destructive" : ""}>
                          {OUTCOME_LABEL[r.outcome]}{r.outcome === "failed" && `. ${failureReason(r.error_code, r.error)}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
