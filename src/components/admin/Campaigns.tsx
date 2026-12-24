import { useState } from "react";
import { Link } from "react-router-dom";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useCampaigns, useCampaignStages, useCampaignTried, useSendStage, useSetCampaignStatus, type Campaign, type CampaignStage } from "@/hooks/useCampaigns";
import { useDeliveryCounts } from "@/hooks/useWhatsAppDelivery";
import { describeAudience, nextStage } from "@/lib/broadcast";
import { statusLabel, type Person } from "@/lib/people";

const STATUS: Record<Campaign["status"], { label: string; tone: string }> = {
  ready: { label: "Ready to start", tone: "bg-sky-100 text-sky-900" },
  sending: { label: "Sending a stage…", tone: "bg-amber-100 text-amber-900" },
  paused: { label: "Stopped at a checkpoint", tone: "bg-amber-100 text-amber-900" },
  done: { label: "Finished", tone: "bg-emerald-100 text-emerald-900" },
  stopped: { label: "Stopped", tone: "bg-muted text-muted-foreground" },
};

const n = (x: number) => x.toLocaleString();

/**
 * WhatsApp campaigns: one template to a filtered audience, a stage at a time.
 * Each stage stops at its checkpoint (500 people by default) until someone
 * looks at how it went and sends the next.
 */
export function Campaigns({ people, peopleReady }: { people: Person[]; peopleReady: boolean }) {
  const campaigns = useCampaigns();
  const list = campaigns.data ?? [];
  const stages = useCampaignStages(list.map((c) => c.id));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-lg">WhatsApp campaigns</h2>
        <Link to="/admin/whatsapp/broadcasts?campaign=1" className="text-sm text-sky-800">Start a campaign</Link>
      </div>
      <p className="text-sm text-muted-foreground">
        A campaign sends one template to everyone matching its filters, a stage at a time. Each stage stops at its
        checkpoint until you've seen how it went and send the next. Nobody gets the same campaign twice.
      </p>
      {campaigns.isLoading ? <p>Loading…</p>
        : campaigns.isError ? <p role="alert">Couldn't load campaigns.</p>
        : campaigns.data === null ? <p className="text-sm text-muted-foreground">Campaigns need this update's database changes. Ask Lovable to apply the latest migration.</p>
        : !list.length ? <p className="text-sm text-muted-foreground">No campaigns yet. Start one from Broadcasts: choose “Campaign in stages”.</p>
        : list.map((c) => <CampaignCard key={c.id} c={c} stages={stages.data?.[c.id] ?? []} people={people} peopleReady={peopleReady} />)}
    </section>
  );
}

function CampaignCard({ c, stages, people, peopleReady }: { c: Campaign; stages: CampaignStage[]; people: Person[]; peopleReady: boolean }) {
  const tried = useCampaignTried(c.id, stages.map((s) => s.id));
  const counts = useDeliveryCounts(stages.map((s) => s.id));
  const send = useSendStage();
  const setStatus = useSetCampaignStatus();
  const [confirm, setConfirm] = useState<"send" | "stop" | null>(null);

  const next = tried.data ? nextStage(people, c.audience, c.rules, tried.data, c.stage_size) : null;
  const open = c.status === "ready" || c.status === "paused";
  const audience = next ? Math.max(next.audience, c.sent + c.failed) : null;
  const tone = STATUS[c.status];

  const sendNext = async () => {
    setConfirm(null);
    if (!next?.stage.length) return;
    try {
      const r = await send.mutateAsync({ campaign: c, recipients: next.stage });
      if (r.done) toast.success("Everyone in this campaign's audience already has it");
      else if (r.failed.length) toast.error(`Meta accepted ${n(r.sent)}; ${n(r.failed.length)} failed. The campaign is waiting at its checkpoint.`);
      else toast.success(`Meta accepted ${n(r.sent)}. The campaign is waiting at its checkpoint.`);
      if (r.warning) toast.warning(r.warning);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send the stage");
    }
  };
  const stop = () => {
    setConfirm(null);
    setStatus.mutate({ id: c.id, status: "stopped" }, {
      onSuccess: () => toast.success("Campaign stopped. Nothing more will be sent."),
      onError: (e) => toast.error(e.message),
    });
  };

  return (
    <article className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">{c.name}</h3>
          <p className="text-sm text-muted-foreground">
            {c.template_name} · {describeAudience(c.audience, statusLabel)} · stops every {n(c.stage_size)}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone.tone}`}>{tone.label}</span>
      </div>

      <div className="space-y-1">
        <div className="text-sm">
          <strong>{n(c.sent)}</strong> sent{c.failed > 0 && <> · {n(c.failed)} failed</>}
          {audience !== null && <> of {n(audience)} people in the audience</>}
          {c.stages > 0 && <> · {c.stages} {c.stages === 1 ? "stage" : "stages"}</>}
        </div>
        {audience ? (
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={audience} aria-valuenow={c.sent + c.failed} aria-label={`${c.name} progress`}>
            <div className="h-full bg-primary" style={{ width: `${Math.min(100, ((c.sent + c.failed) / audience) * 100)}%` }} />
          </div>
        ) : null}
      </div>

      {stages.length > 0 && (
        <ol className="space-y-1 text-sm">
          {stages.map((s, i) => {
            const k = counts.data?.[s.id];
            return (
              <li key={s.id} className="flex flex-wrap gap-x-3 text-muted-foreground">
                <span className="font-medium text-foreground">Stage {i + 1}</span>
                <span>{new Date(s.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                <span>{n(s.sent)} sent</span>
                {k && <><span>{n(k.reached)} reached</span><span>{n(k.read)} read</span><span>{n(k.failed + s.failed)} failed</span>{k.waiting > 0 && <span>{n(k.waiting)} waiting</span>}</>}
              </li>
            );
          })}
        </ol>
      )}

      {open && (
        <div className="flex flex-wrap items-center gap-2">
          {!peopleReady || !next ? <span className="text-sm text-muted-foreground">Working out who's next…</span>
            : next.stage.length ? (
              <Button onClick={() => setConfirm("send")} disabled={send.isPending}>
                <Send className="h-4 w-4 mr-1.5" />
                {send.isPending ? "Sending…" : `${c.stages ? "Send the next" : "Send the first"} ${n(next.stage.length)}`}
              </Button>
            ) : (
              <>
                <span className="text-sm">Everyone in the audience has it.</span>
                <Button variant="outline" onClick={() => setStatus.mutate({ id: c.id, status: "done" })}>Mark finished</Button>
              </>
            )}
          {next && next.stage.length > 0 && (
            <span className="text-sm text-muted-foreground">{n(next.left)} still to go{next.remaining > 0 && `, ${n(next.remaining)} after this stage`}</span>
          )}
          <Button variant="ghost" onClick={() => setConfirm("stop")} disabled={send.isPending}>Stop campaign</Button>
        </div>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          {confirm === "send" ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Send “{c.template_name}” to the next {n(next?.stage.length ?? 0)}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Stage {c.stages + 1} of “{c.name}”. It goes out from BAM's WhatsApp number and can't be taken back, then the
                  campaign stops at this checkpoint until you send the next stage. Meta may charge for template messages.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={sendNext}>Send</AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Stop “{c.name}”?</AlertDialogTitle>
                <AlertDialogDescription>Nothing more will be sent. Messages already sent stay sent.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep it</AlertDialogCancel>
                <AlertDialogAction onClick={stop}>Stop campaign</AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
