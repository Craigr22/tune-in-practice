import SectionLayout from "@/components/layout/SectionTabs";

const TABS = [
  { to: "/admin/whatsapp", label: "Inbox", end: true },
  { to: "/admin/whatsapp/broadcasts", label: "Broadcasts" },
  { to: "/admin/whatsapp/forwarding", label: "Forwarding" },
  { to: "/admin/whatsapp/marketing", label: "Marketing" },
];

export default function WhatsAppLayout() {
  return <SectionLayout label="WhatsApp" tabs={TABS} />;
}
