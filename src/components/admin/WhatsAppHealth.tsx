import { Button } from "@/components/ui/button";
import { useWhatsAppHealth } from "@/hooks/useWhatsAppSender";
import { useLastDeliveryReport } from "@/hooks/useWhatsAppDelivery";
import { healthLines, type HealthLine } from "@/lib/whatsappDelivery";

const MARK: Record<HealthLine["level"], [string, string]> = {
  good: ["✓", "text-green-700 dark:text-green-400"],
  warn: ["!", "text-amber-700 dark:text-amber-400"],
  bad: ["✕", "text-destructive"],
  unknown: ["·", "text-muted-foreground"],
};

/** Whether anything on Meta's side is stopping messages, and whether delivery reports are arriving. */
export function WhatsAppHealth() {
  const health = useWhatsAppHealth();
  const { data: last } = useLastDeliveryReport();
  const lines = health.data ? healthLines(health.data) : [];
  return (
    <section className="border rounded-lg p-4 space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">Account check</div>
          <div className="text-muted-foreground">
            {last === undefined ? "Checking for delivery reports…"
              : last ? `Last delivery report: ${new Date(last).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
              : "No delivery reports have come in yet, so the portal can't say whether messages arrived."}
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => health.refetch()} disabled={health.isFetching}>
          {health.isFetching ? "Checking…" : "Check the account"}
        </Button>
      </div>
      {health.isError && <p className="text-destructive">Couldn't check: {(health.error as Error).message}</p>}
      {lines.length > 0 && !health.isError && (
        <>
          <ul className="space-y-1">
            {lines.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className={`w-3 shrink-0 text-center ${MARK[l.level][1]}`}>{MARK[l.level][0]}</span>
                <span className="min-w-0 break-words">{l.text}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            This may not catch a missing payment method. Check that in{" "}
            <a className="underline" href="https://business.facebook.com/latest/whatsapp_manager" target="_blank" rel="noreferrer">WhatsApp Manager</a>.
          </p>
        </>
      )}
    </section>
  );
}
