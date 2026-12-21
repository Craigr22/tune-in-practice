import { Outlet, useLocation } from "react-router-dom";
import { SectionTabs } from "@/components/layout/SectionTabs";

const groups = [
  { label: "Money in", pages: [
    { to: "/admin/finance/payments", label: "Collections" },
    { to: "/admin/finance/renewals", label: "Renewals & pending fees" },
  ] },
  { label: "Money out", pages: [
    { to: "/admin/finance/expenses", label: "Expenses" },
    { to: "/admin/finance/payouts", label: "Teacher payments" },
  ] },
  { label: "Reports", pages: [
    { to: "/admin/finance", label: "Overview" },
    { to: "/admin/finance/batches", label: "Class earnings" },
    { to: "/admin/finance/pnl", label: "P&L" },
  ] },
];

export default function FinanceLayout() {
  const path = useLocation().pathname.replace(/\/$/, "");
  const active = groups.find(group => group.pages.some(page => page.to === path)) ?? groups[2];
  return <>
    <SectionTabs label="Finance" tabs={groups.map(group => ({
      label: group.label, to: group === active ? path : group.pages[0].to, end: true,
    }))} />
    <SectionTabs label={active.label} tabs={active.pages.map(page => ({ ...page, end: true }))} />
    <Outlet />
  </>;
}
