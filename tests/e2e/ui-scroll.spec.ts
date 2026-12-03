import { expect, test } from "@playwright/test";
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.153" }, reducedMotion: "reduce" });
test("native themed scrollbars, accessible overflow controls and sticky content", async ({
  page,
}, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60000 });
  await page.getByRole("link", { name: "Leads", exact: true }).click();
  const leads = page.getByRole("region", { name: "Leads", exact: true });
  const left = page.getByRole("button", { name: "Scroll Leads left" });
  const right = page.getByRole("button", { name: "Scroll Leads right" });
  await expect(right).toBeEnabled();
  await expect(left).toBeDisabled();
  await expect.poll(() => leads.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  // Keep the pointer off every scrollbar while checking its resting theme colors.
  await page.mouse.move(640, 12);
  const skin = (el: Element) => ({
    width: getComputedStyle(el, "::-webkit-scrollbar").width,
    thumb: getComputedStyle(el, "::-webkit-scrollbar-thumb").backgroundColor,
    track: getComputedStyle(el, "::-webkit-scrollbar-track").backgroundColor,
  });
  expect(await leads.evaluate(skin)).toEqual({
    width: "12px",
    thumb: "rgb(116, 136, 146)",
    track: "rgb(237, 242, 243)",
  });
  expect(await page.locator(".desktop-sidebar .sidebar-nav").evaluate(skin)).toEqual({
    width: "11px",
    thumb: "rgb(116, 136, 146)",
    track: "rgb(237, 242, 243)",
  });
  await right.click();
  await expect.poll(() => leads.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await expect(left).toBeEnabled();
  await left.click();
  await expect.poll(() => leads.evaluate((el) => el.scrollLeft)).toBe(0);
  await leads.focus();
  await page.keyboard.press("PageDown");
  await expect.poll(() => leads.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect
    .poll(() =>
      leads.evaluate((el) =>
        Math.abs(
          el.getBoundingClientRect().top -
            el.querySelector("thead th")!.getBoundingClientRect().top,
        ),
      ),
    )
    .toBeLessThanOrEqual(2);
  await leads.evaluate((el) => el.scrollTo(0, 0));
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.mouse.move(640, 12);
  expect((await leads.evaluate(skin)).thumb).toBe("rgb(129, 148, 160)");
  expect((await page.locator("html").evaluate(skin)).track).toBe("rgb(32, 48, 59)");
  await page.screenshot({ path: testInfo.outputPath("leads-dark.png") });
  // Real native viewport scrolling remains available after a resize.
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBeLessThanOrEqual(1);
  }
  await page.getByRole("link", { name: "Companies", exact: true }).click();
  const companies = page.getByRole("region", { name: "Companies", exact: true });
  await expect(companies).toBeVisible();
  await companies.evaluate((el) => el.scrollTo(0, 300));
  await expect.poll(() => companies.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect
    .poll(() =>
      companies.evaluate((el) =>
        Math.abs(
          el.getBoundingClientRect().top -
            el.querySelector("thead th")!.getBoundingClientRect().top,
        ),
      ),
    )
    .toBeLessThanOrEqual(2);
  await page.getByRole("link", { name: "Pipeline", exact: true }).click();
  const board = page.getByRole("region", { name: "Pipeline board", exact: true });
  await expect(page.getByRole("button", { name: "Scroll Pipeline board right" })).toBeEnabled();
  await page.getByRole("button", { name: "Scroll Pipeline board right" }).click();
  await expect.poll(() => board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await board.evaluate((el) => el.scrollTo(0, 0));
  const first = board.locator(".pipeline-column").first();
  const second = board.locator(".pipeline-column").nth(1);
  const handle = first.getByRole("button", { name: /^Drag / }).first();
  await expect(handle).toBeVisible();
  const title = (await handle.getAttribute("aria-label"))!.slice(5);
  await handle.scrollIntoViewIfNeeded();
  const start = (await handle.boundingBox())!;
  const target = (await second.boundingBox())!;
  const response = page.waitForResponse(
    (r) => r.url().includes("/stage") && r.request().method() === "PATCH",
  );
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 35, start.y + start.height / 2, { steps: 20 });
  await page.mouse.up();
  expect((await response).status()).toBe(200);
  await expect(second.getByRole("button", { name: "Drag " + title, exact: true })).toHaveCount(1);
  await board.evaluate((el) => el.scrollTo(0, 250));
  await expect.poll(() => board.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect
    .poll(() =>
      board.evaluate((el) =>
        Math.abs(
          el.getBoundingClientRect().top -
            el.querySelector(".pipeline-column-header")!.getBoundingClientRect().top,
        ),
      ),
    )
    .toBeLessThanOrEqual(2);
  await board.evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("pipeline-dark.png") });
  // Dropdown menus are the exception to Radix's normally hidden scrollbar.
  await page.getByRole("link", { name: "Automations", exact: true }).click();
  const trigger = page.getByRole("combobox", { name: "Lead to test" });
  await trigger.click();
  const menu = page.getByRole("listbox");
  const menuViewport = menu.locator(".glass-select-viewport");
  await expect(menuViewport).toBeVisible();
  expect(await menuViewport.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(
    await menuViewport.evaluate((el) => getComputedStyle(el, "::-webkit-scrollbar").display),
  ).not.toBe("none");
  await page.mouse.move(16, 12);
  expect((await menuViewport.evaluate(skin)).thumb).toBe("rgb(129, 148, 160)");
  await menuViewport.evaluate((el) => el.scrollTo(0, 1000));
  await expect.poll(() => menuViewport.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  const notifications = page.getByRole("dialog", { name: "Notification center" });
  await expect(notifications.locator(".notification-scroll")).toBeVisible();
  await page.mouse.move(16, 12);
  expect((await notifications.locator(".notification-scroll").evaluate(skin)).thumb).toBe(
    "rgb(129, 148, 160)",
  );
  await page.keyboard.press("Escape");
  await expect(notifications).toBeHidden();
  await page.request.delete("/api/demo");
});
