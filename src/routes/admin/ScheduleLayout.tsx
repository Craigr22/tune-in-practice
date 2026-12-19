import SectionLayout from "@/components/layout/SectionTabs";

/** When and where classes happen: the calendar, the classes themselves, and how full the rooms are. */
const TABS = [
  { to: "/admin/schedule", label: "Calendar", end: true },
  { to: "/admin/schedule/classes", label: "Classes" },
  { to: "/admin/schedule/records", label: "Class records" },
  { to: "/admin/schedule/rooms", label: "Rooms" },
];

export default function ScheduleLayout() {
  return <SectionLayout label="Schedule" tabs={TABS} />;
}
