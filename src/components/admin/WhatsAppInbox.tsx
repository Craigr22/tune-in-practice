import { Link, useSearchParams } from "react-router-dom";
import { useMemo, useState, type ChangeEvent } from "react";
import { FileText, Paperclip, RefreshCw, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useWhatsAppInbox, useWhatsAppMessages } from "@/hooks/useWhatsApp";
import { useAddWhatsAppMedia, useSentPictureLink, useWhatsAppReply, type AddedMedia } from "@/hooks/useWhatsAppSender";
import { useLastDeliveryReport, useMessageOutcomes } from "@/hooks/useWhatsAppDelivery";
import { failureReason, OUTCOME_LABEL } from "@/lib/whatsappDelivery";
import { conversationList } from "@/lib/whatsappConversations";
import { replyWindowOpen } from "../../../supabase/functions/_shared/whatsappReply";
import { ALL_MEDIA_TYPES, mediaKindOfPath, type MediaKind } from "../../../supabase/functions/_shared/whatsappMedia";

/** A file sent with a message, through a short-lived link: shown or played as what it is. */
function SentMedia({ path, name }: { path: string; name?: string | null }) {
  const { data: link, isLoading } = useSentPictureLink(path);
  const kind = mediaKindOfPath(path) ?? "document";
  if (isLoading) return <div className="mb-2 h-32 w-48 max-w-full rounded bg-background/20" aria-label="Loading file" />;
  if (!link) return <p className="mb-2 text-xs opacity-80">[{kind === "image" ? "Picture" : "File"} no longer available]</p>;
  return <MediaView kind={kind} src={link} name={name} />;
}

function MediaView({ kind, src, name }: { kind: MediaKind; src: string; name?: string | null }) {
  if (kind === "image") return <img src={src} alt="Picture sent with this message" className="mb-2 max-h-48 w-auto rounded" />;
  if (kind === "video") return <video src={src} controls className="mb-2 max-h-56 w-full rounded" aria-label="Video sent with this message" />;
  if (kind === "audio") return <audio src={src} controls className="mb-2 w-full" aria-label="Audio sent with this message" />;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="mb-2 flex items-center gap-2 rounded border border-current/20 p-2 text-sm underline">
      <FileText className="h-4 w-4 shrink-0" /> <span className="truncate">{name || "Document"}</span>
    </a>
  );
}

const shortTime = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
};

