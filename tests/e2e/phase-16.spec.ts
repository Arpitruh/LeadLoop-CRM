import { expect, test } from "@playwright/test";
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.146" } });
test("phase 16 search, tour, dashboard and table preferences", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 1080 });
  const unauth = await page.request.post("/api/v1/search", { data: { query: "Cedar" } });
  expect(unauth.status()).toBe(401);
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60000 });
  await page.getByRole("button", { name: "Take a tour" }).click();
  const tour = page.getByRole("dialog", { name: "Workspace tour" });
  await expect(tour).toBeVisible();
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText("Find anything, from anywhere")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).not.toBeVisible();
  await page.getByRole("button", { name: "Customize dashboard" }).click();
  await page.getByRole("button", { name: "Hide Revenue trend" }).click();
  await expect(page.locator('[data-widget="revenue"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Move Pipeline funnel earlier" }).click();
  await expect(page.locator("[data-widget]").first()).toHaveAttribute("data-widget", "funnel");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(page.locator("[data-widget]").first()).toHaveAttribute("data-widget", "funnel");
  await expect(page.locator('[data-widget="revenue"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Customize dashboard" }).click();
  await page.getByRole("button", { name: "Show Revenue trend" }).click();
  await expect(page.locator('[data-widget="revenue"]')).toBeVisible();
  await page.getByRole("button", { name: "Reset layout" }).click();
  await expect(page.locator("[data-widget]").first()).toHaveAttribute("data-widget", "metrics");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Customize dashboard" }).click();
  const drag = page.getByRole("button", { name: "Drag Pipeline funnel" });
  const target = page.getByRole("button", { name: "Drag Revenue trend" });
  await drag.scrollIntoViewIfNeeded();
  const from = (await drag.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator("[data-widget]").nth(1)).toHaveAttribute("data-widget", "revenue");
  await page.screenshot({ path: testInfo.outputPath("dashboard-customization.png") });
  await page.getByRole("button", { name: "Reset layout" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Search commands" });
  await search.fill("Aarav Mehta");
  const contact = page
    .getByRole("group", { name: "Contacts" })
    .getByRole("option", { name: /Aarav Mehta/ });
  await expect(contact).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Leads" }).getByRole("option", { name: /Aarav Mehta/ }),
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("search.png") });
  await contact.click();
  await expect(page).toHaveURL(/\/contacts\?record=/);
  await expect(page.getByText("1 contacts", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Show all contacts" }).click();
  await expect(page.getByText("200 contacts", { exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  await search.fill("Cedar Studio");
  await page
    .getByRole("group", { name: "Companies" })
    .getByRole("option", { name: /Cedar Studio/ })
    .click();
  await expect(page).toHaveURL(/\/companies\?record=/);
  await expect(page.getByText("1 companies", { exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  await search.fill("milestones for Website redesign");
  await page.getByRole("group", { name: "Notes" }).getByRole("option").first().click();
  await expect(page).toHaveURL(/\/leads\/.*\?note=.*#note-/);
  const noteId = new URL(page.url()).hash.slice(1);
  await expect(page.locator('[id="' + noteId + '"]')).toBeVisible();
  await page.keyboard.press("Control+k");
  await search.fill("Leads");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/leads$/);
  await page.getByRole("button", { name: "Customize columns" }).click();
  const settings = page.getByRole("dialog", { name: "Customize lead columns" });
  await settings.getByRole("checkbox", { name: "Show Source column" }).uncheck();
  await settings.getByRole("button", { name: "Pin Contact column" }).click();
  await settings.getByRole("button", { name: "Done" }).click();
  const resize = page.getByRole("separator", { name: "Resize Contact column" });
  const oldWidth = Number(await resize.getAttribute("aria-valuenow"));
  await resize.focus();
  await resize.press("ArrowRight");
  await expect(resize).toHaveAttribute("aria-valuenow", String(oldWidth + 12));
  await page.reload();
  await expect(page.getByRole("columnheader", { name: "Source", exact: true })).toHaveCount(0);
  await expect(resize).toHaveAttribute("aria-valuenow", String(oldWidth + 12));
  await expect(page.locator("th.lead-pin-cell").filter({ hasText: "Contact" })).toBeVisible();
  await page.locator("tbody tr").first().getByRole("cell").nth(1).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Preview record" }).click();
  await expect(page.getByRole("dialog", { name: "Lead details" })).toBeVisible();
  await page.getByRole("button", { name: "Close details" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: testInfo.outputPath("mobile-grid.png") });
  await page.request.delete("/api/demo");
});
