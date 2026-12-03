import { test, expect } from "@playwright/test";
// Use a distinct synthetic client for the shared CI demo quota.
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.83" } });
test("mobile shortcuts and install controls preserve workspace access", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
  const nav = page.getByRole("navigation", { name: "Mobile quick actions" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Mobile Home" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await nav.getByRole("link", { name: "Mobile Add" }).click();
  await expect(page).toHaveURL(/\/leads\/new$/);
  await expect(page.getByRole("button", { name: "Create lead" })).toBeVisible();
  await nav.getByRole("link", { name: "Mobile Tasks" }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await nav.getByRole("button", { name: "Mobile more" }).click();
  await page.getByRole("link", { name: "Mobile app", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Install LeadLoop" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enable reminders" })).toBeDisabled();
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBeLessThanOrEqual(1);
  }
  await expect(nav).toBeHidden();
  await page.request.delete("/api/demo");
});
test("production service worker caches public shell only and recovers offline", async ({
  page,
  context,
}) => {
  // Run the offline assertions against the compiled production app (registration is disabled in dev).
  test.skip(process.env.PLAYWRIGHT_PWA_PRODUCTION !== "1", "Requires the production build");
  await page.goto("/login");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
  const entries = await page.evaluate(async () => {
    const cache = await caches.open("leadloop-public-shell-v1");
    return (await cache.keys()).map((r) => new URL(r.url).pathname).sort();
  });
  expect(entries).toEqual([
    "/pwa/apple-touch-icon.png",
    "/pwa/icon-192.png",
    "/pwa/icon-512.png",
    "/pwa/offline.html",
  ]);
  await context.setOffline(true);
  await page.goto("/leads");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByText("customer records and account data", { exact: false })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "All leads", exact: true })).toBeVisible();
  await page.request.delete("/api/demo");
});
