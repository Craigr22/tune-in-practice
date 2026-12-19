import "@/styles/admin-home.css";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { SongsProvider } from "@/hooks/useSongs";
import { useAuth } from "@/hooks/useAuth";
import FloatingTuner from "@/components/shared/FloatingTuner";
import ErrorBoundary from "@/components/shared/ErrorBoundary";
import { useViewAs, setViewAs, useViewableAccounts } from "@/hooks/useViewAs";
import { displayLogin } from "@/lib/studentLogin";

const TopNav = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role, actualRole, signOut } = useAuth();
  const viewAs = useViewAs();
  const { data: accounts = [] } = useViewableAccounts(actualRole === "admin");

  const path = location.pathname;
  const isActive = (p: string, exact = false) => (exact ? path === p : path.startsWith(p));

  // Below ~900px the header's contents don't fit, so they live behind a menu.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [path]);

  useEffect(() => {
    if (!menuOpen) return;
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    const outside = (e: MouseEvent) => { if (!(e.target as Element).closest(".topnav")) setMenuOpen(false); };
    document.addEventListener("keydown", escape);
    document.addEventListener("click", outside);
    return () => { document.removeEventListener("keydown", escape); document.removeEventListener("click", outside); };
  }, [menuOpen]);

  const go = (to: string) => {
    setMenuOpen(false);
    navigate(to);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  };

  const onNav = () => {
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  };

  /**
   * How this account is named back to the person signed in.
   *
   * A student's account sits on a synthetic address that never receives mail
   * — showing them "payal.malviya@students.bam.invalid" names their login
   * with something they must not type and could not be sent anything at. The
   * username is the part that is theirs.
   */
  const signedInAs = displayLogin(user?.email);

  const initials = (signedInAs || "?").slice(0, 2).toUpperCase();

  /** One source for the nav, so the header and the phone menu can't drift. */
  const links =
    role === "student"
      ? [
          { to: "/student", label: "Home", active: isActive("/student", true) },
          { to: "/student/journey", label: "Journey", active: isActive("/student/journey") },
        ]
      : role === "teacher"
      ? [
          { to: "/teacher/classes", label: "My Classes", active: isActive("/teacher/class") },
          { to: "/teacher/schedule", label: "Calendar", active: isActive("/teacher/schedule") },
        ]
      : [
          { to: "/admin/home", label: "Home", active: isActive("/admin/home") },
          { to: "/admin/people", label: "People", active: isActive("/admin/people") },
          { to: "/admin/schedule", label: "Classes", active: isActive("/admin/schedule") },
          { to: "/admin/whatsapp", label: "WhatsApp", active: isActive("/admin/whatsapp") },
          { to: "/admin/finance", label: "Finance", active: isActive("/admin/finance") },
          { to: "/admin/coursework", label: "Academics", active: isActive("/admin/coursework") },
        ];

  const onViewAsChange = (v: string) => {
    if (!v) { setViewAs(null); go("/admin/home"); return; }
    const [r, id] = v.split(":");
    const person = accounts.find((a) => a.id === id && a.role === r);
    if (!person) return;
    setViewAs(person);
    go(r === "teacher" ? "/teacher/classes" : "/student");
  };

  return (
    <nav className={role === "admin" ? "topnav admin-nav" : "topnav"} aria-label="Primary navigation">
      <Link to="/" className="brand text-center" onClick={onNav} aria-label="BAM home">
        <span className="dot" aria-hidden></span>bam {role === "admin" ? null : <span className="uku" aria-hidden></span>}
      </Link>
      <div className="nav-spacer"></div>
      <div className="nav-links">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            className={`nav-link ${l.active ? "active" : ""}`}
            aria-current={l.active ? "page" : undefined}
            onClick={onNav}
          >
            {l.label}
          </NavLink>
        ))}
      </div>
      {role === "student" && <div className="streak-chip">🔥 keep it up</div>}

      {/* Admin-only lens: see the app as a particular teacher or student.
          Always paired with a way straight back to your own account. */}
      {actualRole === "admin" && (
        <div className="role-toggle" title="See the app as someone else">
          <select
            aria-label="View the app as another account"
            className="role-btn"
            style={{ padding: "4px 8px", fontSize: 12, maxWidth: 190 }}
            value={viewAs ? `${viewAs.role}:${viewAs.id}` : ""}
            onChange={(e) => onViewAsChange(e.target.value)}
          >
            <option value="">👤 View as…</option>
            <optgroup label="Teachers">
              {accounts.filter((a) => a.role === "teacher").map((a) => (
                <option key={`t${a.id}`} value={`teacher:${a.id}`}>{a.name}</option>
              ))}
            </optgroup>
            <optgroup label="Students">
              {accounts.filter((a) => a.role === "student").map((a) => (
                <option key={`s${a.id}`} value={`student:${a.id}`}>{a.name}</option>
              ))}
            </optgroup>
          </select>
          {viewAs && (
            <button
              className="role-btn active"
              onClick={() => { setViewAs(null); go("/admin/home"); }}
              title="Return to your own account"
            >
              Exit
            </button>
          )}
        </div>
      )}

      {role === "admin" && <div className="role-toggle relative" style={{position:"relative"}}>
        <button className="role-btn active" aria-label="Account settings" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{initials} ▾</button>
        {menuOpen && <div className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-white border shadow-lg p-2 grid text-sm">
          <span className="p-2 truncate text-muted-foreground">{signedInAs}</span>
          <Link className="p-2 hover:bg-muted" onClick={onNav} to="/admin/people/logins">Manage logins</Link>
          <button className="p-2 text-left hover:bg-muted" onClick={signOut}>Sign out</button>
        </div>}
      </div>}
      {role !== "admin" && <div className="role-toggle" title={signedInAs}>
        <span className="role-btn active" style={{ pointerEvents: "none" }}>{initials}</span>
        <button className="role-btn" onClick={signOut}>Sign out</button>
      </div>}

      {/* Phones: one button for everything the header can't fit. */}
      <button
        className="nav-menu-btn"
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((o) => !o)}
      >
        <span aria-hidden>{menuOpen ? "✕" : "☰"}</span>
        <span className="nav-menu-initials">{initials}</span>
      </button>

      {menuOpen && (
        <div className="nav-sheet">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={`nav-sheet-link ${l.active ? "active" : ""}`}
              aria-current={l.active ? "page" : undefined}
              onClick={onNav}
            >
              {l.label}
            </NavLink>
          ))}

          {actualRole === "admin" && (
            <label className="nav-sheet-field">
              <span>View the app as</span>
              <select
                value={viewAs ? `${viewAs.role}:${viewAs.id}` : ""}
                onChange={(e) => onViewAsChange(e.target.value)}
              >
                <option value="">My account (admin)</option>
                <optgroup label="Teachers">
                  {accounts.filter((a) => a.role === "teacher").map((a) => (
                    <option key={`mt${a.id}`} value={`teacher:${a.id}`}>{a.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Students">
                  {accounts.filter((a) => a.role === "student").map((a) => (
                    <option key={`ms${a.id}`} value={`student:${a.id}`}>{a.name}</option>
                  ))}
                </optgroup>
              </select>
            </label>
          )}

          {role === "admin" && <Link className="nav-sheet-link" to="/admin/people/logins" onClick={onNav}>Manage logins</Link>}
          <div className="nav-sheet-foot">
            <span className="nav-sheet-email">{signedInAs}</span>
            <button className="nav-sheet-signout" onClick={signOut}>Sign out</button>
          </div>
        </div>
      )}
    </nav>
  );
};

const AppShell = () => {
  const { role } = useAuth();
  const location = useLocation();
  const showFloatingTuner = role !== "teacher" && location.pathname.startsWith("/student");
  return (
    <SongsProvider>
      <a className="skip-link" href="#app">Skip to main content</a>
      <TopNav />
      <main id="app" tabIndex={-1}>
        {/* Keyed by path so navigating away clears a failed page instead of
            leaving the user stuck on the error card. */}
        <ErrorBoundary key={location.pathname} label="This page">
          <Outlet />
        </ErrorBoundary>
      </main>
      {/* The tuner stays — it's the one tool students need alongside the page.
          It depends on mic permission and live audio, so isolate it: a failure
          there must not take the page down. (Basics book stays hidden.) */}
      {showFloatingTuner && (
        <ErrorBoundary fallback={null}>
          <FloatingTuner />
        </ErrorBoundary>
      )}
    </SongsProvider>
  );
};

export default AppShell;
