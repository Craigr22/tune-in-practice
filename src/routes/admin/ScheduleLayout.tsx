import { Outlet } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { SectionTabs } from "@/components/layout/SectionTabs";

const TABS = [
  { to: "/admin/schedule", label: "Calendar", end: true },
  { to: "/admin/schedule/classes", label: "Classes" },
  { to: "/admin/schedule/trials", label: "Trials" },
  { to: "/admin/schedule/bookings", label: "Bookings" },
  { to: "/admin/schedule/courses", label: "Courses & fees" },
  { to: "/admin/schedule/rooms", label: "Rooms" },
];

export default function ScheduleLayout() {
  return <>
    <div className="flex flex-wrap items-center justify-between border-b">
      <SectionTabs label="Classes" tabs={TABS} />
      <a className="inline-flex items-center gap-2 px-5 py-3 text-sm text-sky-800" href="https://bamacademyofmusic.com" target="_blank" rel="noreferrer">View website <ExternalLink size={14}/></a>
    </div>
    <Outlet />
  </>;
}
