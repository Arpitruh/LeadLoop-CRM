import { expect, test } from "@playwright/test";
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.148" } });
test("conversation inbox, long replies, drafts and read status", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  expect((await page.request.get("/api/v1/communications/inbox")).status()).toBe(401);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60000 });
  await page.getByRole("link", { name: "Communications", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Communication hub" })).toBeVisible();
  const row = page.locator(".inbox-row").filter({ hasText: "Project brief · sample" });
  await expect(row).toHaveCount(1);
  await expect(row).toHaveClass(/inbox-row-unread/);
  await row.click();
  const dialog = page.getByRole("dialog", { name: "Conversation details" });
  await expect(
    dialog.getByText("Attachment: sample-project-brief.pdf", { exact: false }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Mark loaded read" }).click();
  await expect(dialog.getByRole("button", { name: "Mark unread", exact: true })).toHaveCount(2);
  await dialog.getByRole("button", { name: "Close conversation" }).click();
  await page.getByRole("button", { name: "Unread", exact: true }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await row.click();
  await expect(dialog.getByRole("button", { name: "Mark unread", exact: true })).toHaveCount(2);
  await dialog.getByRole("button", { name: "Reply", exact: true }).click();
  const body = dialog.getByRole("textbox", { name: "Reply message" });
  const long = Array.from(
    { length: 30 },
    (_, i) => `Line ${i + 1}: a detailed project milestone and follow-up response.`,
  ).join("\n");
  await body.fill(long);
  await expect.poll(() => body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(() => body.evaluate((el) => el.scrollTop > 0)).toBe(true);
  await expect(dialog.getByRole("button", { name: "Save draft", exact: true })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("long-reply.png") });
  await dialog.getByRole("button", { name: "Expand composer" }).click();
  await expect(body).toHaveValue(long);
  await dialog.getByRole("button", { name: "Collapse composer" }).click();
  await dialog.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(dialog.getByText("Draft saved.", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Edit draft" }).click();
  await expect(body).toHaveValue(long);
  await body.fill(long + "\nEdited ending.");
  await dialog.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(dialog.getByText("Edited ending.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Close conversation" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Drafts", exact: true }).click();
  await expect(page.locator(".inbox-row").filter({ hasText: "Re: Project brief" })).toBeVisible();
  await page.locator(".inbox-row").filter({ hasText: "Re: Project brief" }).click();
  await expect(dialog.getByText("Edited ending.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Edit draft" }).click();
  await dialog.getByRole("button", { name: "Log reply" }).click();
  await expect(dialog.getByText("Reply logged.", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close conversation" }).click();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Compose message" }).click();
  const compose = page.getByRole("dialog", { name: "Compose message" });
  await expect(compose).toBeVisible();
  await compose.getByRole("combobox", { name: "Channel", exact: true }).click();
  await page.getByRole("option", { name: "CALL", exact: true }).click();
  await expect(compose.getByRole("combobox", { name: "Channel", exact: true })).toContainText(
    "CALL",
  );
  await compose.getByRole("button", { name: "Close composer" }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: testInfo.outputPath("mobile-inbox.png") });
  await page.request.delete("/api/demo");
});
