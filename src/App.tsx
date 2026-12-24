import { lazy, Suspense, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import AppShell from "@/components/layout/AppShell";
import Login from "@/pages/Login";
import ErrorBoundary from "@/components/shared/ErrorBoundary";

// Each role downloads only the pages it visits. Calendar and finance
// dependencies no longer inflate the student entry bundle.
const Home = lazy(() => import("@/routes/student/Home"));
const Journey = lazy(() => import("@/routes/student/Journey"));
const TunerRoute = lazy(() => import("@/routes/student/Tuner"));
const SongDetail = lazy(() => import("@/routes/student/SongDetail"));
import EnrolmentGate from "@/components/student/EnrolmentGate";
const MyClasses = lazy(() => import("@/routes/teacher/MyClasses"));
const ClassDetail = lazy(() => import("@/routes/teacher/ClassDetail"));
const Schedule = lazy(() => import("@/routes/teacher/Schedule"));
const AdminPeople = lazy(() => import("@/routes/admin/People"));
const AdminStudents = lazy(() => import("@/routes/admin/Students"));
const AdminTeachers = lazy(() => import("@/routes/admin/Teachers"));
const AdminUsers = lazy(() => import("@/routes/admin/Users"));
const ScheduleLayout = lazy(() => import("@/routes/admin/ScheduleLayout"));
const AdminClasses = lazy(() => import("@/routes/admin/Classes"));
const AdminHome = lazy(() => import("@/routes/admin/Home"));
const Marketing = lazy(() => import("@/routes/admin/Marketing"));
const AdminSchedule = lazy(() => import("@/routes/admin/Schedule"));
const AdminCoursework = lazy(() => import("@/routes/admin/Coursework"));
const AdminRoomUsage = lazy(() => import("@/routes/admin/RoomUsage"));
const FinanceLayout = lazy(() => import("@/routes/admin/Finance/Layout"));
const FinanceOverview = lazy(() => import("@/routes/admin/Finance/Overview"));
const FinancePayments = lazy(() => import("@/routes/admin/Finance/Payments"));
const FinancePayouts = lazy(() => import("@/routes/admin/Finance/Payouts"));
const FinanceExpenses = lazy(() => import("@/routes/admin/Finance/Expenses"));
const FinancePnL = lazy(() => import("@/routes/admin/Finance/PnL"));
const FinanceBatches = lazy(() => import("@/routes/admin/Finance/Batches"));
const FinanceRenewals = lazy(() => import("@/routes/admin/Finance/Renewals"));
const AdminWebsite = lazy(() => import("@/routes/admin/Website"));
const AdminDatabase = lazy(() => import("@/routes/admin/Database"));
const WhatsAppLayout = lazy(() => import("@/routes/admin/WhatsAppLayout"));
const AdminWhatsApp = lazy(() => import("@/routes/admin/WhatsApp"));
const WhatsAppForwarding = lazy(() => import("@/routes/admin/WhatsAppForwarding"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

/**
 * One client, with defaults that don't hammer the server.
 *
 * Out of the box every query is stale the moment it lands and refetches on
 * every window focus. The student home alone runs a dozen or so, so switching
 * back to the tab fired a dozen requests — enough, often enough, to be rate
 * limited. A 429 that lands on the token refresh ends the session, and the
 * student is looking at the sign-in page wondering what they did.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

/** Reachable signed out — a password reset link may arrive with no session. */
const PUBLIC_PATHS = ["/reset-password"];

const Gate = ({ children }: { children: ReactNode }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (PUBLIC_PATHS.includes(location.pathname)) return <>{children}</>;
  if (loading) return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "var(--ink-soft)" }}>Loading…</div>;
  if (!user) return <Login />;
  return <>{children}</>;
};

/** Send each signed-in user to their own home instead of always the student page. */
const RoleHome = () => {
  const { role } = useAuth();
  if (role === "admin") return <Navigate to="/admin/home" replace />;
  if (role === "teacher") return <Navigate to="/teacher/classes" replace />;
  if (role === "student") return <Navigate to="/student" replace />;
  // Signed in, but no role assigned yet — say so rather than showing an empty
  // student page that looks broken.
  return (
    <div className="max-w-md mx-auto px-4 py-16 text-center">
      <h1 className="text-xl font-semibold" style={{ color: "var(--ink)" }}>Your account isn’t set up yet</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
        An admin needs to give your account a role before you can use the portal. Please check back shortly.
      </p>
    </div>
  );
};

/** Keep each role inside its own area. Admins may go anywhere. */
export const RequireRole = ({ role: need, children }: { role: "student" | "teacher" | "admin"; children: ReactNode }) => {
  const { role } = useAuth();
  if (role === "admin" || role === need) return <>{children}</>;
  return <Navigate to="/" replace />;
};

const App = () => (
  <ErrorBoundary label="The app">
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Gate>
            <Suspense fallback={<div className="min-h-[40vh] grid place-items-center text-muted-foreground">Loading page…</div>}>
            <Routes>
              {/* Outside the shell: no nav, and it works signed out. */}
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route element={<AppShell />}>
                <Route path="/" element={<RoleHome />} />
                <Route path="/student" element={<RequireRole role="student"><EnrolmentGate><Home /></EnrolmentGate></RequireRole>} />
                <Route path="/student/journey" element={<RequireRole role="student"><EnrolmentGate><Journey /></EnrolmentGate></RequireRole>} />
                
                <Route path="/student/tuner" element={<RequireRole role="student"><TunerRoute /></RequireRole>} />
                <Route path="/student/song/:id" element={<RequireRole role="student"><EnrolmentGate><SongDetail /></EnrolmentGate></RequireRole>} />
                <Route path="/teacher" element={<Navigate to="/teacher/classes" replace />} />
                <Route path="/teacher/classes" element={<RequireRole role="teacher"><MyClasses /></RequireRole>} />
                <Route path="/teacher/class/:batchId" element={<RequireRole role="teacher"><ClassDetail /></RequireRole>} />
                <Route path="/teacher/schedule" element={<RequireRole role="teacher"><Schedule /></RequireRole>} />
                {/* Legacy teacher routes */}
                <Route path="/teacher/today" element={<Navigate to="/teacher/classes" replace />} />
                <Route path="/teacher/students" element={<Navigate to="/teacher/classes" replace />} />

                
                {/* Admin: six sections, each with its parts as tabs (SectionTabs). */}
                <Route path="/admin" element={<Navigate to="/admin/home" replace />} />
                <Route path="/admin/home" element={<RequireRole role="admin"><AdminHome /></RequireRole>} />
                <Route path="/admin/schedule" element={<RequireRole role="admin"><ScheduleLayout /></RequireRole>}>
                  <Route index element={<AdminSchedule view="calendar" />} />
                  <Route path="classes" element={<AdminClasses mode="regular" />} />
                  <Route path="trials" element={<AdminClasses mode="trials" />} />
                  <Route path="bookings" element={<AdminWebsite part="bookings" />} />
                  <Route path="courses" element={<AdminWebsite part="fees" />} />
                  <Route path="records" element={<AdminSchedule view="classes" />} />
                  <Route path="rooms" element={<AdminRoomUsage />} />
                </Route>
                <Route path="/admin/people" element={<RequireRole role="admin"><AdminPeople /></RequireRole>}>
                  <Route index element={<AdminDatabase />} />
                  <Route path="students" element={<AdminStudents />} />
                  <Route path="teachers" element={<AdminTeachers />} />
                  <Route path="logins" element={<AdminUsers />} />
                  {/* Earlier tab names */}
                  <Route path="all" element={<Navigate to="/admin/people/students" replace />} />
                  <Route path="access" element={<Navigate to="/admin/people/logins" replace />} />
                  <Route path="*" element={<Navigate to="/admin/people" replace />} />
                </Route>
                <Route path="/admin/whatsapp" element={<RequireRole role="admin"><WhatsAppLayout /></RequireRole>}>
                  <Route index element={<AdminWhatsApp part="messages" />} />
                  <Route path="marketing" element={<Marketing />} />
                  <Route path="broadcasts" element={<AdminWhatsApp part="broadcasts" />} />
                  <Route path="forwarding" element={<WhatsAppForwarding />} />
                </Route>
                <Route path="/admin/website" element={<Navigate to="/admin/schedule/bookings" replace />} />
                <Route path="/admin/website/trials" element={<Navigate to="/admin/schedule/trials" replace />} />
                <Route path="/admin/website/classes" element={<Navigate to="/admin/schedule/classes" replace />} />
                <Route path="/admin/website/fees" element={<Navigate to="/admin/schedule/courses" replace />} />
                <Route path="/admin/classes" element={<Navigate to="/admin/schedule/classes" replace />} />
                <Route path="/admin/coursework" element={<RequireRole role="admin"><AdminCoursework /></RequireRole>} />
                {/* Earlier addresses, kept so bookmarks and old links still land */}
                <Route path="/admin/rooms" element={<Navigate to="/admin/schedule/rooms" replace />} />
                <Route path="/admin/database" element={<Navigate to="/admin/people" replace />} />
                <Route path="/admin/students" element={<Navigate to="/admin/people/students" replace />} />
                <Route path="/admin/teachers" element={<Navigate to="/admin/people/teachers" replace />} />
                <Route path="/admin/users" element={<Navigate to="/admin/people/logins" replace />} />
                <Route path="/admin/finance" element={<RequireRole role="admin"><FinanceLayout /></RequireRole>}>
                  <Route index element={<FinanceOverview />} />
                  <Route path="renewals" element={<FinanceRenewals />} />
                  <Route path="website" element={<Navigate to="/admin/website" replace />} />
                  <Route path="batches" element={<FinanceBatches />} />
                  <Route path="payments" element={<FinancePayments />} />
                  <Route path="payouts" element={<FinancePayouts />} />
                  <Route path="expenses" element={<FinanceExpenses />} />
                  <Route path="pnl" element={<FinancePnL />} />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
            </Suspense>
          </Gate>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
