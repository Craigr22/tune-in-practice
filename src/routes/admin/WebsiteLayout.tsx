import SectionLayout from "@/components/layout/SectionTabs";

const TABS = [
  { to: "/admin/website", label: "Bookings", end: true },
  { to: "/admin/website/trials", label: "Trial classes" },
  { to: "/admin/website/classes", label: "Classes" },
  { to: "/admin/website/fees", label: "Fees" },
];

export default function WebsiteLayout() {
  return <SectionLayout label="Website" tabs={TABS} />;
}
