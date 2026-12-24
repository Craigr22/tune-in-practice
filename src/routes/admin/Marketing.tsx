import { Link } from "react-router-dom";
import { usePeopleDatabase } from "@/hooks/usePeopleDatabase";
import { useExpenses } from "@/hooks/useExpenses";
import { campaignTotals } from "@/lib/adminWork";
import { formatINR } from "@/lib/finance";
import AddEnquiryDialog from "@/components/admin/database/AddEnquiryDialog";
import { Campaigns } from "@/components/admin/Campaigns";

export default function Marketing() {
  const people = usePeopleDatabase();
  const expenses = useExpenses();
  const rows = campaignTotals(people.enquiries, expenses.data ?? []);
  return <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <h1 className="text-2xl font-semibold">Marketing</h1>
      <div className="flex items-center flex-wrap gap-4 text-sm text-sky-800">
        <Link to="/admin/whatsapp/broadcasts">Create broadcast</Link>
        <Link to="/admin/finance/expenses?category=marketing&add=1">Add marketing cost</Link>
        <AddEnquiryDialog/>
      </div>
    </div>
    <Campaigns people={people.people} peopleReady={people.ready && !people.loading} />
    <div className="space-y-1 border-t pt-5">
      <h2 className="font-semibold text-lg">Enquiries by source</h2>
      <p className="text-sm text-muted-foreground">Use the same campaign name in the enquiry source and marketing expense notes. All recorded dates are included. Trials show current status only.</p>
    </div>
    {people.loading || expenses.isLoading ? <p>Loading…</p> : people.error || !people.ready || expenses.isError ?
      <p role="alert">Couldn't load enquiry and expense records.</p> : !rows.length ? <p>Add an enquiry and its source to get started.</p> :
      <div className="grid gap-3">{rows.map(row=><article key={row.name} className="rounded-xl p-4 border bg-card grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-4 items-center">
        <h3 className="col-span-2 font-semibold break-words">{row.name}</h3>
        {Object.entries({"Enquiries": row.leads,"At trial":row.trials,"Joined":row.joined,
          "Ad spend":row.spend==null ? "—" : formatINR(row.spend),
          "Cost per join":row.spend==null || !row.joined || row.name==="Unattributed" ? "—" : formatINR(row.spend/row.joined)
        }).map(([label,value])=><div key={label}><div className="text-xs text-muted-foreground">{label}</div><strong>{value}</strong></div>)}
      </article>)}</div>}
    <p className="text-xs text-muted-foreground">A dash means there is no matching cost or no recorded join. Check campaign names and missing costs before comparing performance.</p>
  </div>;
}
