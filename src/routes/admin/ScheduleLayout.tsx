import { Outlet, useLocation, Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { SectionTabs } from "@/components/layout/SectionTabs";

const TABS = [
  { to: "/admin/schedule", label: "Calendar", end: true },
  { to: "/admin/schedule/classes", label: "Batches" },
  { to: "/admin/schedule/bookings", label: "Bookings" },
];

export default function ScheduleLayout() {
  const path = useLocation().pathname.replace(/\/$/, "");
  const settings = ["/admin/schedule/courses", "/admin/schedule/rooms"].includes(path);
  const tabs = /\/(trials)$/.test(path)
    ? TABS.map(tab => tab.label === "Batches" ? { ...tab, to: path } : tab)
    : TABS;
  return <>
    <div className="flex flex-wrap items-center justify-between border-b">
      <SectionTabs label="Classes" tabs={tabs} />
      <div className="flex items-center">
        <Link className={`px-4 py-2 text-sm ${settings ? "font-bold text-primary" : ""}`} to="/admin/schedule/courses">Settings</Link>
        <a className="inline-flex items-center gap-2 px-5 py-3 text-sm text-sky-800" href="https://bamacademyofmusic.com" target="_blank" rel="noreferrer">View website <ExternalLink size={14}/></a>
      </div>
    </div>
    {settings && <SectionTabs label="Class settings" tabs={[
      { to: "/admin/schedule/courses", label: "Courses & fees" },
      { to: "/admin/schedule/rooms", label: "Rooms" },
    ]} />}
    <Outlet />
  </>;
}
