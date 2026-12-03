import { expect, test } from "@playwright/test";
import { dayInZone, shiftDay, wallTimeToUtc } from "../../src/lib/calendar";
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.147" } });
test("personal notifications and calendar follow-ups work end to end", async ({
  page,
}, testInfo) => {
  test.setTimeout(120000);
  expect((await page.request.get("/api/v1/notifications")).status()).toBe(401);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60000 });
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  const inbox = page.getByRole("dialog", { name: "Notification center" });
  await expect(inbox).toBeVisible();
  await expect(inbox.getByRole("button", { name: "Mark all read" })).toBeEnabled({
    timeout: 15000,
  });
  await expect(inbox.locator(".notification-row").first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("inbox.png") });
  await inbox.getByRole("button", { name: "Mark all read" }).click();
  await expect(inbox.getByText("0 unread · Your follow-ups", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(inbox.getByText("0 unread · Your follow-ups", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await inbox
    .getByRole("button", { name: /Mark unread:/ })
    .first()
    .click();
  await expect(inbox.getByText("1 unread · Your follow-ups", { exact: true })).toBeVisible();
  await inbox.getByRole("button", { name: "Unread", exact: true }).click();
  await expect(inbox.locator(".notification-row")).toHaveCount(1);
  await inbox.locator(".notification-link").first().click();
  const details = page.getByRole("dialog", { name: "Follow-up details" });
  await expect(details).toBeVisible({ timeout: 15000 });
  await expect(details.getByLabel("Due date and time")).toBeVisible();
  await details.getByRole("button", { name: "Close follow-up details" }).click();
  await expect(details).not.toBeVisible();
  await expect(page).not.toHaveURL(/[?&]task=/);
  const today = dayInZone(new Date(), "Asia/Kolkata");
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("date=" + today));
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Week", exact: true }).click();
  await expect(page.locator(".calendar-grid-week")).toBeVisible();
  await page.getByRole("button", { name: "New follow-up", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "New follow-up" });
  await editor.getByLabel("Linked lead").fill("Aarav Mehta");
  await editor.getByRole("button", { name: /Website redesign/ }).click();
  await editor.getByLabel("Task title").fill("Phase 17 test conversation");
  await editor.getByLabel("Due date and time").fill(today + "T10:15");
  await editor.getByRole("button", { name: "Create follow-up" }).click();
  await expect(editor).not.toBeVisible();
  const agenda = page.getByRole("region", { name: "Selected day agenda" });
  await expect(agenda.getByRole("button", { name: /Phase 17 test conversation/ })).toBeVisible({
    timeout: 15000,
  });
  await agenda.getByRole("button", { name: /Phase 17 test conversation/ }).click();
  const targetDay = shiftDay(today, 10);
  await details.getByLabel("Due date and time").fill(targetDay + "T14:30");
  await details.getByRole("button", { name: "Reschedule", exact: true }).click();
  await expect(details).not.toBeVisible();
  await expect(page).toHaveURL(new RegExp("date=" + targetDay));
  await expect(agenda.getByRole("button", { name: /Phase 17 test conversation/ })).toBeVisible();
  const tasks = await (await page.request.get("/api/v1/tasks")).json();
  expect(
    tasks.data.find((item: { title: string }) => item.title === "Phase 17 test conversation").dueAt,
  ).toBe(wallTimeToUtc(targetDay + "T14:30", "Asia/Kolkata"));
  await agenda.getByRole("button", { name: /Phase 17 test conversation/ }).click();
  await details.getByRole("button", { name: "Complete task" }).click();
  await expect(
    agenda.getByRole("button", { name: /Phase 17 test conversation.*Completed/ }),
  ).toBeVisible({ timeout: 15000 });
  await page.getByRole("link", { name: "Month", exact: true }).click();
  await expect(page.locator(".calendar-grid-month")).toBeVisible();
  await page.getByRole("heading", { name: "Calendar", exact: true }).hover();
  await expect(page.getByRole("link", { name: "Month", exact: true })).toHaveCSS(
    "background-image",
    /linear-gradient/,
  );
  await page.screenshot({ path: testInfo.outputPath("month.png") });
  await page.getByRole("link", { name: "Agenda", exact: true }).click();
  await expect(page.getByRole("region", { name: "Calendar agenda" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("link", { name: "Week", exact: true })).toHaveCSS(
    "background-color",
    "rgb(24, 35, 45)",
  );
  await expect(page.getByRole("link", { name: "Week", exact: true })).toHaveCSS(
    "color",
    "rgb(233, 242, 246)",
  );
  await page.screenshot({ path: testInfo.outputPath("mobile-agenda.png") });
  await page.request.delete("/api/demo");
});
