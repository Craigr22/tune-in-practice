import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The Classes page: ukulele, violin and guitar, regular and trial classes
 * together. Hooks are faked; what's checked is what an admin sees and what
 * each control asks the database to do.
 */
const st = vi.hoisted(() => ({
  batches: [] as any[],
  trials: [] as any[] | null,
  saved: [] as any[],
  opened: [] as any[],
  statuses: [] as any[],
  trialUpdates: [] as any[],
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ role: "admin", user: { id: "u1" }, loading: false }) }));
vi.mock("@/hooks/useTeachers", () => ({
  useInstruments: () => ({
    data: [
      { id: "i-uk", name: "Ukulele" },
      { id: "i-vn", name: "Violin" },
      { id: "i-gt", name: "Guitar" },
      { id: "i-pn", name: "Piano" },
      { id: "i-em", name: "Early Music" },
    ],
  }),
  useTeachers: () => ({ data: [{ id: "t1", name: "Brendan" }] }),
}));
vi.mock("@/hooks/useLocations", () => ({ useLocations: () => ({ data: [{ id: "r1", name: "Room 205", is_active: true }] }) }));
vi.mock("@/hooks/useBatches", () => ({
  useBatchList: () => ({ data: st.batches, isLoading: false }),
  useSetBatchOpen: () => ({ isPending: false, mutate: (v: any) => st.opened.push(v) }),
  useSaveBatch: () => ({ isPending: false, mutateAsync: async (v: any) => { st.saved.push(v); } }),
  findTeacherClashes: async () => [],
}));
vi.mock("@/hooks/useTrials", () => ({
  useTrialClasses: (past: boolean) => ({ data: past ? [] : st.trials, isLoading: false }),
  useUpdateTrial: () => ({ isPending: false, mutate: (v: any) => st.trialUpdates.push(v), mutateAsync: async () => {} }),
  useDeleteTrial: () => ({ isPending: false, mutate: () => {} }),
  useSetBookingStatus: () => ({ isPending: false, mutate: (v: any, o: any) => { st.statuses.push(v); o?.onSuccess?.(); } }),
  useAddTrials: () => ({ isPending: false, mutateAsync: async () => ({ added: 1, skipped: 0 }) }),
  useBookTrial: () => ({ isPending: false, mutateAsync: async () => "b" }),
}));
vi.mock("@/components/admin/BatchDetailDialog", () => ({
  default: ({ batchId }: { batchId: string | null }) => (batchId ? <div>students of class {batchId}</div> : null),
}));
// The class form loads instruments and rooms itself.
vi.mock("@/lib/db", () => {
  const rows: Record<string, any[]> = {
    instruments: [{ id: "i-vn", name: "Violin" }, { id: "i-em", name: "Early Music" }],
    locations: [{ id: "r1", name: "Room 205" }],
  };
  return { supabase: { from: (t: string) => ({ select: () => ({ eq: async () => ({ data: rows[t] ?? [], error: null }) }) }) } };
});

import AdminClasses from "@/routes/admin/Classes";

const batch = (id: string, over: any = {}) => ({
  id, code: `BAMVN0${id}`, is_active: true, location_id: "r1", teacher_id: null, instrument_id: "i-vn",
  day_of_week: 2, start_time: "13:00:00", duration_min: 60, max_students: 4, enrolled: 0,
  semester_start: "2027-01-12", semester_end: null, level: "Beginner", audience: "Women only", open_for_booking: true,
  teachers: null, instruments: { name: "Violin" }, locations: { name: "Room 205" }, ...over,
});

const booking = (id: string, status = "booked") => ({
  id, created_at: `2027-01-01T00:00:0${id}Z`, name: `Person ${id}`, phone: "98200 1234" + id,
  category: "Kid", kid_age: 8, source: "whatsapp", status, notes: null,
});

const trial = (id: string, over: any = {}) => ({
  id, instrument_id: "i-vn", location_id: "r1", teacher_id: null, on_date: "2099-01-17", start_time: "10:00:00",
  duration_min: 60, places: 4, is_open: true, notes: null,
  instruments: { name: "Violin" }, locations: { name: "Room 205" }, teachers: null, trial_bookings: [], ...over,
});

const renderAt = (url = "/admin/classes") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}><AdminClasses /></MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  st.batches = [];
  st.trials = [];
  st.saved = [];
  st.opened = [];
  st.statuses = [];
  st.trialUpdates = [];
});
afterEach(cleanup);

