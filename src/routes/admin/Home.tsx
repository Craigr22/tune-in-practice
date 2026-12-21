import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarCheck, CalendarDays, ChevronRight, ClipboardList, CreditCard, MessageCircle, Receipt, Search, UserPlus, Users, Wallet, Music2, GraduationCap, type LucideIcon } from "lucide-react";
import { usePeopleDatabase } from "@/hooks/usePeopleDatabase";
import { useWhatsAppInbox } from "@/hooks/useWhatsApp";
import { useFinanceDataset } from "@/hooks/useFinanceDataset";
import { useTrialClasses } from "@/hooks/useTrials";
import { supabase } from "@/lib/db";
import { isDue } from "@/lib/people";
import { computeRenewals } from "@/lib/financeModel";
import { clock, indiaNow, longDate, placesTaken, trialLocal } from "@/lib/classes";
import { waitingPhones } from "@/lib/adminWork";
import { formatINR } from "@/lib/finance";
import AddEnquiryDialog from "@/components/admin/database/AddEnquiryDialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { WhatsAppInbox } from "@/components/admin/WhatsAppInbox";
import PersonPanel from "@/components/admin/database/PersonPanel";
import { renewalPayment } from "@/lib/renewalPayment";
import RecordPaymentDialog, { type PaymentPrefill } from "@/components/admin/finance/RecordPaymentDialog";


