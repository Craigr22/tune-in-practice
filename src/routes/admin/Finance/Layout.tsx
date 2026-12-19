import SectionLayout from "@/components/layout/SectionTabs";

const TABS = [
  { to: "/admin/finance", label: "Overview", end: true },
  { to: "/admin/finance/renewals", label: "Renewals" },
  { to: "/admin/finance/payments", label: "Collections" },
  { to: "/admin/finance/payouts", label: "Teacher payments" },
  { to: "/admin/finance/expenses", label: "Expenses" },
  { to: "/admin/finance/batches", label: "Class earnings" },
  { to: "/admin/finance/pnl", label: "P&L" },
];

export default function FinanceLayout() {
  return <SectionLayout label="Finance" tabs={TABS} />;
}
