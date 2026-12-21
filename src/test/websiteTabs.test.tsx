import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import FinanceLayout from "@/routes/admin/Finance/Layout";
import ScheduleLayout from "@/routes/admin/ScheduleLayout";

afterEach(cleanup);
describe("Admin navigation", () => {
  it("navigates the three class tabs and marks only the active link", () => {
    render(<MemoryRouter initialEntries={["/admin/schedule"]}>
      <Routes><Route path="/admin/schedule" element={<ScheduleLayout />}>
        <Route index element={<div>Calendar panel</div>} />
        <Route path="bookings" element={<div>Booking panel</div>} />
        <Route path="trials" element={<div>Trial panel</div>} />
        <Route path="classes" element={<div>Class panel</div>} />
        <Route path="courses" element={<div>Fee panel</div>} />
      </Route></Routes>
    </MemoryRouter>);
    const nav = within(screen.getByRole("navigation", { name: "Classes" }));
    for (const [label, panel] of [["Bookings", "Booking panel"], ["Batches", "Class panel"], ["Calendar", "Calendar panel"]]) {
      const link = nav.getByRole("link", { name: label });
      fireEvent.click(link);
      expect(link.getAttribute("aria-current")).toBe("page");
      expect(nav.getAllByRole("link").filter(l => l.getAttribute("aria-current") === "page")).toHaveLength(1);
      expect(screen.getByText(panel)).toBeTruthy();
    }
    expect(nav.getAllByRole("link")).toHaveLength(3);
    fireEvent.click(screen.getByRole("link", {name:"Settings"}));
    expect(screen.getByText("Fee panel")).toBeTruthy();
    expect(screen.getByRole("link",{name:"Rooms"})).toBeTruthy();
  });
  it("groups the existing finance URLs under three tabs", () => {
    render(<MemoryRouter initialEntries={["/admin/finance/renewals"]}>
      <Routes><Route path="/admin/finance/*" element={<FinanceLayout />} /></Routes>
    </MemoryRouter>);
    const nav = within(screen.getByRole("navigation", {name:"Finance"}));
    expect(nav.getAllByRole("link")).toHaveLength(3);
    expect(nav.getByRole("link",{name:"Money in"}).getAttribute("aria-current")).toBe("page");
    for (const [group,page] of [["Money out","Teacher payments"],["Reports","P&L"],["Money in","Renewals & pending fees"]]) {
      fireEvent.click(nav.getByRole("link",{name:group}));
      fireEvent.click(screen.getByRole("link",{name:page}));
      expect(nav.getByRole("link",{name:group}).getAttribute("aria-current")).toBe("page");
    }
  });
});
