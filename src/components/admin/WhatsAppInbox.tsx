import { Link, useSearchParams } from "react-router-dom";
import { waitingPhones } from "@/lib/adminWork";
import { useMemo, useState } from "react";
import { RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useWhatsAppInbox, useWhatsAppMessages } from "@/hooks/useWhatsApp";
import { useSentPictureLink, useWhatsAppReply } from "@/hooks/useWhatsAppSender";
import { useLastDeliveryReport, useMessageOutcomes } from "@/hooks/useWhatsAppDelivery";
import { failureReason, OUTCOME_LABEL } from "@/lib/whatsappDelivery";
import { replyWindowOpen } from "../../../supabase/functions/_shared/whatsappReply";

/** The picture sent with a template message, through a short-lived link. */
function SentPicture({ path }: { path: string }) {
  const { data: link, isLoading } = useSentPictureLink(path);
  if (isLoading) return <div className="mb-2 h-32 w-48 max-w-full rounded bg-background/20" aria-label="Loading picture" />;
  if (!link) return <p className="mb-2 text-xs opacity-80">[Picture no longer available]</p>;
  return <img src={link} alt="Picture sent with this message" className="mb-2 max-h-48 w-auto rounded" />;
}

export function WhatsAppInbox({ focusPhone = "" }: { focusPhone?: string } = {}) {
  const inbox = useWhatsAppInbox();
  const [params, setParams] = useSearchParams();
  const waiting = params.has("waiting");
  const [phone, setPhone] = useState(focusPhone);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const messages = useWhatsAppMessages(phone);
  const reply = useWhatsAppReply();
  const { data: lastReport } = useLastDeliveryReport();
  const { data: outcomes = {} } = useMessageOutcomes((messages.data ?? []).filter((m) => m.direction === "out").map((m) => m.wamid));
  // Anything Meta has sent here shows the receiver works.
  const receiving = !!lastReport || (inbox.data ?? []).some((m) => m.direction === "in" && m.source === "live");
  const conversations = useMemo(() => {
    const pending = waitingPhones(inbox.data ?? []);
    const seen = new Set<string>();
    return (inbox.data ?? []).filter((m) => {
      if (!m.contact_phone || seen.has(m.contact_phone)) return false;
      seen.add(m.contact_phone); return !waiting || pending.has(m.contact_phone);
    }).filter((m) => `${m.contact_name ?? ""} ${m.contact_phone}`.toLowerCase().includes(search.toLowerCase()));
  }, [inbox.data, search, waiting]);
  const incoming = messages.data?.find((m) => m.direction === "in");
  const canReply = replyWindowOpen(incoming?.sent_at);
  const sendReply = async () => {
    try {
      const result = await reply.mutateAsync({ phone, text: draft.trim() });
      setDraft("");
      if (result.warning) toast.warning(result.warning);
      else toast.success("Reply accepted by Meta; delivery not yet confirmed");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not send reply"); }
  };
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Messages</h2>
      <Button variant="outline" size="icon" aria-label="Refresh messages" onClick={() => { inbox.refetch(); messages.refetch(); }}><RefreshCw className="h-4 w-4" /></Button>
    </div>
    {!receiving && !inbox.isLoading && lastReport !== undefined && (
      <p className="text-sm text-muted-foreground">Nothing has come in from WhatsApp yet, so replies people send won't show here. Messages sent from the portal appear below.</p>
    )}
    {inbox.isError && <p className="text-destructive">{(inbox.error as Error).message}</p>}
    <div className={focusPhone ? "min-w-0" : "grid grid-cols-1 md:grid-cols-[18rem_1fr] border rounded-lg min-h-[32rem]"}>
      {!focusPhone && <aside className="border-b md:border-b-0 md:border-r p-3 space-y-3 min-w-0">
        <Button variant={waiting ? "default" : "outline"} size="sm" aria-pressed={waiting} onClick={()=>setParams(waiting ? {} : {waiting:"1"})}>Awaiting reply</Button>
        <Input aria-label="Search conversations" placeholder="Search name or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="max-h-96 overflow-y-auto space-y-1">
          {inbox.isLoading ? <p>Loading…</p> : !conversations.length ? <p className="text-sm text-muted-foreground py-6">No saved conversations yet.</p> : conversations.map((m) => <Button key={m.id} variant={phone === m.contact_phone ? "secondary" : "ghost"} className="h-auto w-full justify-start text-left py-3" onClick={() => { setPhone(m.contact_phone ?? ""); setDraft(""); }}>
            <span className="min-w-0 block"><span className="block truncate">{m.contact_name || m.contact_phone}</span><span className="block truncate text-xs text-muted-foreground">{m.body || `[${m.kind}]`}</span></span>
          </Button>)}
        </div>
      </aside>}
      <div className="p-4 flex flex-col min-w-0">
        {!phone ? <p className="text-muted-foreground m-auto">Select a conversation</p> : <>
          <div className="flex flex-wrap gap-3 items-center pb-3 border-b"><h3 className="font-semibold">{phone}</h3>
          <Link to="/admin/people" state={{search:phone.slice(-10)}} className="text-sm text-sky-800 underline">Find contact</Link>
          <Link to="/admin/schedule/trials" state={{phone}} className="text-sm text-sky-800 underline">Book a trial</Link></div>
          {messages.isError && <p className="text-destructive">{(messages.error as Error).message}</p>}
          <div className="flex-1 max-h-[32rem] overflow-y-auto py-4 space-y-3">
            {[...(messages.data ?? [])].reverse().map((m) => <div key={m.id} className={`max-w-[85%] rounded-lg p-3 ${m.direction === "out" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>
              <p className="text-xs font-medium mb-1">{m.direction === "out" ? "BAM" : "Incoming"}</p>
              {m.picture_path && <SentPicture path={m.picture_path} />}
              <p className="whitespace-pre-wrap break-words text-sm">{m.body || `[${m.kind}]`}</p>
              <p className="text-xs mt-2 opacity-70">
                {new Date(m.sent_at).toLocaleString()}
                {outcomes[m.wamid] && ` · ${OUTCOME_LABEL[outcomes[m.wamid].outcome]}`}
              </p>
              {outcomes[m.wamid]?.outcome === "failed" && <p className="text-xs mt-1 break-words">{failureReason(outcomes[m.wamid].error_code, outcomes[m.wamid].error)}</p>}
            </div>)}
          </div>
          <p className="text-xs text-muted-foreground mb-2">{canReply ? "Reply window open" : "No incoming message in the last 24 hours. Use an approved template in Broadcasts."}</p>
          <Textarea aria-label="Reply message" placeholder="Your reply" value={draft} maxLength={4096} disabled={!canReply || reply.isPending} onChange={(e) => setDraft(e.target.value)} />
          <Button className="mt-3 self-end" disabled={!canReply || !draft.trim() || reply.isPending} onClick={sendReply}><Send className="h-4 w-4 mr-2" />{reply.isPending ? "Sending…" : "Send reply"}</Button>
        </>}
      </div>
    </div>
  </section>;
}