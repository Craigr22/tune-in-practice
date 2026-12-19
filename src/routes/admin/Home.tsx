import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, ChevronRight, ClipboardList, CreditCard, MessageCircle, Receipt, Search, UserPlus, Users, Wallet, Music2, GraduationCap, type LucideIcon } from "lucide-react";
import { usePeopleDatabase } from "@/hooks/usePeopleDatabase";
import { useWhatsAppInbox } from "@/hooks/useWhatsApp";
import { useFinanceDataset } from "@/hooks/useFinanceDataset";
import { useTrialClasses } from "@/hooks/useTrials";
import { supabase } from "@/lib/db";
import { isDue } from "@/lib/people";
import { computeRenewals } from "@/lib/financeModel";
import { clock, indiaNow, placesTaken } from "@/lib/classes";
import { waitingPhones } from "@/lib/adminWork";
import { formatINR } from "@/lib/finance";
import AddEnquiryDialog from "@/components/admin/database/AddEnquiryDialog";
import RecordPaymentDialog from "@/components/admin/finance/RecordPaymentDialog";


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
  const [payment, setPayment] = useState(false);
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
      const {count, error} = await (supabase as any).from("website_bookings").select("id", {count:"exact",head:true})
        .eq("status","error").not("razorpay_payment_id","is",null);
      if (error) throw error;
      return count as number;
    },
  });
  const data = finance.data;
  const renewals = data ? computeRenewals({...data,today}).filter(row => row.status !== "ok").length : undefined;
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
  const tasks: [LucideIcon,string,number | undefined,string,string][] = [
    [MessageCircle,"WhatsApp replies",inbox.data && waitingPhones(inbox.data).size,"/admin/whatsapp?waiting=1","green"],
    [UserPlus,"New enquiries",known ? people.people.filter(p=>p.kind==="enquiry" && p.status==="new").length : undefined,"/admin/people?view=new","blue"],
    [ClipboardList,"Follow-ups due",known ? followUps.length : undefined,"/admin/people?view=due","gold"],
    [Wallet,"Renewals to review",renewals,"/admin/finance/renewals","violet"],
    [CreditCard,"Payments needing help",issues.data,"/admin/schedule/bookings?issues=1","rose"],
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
      <button onClick={()=>setPayment(true)}><CreditCard/>Record payment</button>
      <Link to="/admin/finance/expenses?add=1"><Receipt/>Add expense</Link>
    </div>
    <div className="desk-grid">
      <section className="desk-card">
        <h2>Needs attention</h2>
        {tasks.map(([Icon,title,count,to,color])=><Link className="desk-task" key={to} to={to}>
          <span className={"task-icon "+color}><Icon size={18}/></span>
          <span>{title}</span><strong>{count ?? "—"}</strong><ChevronRight size={16}/>
        </Link>)}
        {(inbox.error || issues.error || finance.error || people.error || !people.ready) && <p role="alert">Some counts are unavailable. Open the list to check.</p>}
      </section>
      <section className="desk-card">
        <h2>Today’s schedule <Link to="/admin/schedule">Calendar <ArrowRight size={15}/></Link></h2>
        {sessions.isLoading || trials.isLoading ? <p>Loading schedule…</p> : <>
          {(sessions.error || trials.error || trials.data === null) && <p role="alert">Part of the schedule is unavailable.</p>}
          {!agenda.length && !sessions.error && !trials.error && trials.data != null && <p>No lessons scheduled today.</p>}
          <div className="desk-agenda">{agenda.map(item=><Link key={item.id} to={item.trial?"/admin/schedule/trials":"/admin/schedule"} className="desk-lesson">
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
    <RecordPaymentDialog open={payment} onClose={()=>setPayment(false)} />
  </div></div>;
}
