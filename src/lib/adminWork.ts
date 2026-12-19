import type { WhatsAppMessage } from "@/hooks/useWhatsApp";

/** Inbox is newest first. Count conversations, never individual messages. */
export function waitingPhones(messages: Pick<WhatsAppMessage, "contact_phone"|"direction">[]) {
  const latest = new Map<string, string>();
  for (const m of messages) {
    if (m.contact_phone && !latest.has(m.contact_phone)) latest.set(m.contact_phone,m.direction);
  }
  return new Set([...latest].filter(([,direction])=>direction==="in").map(([phone])=>phone));
}

type Campaign = {name:string; leads:number; trials:number; joined:number; spend:number|null};
export function campaignTotals(
  enquiries: {source:string|null;status:string;student_id:string|null}[],
  expenses: {category:string;notes:string|null;amount:number}[],
) {
  const groups = new Map<string, Campaign>();
  const group = (value:string|null) => {
    const name = value?.trim() || "Unattributed";
    const key = name.toLowerCase();
    const row = groups.get(key) ?? {name,leads:0,trials:0,joined:0,spend:null};
    groups.set(key,row);
    return row;
  };
  for (const e of enquiries) {
    const row = group(e.source);
    row.leads++;
    if (e.status==="joined" || e.student_id) row.joined++;
    else if (e.status==="trial") row.trials++;
  }
  for (const e of expenses) {
    if(e.category!=="marketing") continue;
    const row = group(e.notes);
    row.spend = (row.spend ?? 0)+Number(e.amount);
  }
  return [...groups.values()].sort((a,b)=>b.leads-a.leads);
}