export default function Home() {
  const [now, setNow] = useState(indiaNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(indiaNow()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = now.slice(0, 10);
  const month = today.slice(0, 7);
  const people = usePeopleDatabase();
  const inbox = useWhatsAppInbox();
  const finance = useFinanceDataset();
  const trials = useTrialClasses();
  const [payment, setPayment] = useState<PaymentPrefill | null>(null);
  const [personKey, setPersonKey] = useState("");
  const [chat, setChat] = useState("");
  const [search, setSearch] = useState("");
  const sessions = useQuery({
    queryKey: ["admin-sessions", "home", today],
    queryFn: async () => {
      const {data, error} = await supabase.from("sessions")
        .select("id, status, start_time, batches!inner(is_active, code, start_time, teachers(name), instruments(name), locations(name))")
        .eq("scheduled_date", today);
      if (error) throw error;
      return (data ?? []).filter(s => s.status !== "cancelled" && (s.batches.is_active || s.status === "completed"));
    },
  });
  const issues = useQuery({
    queryKey: ["website", "issues"],
    refetchInterval: 60000,
    queryFn: async () => {
      const {data, count, error} = await (supabase as any).from("website_bookings").select("id,student_name,amount", {count:"exact"})
        .eq("status","error").not("razorpay_payment_id","is",null).order("created_at",{ascending:true}).limit(2);
      if (error) throw error;
      return { count, rows: data as {id:string; student_name:string; amount:number}[] };
    },
  });
  // Paid for online since yesterday, so staff hear of someone before they turn up.
  const fresh = useQuery({
    queryKey: ["website", "new", today],
    refetchInterval: 60000,
    queryFn: async () => {
      const since = new Date(Date.parse(today+"T00:00:00+05:30") - 86_400_000).toISOString();
      const {data, count, error} = await (supabase as any).from("website_bookings")
        .select("id,student_name,batches(instruments(name)),trial_classes(starts_at,instruments(name))", {count:"exact"})
        .eq("status","paid").gte("paid_at",since).order("paid_at",{ascending:false}).limit(2);
      if (error) throw error;
      return { count, rows: data as {id:string; student_name:string; batches:any; trial_classes:any}[] };
    },
  });
  const data = finance.data;
  const renewals = data ? computeRenewals({...data,today}).filter(row => row.status !== "ok") : undefined;
  const collected = data?.payments.filter(p => p.paidOn?.startsWith(month) && p.paidOn <= today && p.status === "paid").reduce((sum,p) => sum+p.amount,0);
  const known = !people.loading && !people.error && people.ready;
  const followUps = people.people.filter(p => isDue(p,today));
  const agenda = [
    ...(sessions.data ?? []).map(s => ({
      id:s.id, time:s.start_time || s.batches.start_time, name:s.batches.instruments?.name || "Class",
      detail:[s.batches.teachers?.name || "Teacher needed",s.batches.locations?.name,s.batches.code].filter(Boolean).join(" · "),
      trial:false, done:s.status === "completed",
    })),
    ...(trials.data ?? []).filter(t=>t.on_date === today).map(t=>({
      id:t.id,time:t.start_time,name:t.instruments?.name || "Trial",trial:true, done:false,
      detail:[t.locations?.name,placesTaken(t.trial_bookings)+" of "+t.places+" places taken"].filter(Boolean).join(" · "),
    })),
  ].sort((a,b)=>a.time.localeCompare(b.time));
  const waiting = waitingPhones(inbox.data ?? []);
  const chats = new Map<string, NonNullable<typeof inbox.data>[number]>();
  for (const m of inbox.data ?? []) {
    if (m.contact_phone && waiting.has(m.contact_phone) && !chats.has(m.contact_phone)) chats.set(m.contact_phone, m);
  }
  const enquiries = people.people.filter(p => p.kind === "enquiry" && p.status === "new" && !isDue(p,today))
    .sort((a,b) => (b.enquiry?.created_at ?? "").localeCompare(a.enquiry?.created_at ?? ""));
  type Task = { id:string; name:string; detail:string; action:string; run?:()=>void };
  const contacts = (list: typeof followUps) => list.slice(0,2).map(p => ({
    id:p.key, name:p.name, detail:[p.what, p.followUpOn].filter(Boolean).join(" · ") || p.phone || "Enquiry",
    action:"Contact", run:()=>setPersonKey(p.key),
  }));
  const tasks: [LucideIcon,string,number | undefined,string,string,Task[]][] = [
    [CreditCard,"Payments needing help",issues.data?.count,"/admin/schedule/bookings?issues=1","rose",
      (issues.data?.rows ?? []).map(b => ({id:b.id, name:b.student_name, detail:formatINR(b.amount), action:"Review"}))],
    [CalendarCheck,"New online bookings",fresh.data?.count,"/admin/schedule/bookings?new=1","blue",
      (fresh.data?.rows ?? []).map(b => ({id:b.id, name:b.student_name, action:"View",
        detail:b.trial_classes
          ? `${b.trial_classes.instruments?.name} trial · ${longDate(trialLocal(b.trial_classes.starts_at).on_date)}`
          : `${b.batches?.instruments?.name ?? "Music"} batch`}))],
    [MessageCircle,"WhatsApp replies",inbox.data && chats.size,"/admin/whatsapp?waiting=1","green",
      Array.from(chats).reverse().slice(0,2).map(([phone,m]) => ({
        id:phone, name:m.contact_name || phone, detail:m.body || m.kind, action:"Reply", run:()=>setChat(phone),
      }))],
    [ClipboardList,"Follow-ups due",known ? followUps.length : undefined,"/admin/people?view=due","gold",
      contacts(followUps.sort((a,b)=>(a.followUpOn ?? "").localeCompare(b.followUpOn ?? "")))],
    [UserPlus,"New enquiries",known ? enquiries.length : undefined,"/admin/people?view=new","blue",contacts(enquiries)],
    [Wallet,"Renewals to review",renewals?.length,"/admin/finance/renewals","violet",
      (renewals ?? []).slice(0,2).map(r => ({
        id:r.student.id, name:r.student.name, detail:r.status === "expired" ? "Expired" : r.status === "due" ? "Due soon" : "No payment recorded",
        action:"Record fee", run:()=>setPayment(renewalPayment(r,today)),
      }))],
  ];
  const date = new Date(today+"T12:00:00+05:30").toLocaleDateString("en-GB",{timeZone:"Asia/Kolkata",weekday:"long",day:"numeric",month:"long"});
  return <div className="bam-home"><div className="desk">
    <header className="desk-title">
      <div><p>{date}</p><h1>Today at BAM</h1></div>
      <div className="desk-actions">
        <Link to="/admin/finance">Business overview <ArrowRight size={16}/></Link>
        <AddEnquiryDialog />
      </div>
    </header>
    <div className="desk-tools">
      <Link to="/admin/schedule/trials"><Music2/>Book a trial</Link>
      <Link to="/admin/people?view=enrol"><GraduationCap/>Enrol student</Link>
      <button onClick={()=>setPayment({})}><CreditCard/>Record payment</button>
      <Link to="/admin/finance/expenses?add=1"><Receipt/>Add expense</Link>
    </div>
    <div className="desk-grid">
      <section className="desk-card">
        <h2>Needs attention</h2>
        {tasks.every(([, ,count]) => count === 0) && <p>You're all caught up.</p>}
        {tasks.filter(([, ,count]) => count !== 0).map(([Icon,title,count,to,color,rows])=><div key={to}>
          <Link className="desk-task" to={to}>
            <span className={"task-icon "+color}><Icon size={18}/></span>
            <span>{title}</span><strong>{count ?? "—"}</strong><ChevronRight size={16}/>
          </Link>
          {rows.map(row => <div key={row.id} className="flex items-center justify-between gap-2 px-3 sm:px-6 pb-3 text-sm">
            <div className="min-w-0"><div className="truncate font-medium">{row.name}</div>
              <div className="truncate text-xs text-slate-500">{row.detail}</div></div>
            {row.run ? <button className="shrink-0 rounded-lg bg-sky-50 px-3 py-2 font-medium text-sky-800" onClick={row.run}>{row.action}</button>
              : <Link className="text-sky-800" to={to + "&booking=" + encodeURIComponent(row.id)}>{row.action}</Link>}
          </div>)}
        </div>)}
        {(inbox.error || issues.error || fresh.error || finance.error || people.error || !people.ready) && <p role="alert">Some counts are unavailable. Open the list to check.</p>}
      </section>
      <section className="desk-card">
        <h2>Today’s schedule <Link to="/admin/schedule">Calendar <ArrowRight size={15}/></Link></h2>
        {sessions.isLoading || trials.isLoading ? <p>Loading schedule…</p> : <>
          {(sessions.error || trials.error || trials.data === null) && <p role="alert">Part of the schedule is unavailable.</p>}
          {!agenda.length && !sessions.error && !trials.error && trials.data != null && <p>No lessons scheduled today.</p>}
          <div className="desk-agenda">{agenda.map(item=><Link key={item.id} to="/admin/schedule" state={item.trial ? {trial:item.id} : {session:item.id}} className="desk-lesson">
            <time>{clock(item.time)}</time><div className={item.trial?"is-trial":""}><strong>{item.name}</strong><small>{item.detail}</small></div>
            <span>{item.trial?"Trial":item.done?"Completed":"Class"}</span>
          </Link>)}</div>
        </>}
      </section>
    </div>
    <section className="desk-summary">
      <Link to="/admin/people/students"><Users/> Active students <strong>{data?.students.filter(s=>s.isActive).length ?? "—"}</strong></Link>
      <Link to="/admin/finance/payments"><Wallet/> Class fees collected this month <strong>{collected == null ? "—" : formatINR(collected)}</strong></Link>
      <Link to="/admin/schedule/classes"><CalendarDays/> Active classes <strong>{data?.batches.filter(b=>b.isActive).length ?? "—"}</strong></Link>
    </section>
    <form className="desk-search" onSubmit={e=>e.preventDefault()}>
      <Search size={17}/><input aria-label="Find a person or class" placeholder="Search people or classes" value={search} onChange={e=>setSearch(e.target.value)}/>
      {search.trim() && <div className="desk-results">
        {people.people.filter(p=>(p.name+" "+(p.phone??"")).toLowerCase().includes(search.trim().toLowerCase())).slice(0,5).map(p=>
          <Link key={p.key} to="/admin/people" state={{personKey:p.key}}>{p.name} · {p.what || p.kind}</Link>)}
        {data?.batches.filter(b=>(b.label+" "+b.teacherName+" "+b.when).toLowerCase().includes(search.trim().toLowerCase())).slice(0,5).map(b=>
          <Link key={b.id} to={b.isActive?"/admin/schedule/classes":"/admin/schedule/records"} state={{batch:b.id}}>{b.label} · {b.when}</Link>)}
        <Link to="/admin/people" state={{search}}>Search all contacts <ArrowRight size={14}/></Link>
      </div>}
    </form>
    <RecordPaymentDialog open={!!payment} prefill={payment ?? undefined} onClose={()=>setPayment(null)} />
    <PersonPanel key={personKey} person={people.people.find(p=>p.key === personKey) ?? null} onClose={()=>setPersonKey("")} />
    <Dialog open={!!chat} onOpenChange={open=>{if (!open) setChat("");}}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>WhatsApp reply</DialogTitle>
        {chat && <WhatsAppInbox key={chat} focusPhone={chat} />}
      </DialogContent>
    </Dialog>
  </div></div>;
}
