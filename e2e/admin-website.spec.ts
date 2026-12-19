import { test, expect } from "@playwright/test";

// Use a real admin only when explicitly supplied; do not create bookings,
// change fees, or exercise live payment flows in this navigation test.
test("website tabs are reachable at phone and desktop widths", async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!email || !password, "Requires an authorized test admin");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/website");
  await page.getByLabel(/username or email/i).fill(email!);
  await page.getByLabel(/^password$/i).fill(password!);
  await page.getByRole("button", { name: /sign in/i }).click();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const nav = page.getByRole("navigation", { name: "Website", exact: true });
    for (const [label, heading] of [
      ["Bookings", "Bookings"], ["Trial classes", "Trial classes"],
      ["Classes", "Classes on the website"], ["Fees", "Fees"],
    ]) {
      const link = nav.getByRole("link", { name: label, exact: true });
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
