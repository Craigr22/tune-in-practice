import { NavLink, Outlet } from "react-router-dom";

export type SectionTab = { to: string; label: string; end?: boolean };

/**
 * The one way an admin section shows its parts: a row of tabs directly under
 * the header, each its own address. Every section uses it, so moving between
 * Schedule, People and Finance never means learning a new control — and a
 * new admin page becomes a tab here rather than another item in the header.
 */
export function SectionTabs({ label, tabs }: { label: string; tabs: SectionTab[] }) {
  return (
    <nav aria-label={label} className="min-w-0 border-b px-3 sm:px-6 py-2.5 flex flex-wrap gap-1.5">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            `px-3 py-2 text-sm rounded-md whitespace-nowrap ${
              isActive ? "bg-primary text-primary-foreground" : "hover:bg-muted"
            }`
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** A section's tabs with the chosen tab's page beneath. */
export default function SectionLayout({ label, tabs }: { label: string; tabs: SectionTab[] }) {
  return (
    <div>
      <SectionTabs label={label} tabs={tabs} />
      <Outlet />
    </div>
  );
}
