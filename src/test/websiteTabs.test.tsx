import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import WebsiteLayout from "@/routes/admin/WebsiteLayout";

afterEach(cleanup);
describe("Website section tabs", () => {
  it("navigates all four tabs and marks only the active link", () => {
    render(<MemoryRouter initialEntries={["/admin/website"]}>
      <Routes><Route path="/admin/website" element={<WebsiteLayout />}>
        <Route index element={<div>Booking panel</div>} />
        <Route path="trials" element={<div>Trial panel</div>} />
        <Route path="classes" element={<div>Class panel</div>} />
        <Route path="fees" element={<div>Fee panel</div>} />
      </Route></Routes>
    </MemoryRouter>);
    const nav = within(screen.getByRole("navigation", { name: "Website" }));
    for (const [label, panel] of [["Bookings", "Booking panel"], ["Trial classes", "Trial panel"], ["Classes", "Class panel"], ["Fees", "Fee panel"]]) {
      const link = nav.getByRole("link", { name: label });
      fireEvent.click(link);
      expect(link.getAttribute("aria-current")).toBe("page");
      expect(nav.getAllByRole("link").filter(l => l.getAttribute("aria-current") === "page")).toHaveLength(1);
      expect(screen.getByText(panel)).toBeTruthy();
    }
  });
});
