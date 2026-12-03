import { expect, test } from "@playwright/test";
// Use a distinct synthetic client for the shared CI demo quota.
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.81" } });

test("demo showcases custom pipeline and fields without settings writes", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
  await page.getByRole("link", { name: "Pipeline", exact: true }).click();
  await page.getByRole("link", { name: "Partnerships", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Discovery", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Signed", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "New lead", exact: true }).click();
  await expect(page.getByRole("main").getByLabel("Pipeline", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Priority", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Client segment", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Custom fields", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New field", exact: true })).toHaveCount(0);
  const response = await page.request.post("/api/v1/configuration", {
    data: { kind: "field", value: { entity: "LEAD", type: "TEXT", label: "Blocked" } },
  });
  expect(response.status()).toBe(403);
  await page.getByRole("button", { name: "Log out", exact: true }).click();
});
