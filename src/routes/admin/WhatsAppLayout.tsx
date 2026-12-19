import SectionLayout from "@/components/layout/SectionTabs";

const TABS = [
  { to: "/admin/whatsapp", label: "Messages", end: true },
  { to: "/admin/whatsapp/broadcasts", label: "Broadcasts" },
];

export default function WhatsAppLayout() {
  return <SectionLayout label="WhatsApp" tabs={TABS} />;
}
