import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useWhatsAppStatus, useWhatsAppTemplates } from "@/hooks/useWhatsAppSender";
import {
  useForwardPhoneLastWrote, useForwardSettings, useForwardTasks, useNewLinkCode, useStopForwarding, type ForwardTask,
} from "@/hooks/useWhatsAppForwarding";
import { ALERT_TEMPLATE } from "../../../supabase/functions/_shared/whatsappForward";
import { replyWindowOpen } from "../../../supabase/functions/_shared/whatsappReply";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** A task still marked as being sent after a couple of minutes was interrupted. */
function outcome(t: ForwardTask): [string, string] {
  if (t.status === "sent") return ["Passed on", "text-green-700 dark:text-green-400"];
  if (t.status === "waiting") return ["Waiting", "text-amber-700 dark:text-amber-400"];
  if (t.status === "expired") return ["Not passed on (waited over a day)", "text-muted-foreground"];
  if (t.status === "failed") return ["Didn't send", "text-destructive"];
  const stuck = t.error || (t.attempted_at && Date.now() - Date.parse(t.attempted_at) > 2 * 60_000);
  return stuck ? ["Unsure, not repeated", "text-amber-700 dark:text-amber-400"] : ["Sending…", "text-muted-foreground"];
}

/**
 * Passing customers' WhatsApp messages on to one staff phone. The phone is
 * linked by sending a code to BAM's number; its swiped replies go back to
 * the customer. Admins only.
 */
export default function WhatsAppForwarding() {
  const settingsQ = useForwardSettings();
  const settings = settingsQ.data;
  const tasks = useForwardTasks();
  const status = useWhatsAppStatus();
  const templates = useWhatsAppTemplates();
  const newCode = useNewLinkCode();
  const stop = useStopForwarding();
  const lastWrote = useForwardPhoneLastWrote(settings?.destination_phone);

  const bamNumber = status.data?.phone?.display_phone_number ?? "BAM's WhatsApp number";
  const codeLive = !!settings?.link_code && !!settings.link_code_expires_at && Date.parse(settings.link_code_expires_at) > Date.now();
  const open = replyWindowOpen(lastWrote.data);
  const alert = templates.data?.templates.find((t) => t.name === ALERT_TEMPLATE);
  const waiting = (tasks.data ?? []).filter((t) => t.status === "waiting").length;

  const getCode = () => newCode.mutate(undefined, { onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't make a code") });
  const stopNow = () => stop.mutate(undefined, {
    onSuccess: () => toast.success("Forwarding is off"),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't switch it off"),
  });

  if (settingsQ.isLoading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (settingsQ.isError) return <div className="p-6 text-sm text-destructive">Forwarding isn't available yet: {(settingsQ.error as Error).message}</div>;

  return (
    <div className="p-3 sm:p-6 max-w-3xl space-y-4 text-sm">
      <div>
        <h1 className="text-xl font-semibold">Forwarding</h1>
        <p className="text-muted-foreground">
          Messages people send BAM on WhatsApp are passed on to one phone. Swiping on a message there and replying sends the answer back to that person, from BAM's number.
        </p>
      </div>

      <section className="border rounded-lg p-4 space-y-3">
        {settings?.destination_phone ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-medium">
                  Passing messages on to +{settings.destination_phone.replace(/\D/g, "")}
                  {settings.destination_name ? ` (${settings.destination_name})` : ""}
                </div>
                {settings.linked_at && <div className="text-muted-foreground">Linked {when(settings.linked_at)}</div>}
              </div>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="outline" disabled={stop.isPending}>Stop forwarding</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Stop passing messages on?</AlertDialogTitle>
                    <AlertDialogDescription>
                      That phone stops receiving BAM's messages{waiting ? `, and the ${waiting} still waiting won't be sent to it` : ""}. Every chat stays in the Inbox.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep it on</AlertDialogCancel>
                    <AlertDialogAction onClick={stopNow}>Stop forwarding</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
            {open ? (
              <p className="text-green-700 dark:text-green-400">
                Messages are reaching that phone. It last wrote to BAM {when(lastWrote.data!)}; it needs to send any message at least once every 24 hours.
              </p>
            ) : (
              <p className="text-amber-700 dark:text-amber-400">
                That phone hasn't written to BAM in the last 24 hours, so WhatsApp won't let messages through{waiting ? ` (${waiting} waiting)` : ""}. Send "Hi" from it to {bamNumber} to start them again.
              </p>
            )}
            <p className="text-muted-foreground">
              {alert?.status === "APPROVED"
                ? "When messages are waiting, that phone gets a reminder to say hi, at most once a day."
                : alert
                  ? `The "say hi, messages are waiting" reminder is with Meta for approval (${alert.status.toLowerCase()}). Until then nothing reminds that phone.`
                  : "There's no reminder for that phone yet when messages are waiting."}
            </p>
          </>
        ) : (
          <div>
            <div className="font-medium">No phone is linked</div>
            <p className="text-muted-foreground">Nothing is being passed on. Get a code and send it from the phone that should receive BAM's messages.</p>
          </div>
        )}

        <div className="border-t pt-3 space-y-2">
          {codeLive ? (
            <>
              <div>
                From the phone that should receive the messages, send this code on WhatsApp to <span className="font-medium">{bamNumber}</span>:
              </div>
              <div className="text-3xl font-semibold tracking-[0.3em]" data-testid="link-code">{settings!.link_code}</div>
              <div className="text-muted-foreground">Good until {when(settings!.link_code_expires_at!)}. Whoever sends it receives BAM's messages, so share it only with that person.</div>
            </>
          ) : null}
          <Button size="sm" variant={settings?.destination_phone ? "outline" : "default"} onClick={getCode} disabled={newCode.isPending}>
            {newCode.isPending ? "Making a code…" : codeLive ? "Get a new code" : settings?.destination_phone ? "Link a different phone" : "Get a linking code"}
          </Button>
        </div>
      </section>

      <section className="border rounded-lg p-4 space-y-3">
        <div className="font-medium">Recent messages</div>
        {tasks.isError ? <p className="text-destructive">Couldn't load them: {(tasks.error as Error).message}</p>
          : !tasks.data?.length ? <p className="text-muted-foreground">Nothing has been passed on yet.</p>
          : (
            <ul className="divide-y">
              {tasks.data.map((t) => {
                const [label, tone] = outcome(t);
                return (
                  <li key={t.id} className="py-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium break-words">{t.customer_name ?? `+${t.customer_phone}`}</div>
                      <div className="text-muted-foreground break-words line-clamp-2">{t.body ?? `[${t.kind}]`}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={tone}>{label}</div>
                      <div className="text-xs text-muted-foreground">{when(t.received_at)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </section>
    </div>
  );
}