export function WhatsAppInbox({ focusPhone = "" }: { focusPhone?: string } = {}) {
  const inbox = useWhatsAppInbox();
  const [params, setParams] = useSearchParams();
  const waiting = params.has("waiting");
  const [phone, setPhone] = useState(focusPhone);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<AddedMedia | null>(null);
  const messages = useWhatsAppMessages(phone);
  const reply = useWhatsAppReply();
  const addFile = useAddWhatsAppMedia("replies");
  const { data: lastReport } = useLastDeliveryReport();
  const { data: outcomes = {} } = useMessageOutcomes((messages.data ?? []).filter((m) => m.direction === "out").map((m) => m.wamid));
  // Anything Meta has sent here shows the receiver works.
  const receiving = !!lastReport || (inbox.data ?? []).some((m) => m.direction === "in" && m.source === "live");
  const conversations = useMemo(() => {
    const q = search.toLowerCase();
    return conversationList(inbox.data ?? [])
      .filter((c) => !waiting || c.awaiting)
      .filter((c) => `${c.name ?? ""} ${c.phone}`.toLowerCase().includes(q));
  }, [inbox.data, search, waiting]);
  const incoming = messages.data?.find((m) => m.direction === "in");
  const canReply = replyWindowOpen(incoming?.sent_at);
  const busy = reply.isPending || addFile.isPending;

  const open = (next: string) => {
    setPhone(next);
    setDraft("");
    setFile(null);
  };
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    try {
      setFile(await addFile.mutateAsync({ file: picked }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add the file");
    }
  };
  const sendReply = async () => {
    try {
      const result = await reply.mutateAsync({ phone, text: draft.trim(), media: file });
      setDraft("");
      setFile(null);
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
        <p className="text-xs text-muted-foreground">People who've replied are on top, newest first.</p>
        <div className="max-h-96 overflow-y-auto space-y-1">
          {inbox.isLoading ? <p>Loading…</p> : !conversations.length ? <p className="text-sm text-muted-foreground py-6">No saved conversations yet.</p> : conversations.map((c) => <Button key={c.phone} variant={phone === c.phone ? "secondary" : "ghost"} className="h-auto w-full justify-start text-left py-3" onClick={() => open(c.phone)}>
            <span className="min-w-0 flex-1 block">
              <span className="flex items-center gap-2">
                <span className={`block truncate ${c.awaiting ? "font-semibold" : ""}`}>{c.name || c.phone}</span>
                {c.awaiting && <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600" aria-label="Waiting for a reply" />}
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{shortTime(c.lastReplyAt ?? c.latest.sent_at)}</span>
              </span>
              <span className="block truncate text-xs text-muted-foreground">{c.latest.direction === "out" ? "You: " : ""}{c.latest.body || `[${c.latest.kind}]`}</span>
            </span>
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
              {m.picture_path && <SentMedia path={m.picture_path} name={m.media_name} />}
              {(m.body || !m.picture_path) && <p className="whitespace-pre-wrap break-words text-sm">{m.body || `[${m.kind}]`}</p>}
              <p className="text-xs mt-2 opacity-70">
                {new Date(m.sent_at).toLocaleString()}
                {outcomes[m.wamid] && ` · ${OUTCOME_LABEL[outcomes[m.wamid].outcome]}`}
              </p>
              {outcomes[m.wamid]?.outcome === "failed" && <p className="text-xs mt-1 break-words">{failureReason(outcomes[m.wamid].error_code, outcomes[m.wamid].error)}</p>}
            </div>)}
          </div>
          <p className="text-xs text-muted-foreground mb-2">{canReply ? "Reply window open" : "No incoming message in the last 24 hours. Use an approved template in Broadcasts."}</p>
          {file && (
            <div className="mb-2 flex items-center gap-3 rounded-md border p-2">
              <div className="min-w-0 flex-1"><MediaView kind={file.kind} src={file.preview} name={file.name} /></div>
              <Button variant="ghost" size="icon" aria-label="Remove the file" onClick={() => setFile(null)} disabled={busy}><X className="h-4 w-4" /></Button>
            </div>
          )}
          <Textarea
            aria-label="Reply message"
            placeholder={file ? (file.kind === "audio" ? "Message to send after the audio (optional)" : "Caption (optional)") : "Your reply"}
            value={draft}
            maxLength={file && file.kind !== "audio" ? 1024 : 4096}
            disabled={!canReply || busy}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="mt-3 flex items-center justify-between gap-2">
            <Button asChild variant="outline" disabled={!canReply || busy}>
              <label className={canReply && !busy ? "cursor-pointer" : "pointer-events-none opacity-50"}>
                <input type="file" accept={ALL_MEDIA_TYPES.join(",")} className="sr-only" onChange={onFile} disabled={!canReply || busy} aria-label="Attach a picture, video, audio or document" />
                <Paperclip className="h-4 w-4 mr-2" />{addFile.isPending ? "Adding…" : file ? "Change file" : "Attach"}
              </label>
            </Button>
            <Button disabled={!canReply || (!draft.trim() && !file) || busy} onClick={sendReply}><Send className="h-4 w-4 mr-2" />{reply.isPending ? "Sending…" : "Send reply"}</Button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Pictures up to 5 MB; videos, audio and PDF, Word, Excel or PowerPoint files up to 16 MB.</p>
        </>}
      </div>
    </div>
  </section>;
}