describe("classes page", () => {
  it("shows each instrument's classes by day, with who they're for and no teacher yet", () => {
    st.batches = [
      batch("1"),
      batch("2", { day_of_week: 4, start_time: "19:00:00", audience: "Adults" }),
      batch("3", { instruments: { name: "Ukulele" }, code: "BAMUK01", audience: null, level: null }),
      batch("4", { instruments: { name: "Piano" }, code: "BAMPN01" }),
      batch("5", { is_active: false, code: "BAMVN09" }),
    ];
    renderAt();
    expect(screen.getByText("Tuesday")).toBeTruthy();
    expect(screen.getByText("Thursday")).toBeTruthy();
    expect(screen.getAllByText("Tue 1:00–2:00 pm")).toHaveLength(2);
    expect(screen.getByText("Women only")).toBeTruthy();
    expect(screen.getAllByText(/No teacher yet/).length).toBeGreaterThan(0);
    expect(screen.getByText("BAMUK01")).toBeTruthy();
    // Not one of the three, and archived, are left out.
    expect(screen.queryByText("BAMPN01")).toBeNull();
    expect(screen.queryByText("BAMVN09")).toBeNull();
  });

  it("filters to one instrument", () => {
    st.batches = [batch("1"), batch("3", { instruments: { name: "Ukulele" }, code: "BAMUK01" })];
    renderAt("/admin/classes?instrument=violin");
    expect(screen.getByText("BAMVN01")).toBeTruthy();
    expect(screen.queryByText("BAMUK01")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ukulele" }));
    expect(screen.getByText("BAMUK01")).toBeTruthy();
    expect(screen.queryByText("BAMVN01")).toBeNull();
  });

  it("sets up Early Music classes, starting as kids' classes for ages 3 to 6", async () => {
    st.batches = [batch("1", { instruments: { name: "Early Music" }, code: "BAMEA01", audience: "Kids", min_age: 3, max_age: 6 })];
    renderAt("/admin/classes?instrument=early");
    expect(screen.getByRole("button", { name: "Early Music" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("BAMEA01")).toBeTruthy();
    expect(screen.getByText("Ages 3–6")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Regular class" }));
    expect(await screen.findByText('Shown on the website as "Kids · Ages 3–6".')).toBeTruthy();
  });

  it("says how many places the website is offering, half at a time", () => {
    st.batches = [
      batch("1", { on_website: true, max_students: 6, enrolled: 0, release_in_halves: true }),
      batch("2", { code: "BAMVN02", on_website: true, max_students: 6, enrolled: 2, release_in_halves: true }),
      batch("3", { code: "BAMVN03", on_website: true, max_students: 6, enrolled: 0, release_in_halves: false }),
    ];
    renderAt();
    expect(screen.getByText("Website shows 3 places left · first half released")).toBeTruthy();
    expect(screen.getByText("Website shows 4 places left")).toBeTruthy();
    expect(screen.getByText("Website shows 6 places left")).toBeTruthy();
  });

  it("offers the halves switch when editing a class, and keeps it", async () => {
    st.batches = [batch("1", { release_in_halves: false })];
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByText("Release places in two halves")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(st.saved).toHaveLength(1));
    expect(st.saved[0]).toMatchObject({ release_in_halves: false });
  });

  it("closes a class to new students without touching who's in it", () => {
    st.batches = [batch("1", { enrolled: 2 })];
    renderAt();
    expect(screen.getByText("2 of 4 places taken")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "BAMVN01 taking new students" }));
    expect(st.opened).toEqual([{ id: "1", open: false }]);
  });

  it("saves a class with no teacher, keeping its level and group", async () => {
    st.batches = [batch("1")];
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(st.saved).toHaveLength(1));
    expect(st.saved[0]).toMatchObject({
      id: "1", teacher_id: null, location_id: "r1", level: "Beginner", audience: "Women only", open_for_booking: true,
    });
  });

  it("doesn't reset level or group on a class loaded before the database update", async () => {
    const old = batch("1");
    delete old.level; delete old.audience; delete old.open_for_booking;
    st.batches = [old];
    renderAt();
    expect(screen.queryByRole("switch", { name: /taking new students/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(st.saved).toHaveLength(1));
    expect(st.saved[0]).not.toHaveProperty("level");
    expect(st.saved[0]).not.toHaveProperty("open_for_booking");
  });

  it("offers ages only for a kids' class, and keeps them when saved", async () => {
    st.batches = [batch("1", { audience: "Kids", min_age: 6, max_age: 9 })];
    renderAt();
    expect(screen.getByText("Ages 6–9")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByText('Shown on the website as "Kids · Ages 6–9".')).toBeTruthy();
    expect(screen.getByLabelText("Ages from")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(st.saved).toHaveLength(1));
    expect(st.saved[0]).toMatchObject({ audience: "Kids", min_age: 6, max_age: 9 });
  });

  it("has no ages for a class that isn't for kids, and clears any left over", async () => {
    st.batches = [batch("1", { audience: "Adults", min_age: 6, max_age: null })];
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByRole("button", { name: "Save changes" });
    expect(screen.queryByLabelText("Ages from")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(st.saved).toHaveLength(1));
    expect(st.saved[0]).toMatchObject({ audience: "Adults", min_age: null, max_age: null });
  });

  it("shows a kids' trial's ages, and offers them when it's edited", async () => {
    st.trials = [trial("t1", { audience: "Kids", min_age: 9, max_age: null })];
    renderAt();
    expect(screen.getByText("Kids")).toBeTruthy();
    expect(screen.getByText("Ages 9+")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByText('Shown on the website as "Kids · Ages 9+".')).toBeTruthy();
    expect(screen.getByLabelText("Ages to")).toBeTruthy();
  });

  it("offers no ages on a trial that isn't for kids", async () => {
    st.trials = [trial("t1", { audience: "Adults", min_age: null, max_age: null })];
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByText("Who it's for");
    expect(screen.queryByLabelText("Ages from")).toBeNull();
  });

  it("shows a trial's places and won't take a booking once it's full", () => {
    st.trials = [
      trial("t1", { trial_bookings: [booking("1"), booking("2", "cancelled")] }),
      trial("t2", { on_date: "2099-01-24", trial_bookings: ["1", "2", "3", "4"].map((i) => booking(i)) }),
    ];
    renderAt();
    expect(screen.getByText("Sat 17 Jan 2099")).toBeTruthy();
    expect(screen.getByText("1 of 4 places taken")).toBeTruthy();
    expect(screen.getByText("Full · 4 of 4 places")).toBeTruthy();
    const [open, full] = screen.getAllByRole("button", { name: "Add booking" });
    expect((open as HTMLButtonElement).disabled).toBe(false);
    expect((full as HTMLButtonElement).disabled).toBe(true);
  });

  it("warns about a trial outside BAM's hours", () => {
    st.trials = [trial("t1", { start_time: "22:00:00" })];
    renderAt();
    expect(screen.getByText("10:00–11:00 pm")).toBeTruthy();
    expect(screen.getByText(/Outside BAM's hours/)).toBeTruthy();
  });

  it("closing a trial keeps everyone booked", () => {
    st.trials = [trial("t1", { trial_bookings: [booking("1")] })];
    renderAt();
    fireEvent.click(screen.getByRole("switch", { name: "Open for booking" }));
    expect(st.trialUpdates).toEqual([{ id: "t1", is_open: false }]);
    expect(screen.getByText("Person 1")).toBeTruthy();
  });

  it("asks before cancelling a booking, then frees the place", () => {
    st.trials = [trial("t1", { trial_bookings: [booking("1")] })];
    renderAt();
    const row = screen.getByText("Person 1").closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Cancel" }));
    expect(st.statuses).toEqual([]);
    fireEvent.click(within(row).getByRole("button", { name: "Yes, cancel" }));
    expect(st.statuses).toEqual([{ id: "1", status: "cancelled" }]);
  });

  it("marks who came", () => {
    st.trials = [trial("t1", { trial_bookings: [booking("1")] })];
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Came" }));
    expect(st.statuses).toEqual([{ id: "1", status: "attended" }]);
  });

  it("says when trial classes need the database update", () => {
    st.trials = null;
    renderAt();
    expect(screen.getByText(/Trial classes need this update's database changes/)).toBeTruthy();
    fireEvent.click(screen.getByText("Add batch"));
    expect((screen.getByRole("button", { name: "Trial class" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
