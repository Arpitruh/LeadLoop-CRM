import { expect, test } from "@playwright/test";

test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.84" } });

test("glass dropdowns preserve filters, keyboard access and mobile positioning", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60000 });
  await page.getByRole("link", { name: "Leads", exact: true }).click();

  const stage = page.getByRole("combobox", { name: "Stage", exact: true });
  await expect(stage).toContainText("All stages");
  await stage.press("Enter");
  const menu = page.getByRole("listbox");
  await expect(menu).toBeVisible();
  await expect(menu).toHaveClass(/glass-menu/);
  expect(await menu.evaluate((e) => getComputedStyle(e).backdropFilter)).toContain("blur(");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(stage).toBeFocused();

  await stage.click();
  await menu.getByRole("option", { name: "NEW", exact: true }).click();
  await expect(stage).toContainText("NEW");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page).toHaveURL(/stage=NEW/);
  await expect(page.getByText("45 leads", { exact: true })).toBeVisible();

  await stage.click();
  await menu.getByRole("option", { name: "All stages", exact: true }).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.getByText("150 leads", { exact: true })).toBeVisible();

  // The inline stage menu still performs the original CRM stage update.
  const inline = page.getByRole("combobox", { name: "Stage for Aarav Mehta", exact: true });
  await inline.click();
  await menu.getByRole("option", { name: "Contacted", exact: true }).click();
  await expect(inline).toContainText("Contacted");

  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.setViewportSize({ width: 375, height: 812 });
  await stage.click();
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(376);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Toggle color theme" }).click();

  await page.request.delete("/api/demo");
});
