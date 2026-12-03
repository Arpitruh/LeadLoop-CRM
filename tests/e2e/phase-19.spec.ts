import { expect, test } from "@playwright/test";
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.150" } });
test("visual workflows support read-only simulation, ordered actions and history on mobile", async ({
  page,
}) => {
  test.setTimeout(120000);
  expect((await page.request.get("/api/v1/automations")).status()).toBe(401);
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
  await page.getByRole("link", { name: "Automations", exact: true }).click();
  await expect(page.getByText("New lead follow-up (sample)", { exact: true })).toBeVisible();
  const before = (await (await page.request.get("/api/v1/automations")).json()).data;
  await page.getByRole("button", { name: /New lead onboarding/ }).click();
  await expect(page.getByRole("region", { name: /Action step/ })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Create rule" })).toBeDisabled();
  await page.getByRole("button", { name: "Test workflow", exact: true }).click();
  await expect(page.getByText("Conditions matched — would queue")).toBeVisible();
  await expect(page.locator(".workflow-preview-result li").first()).toHaveText(
    "Assign least-loaded teammate",
  );
  await page.getByRole("button", { name: "Move step 2 up" }).click();
  await expect(page.getByText("Conditions matched — would queue")).toHaveCount(0);
  await page.getByRole("button", { name: "Test workflow", exact: true }).click();
  await expect(page.locator(".workflow-preview-result li").first()).toHaveText("Create follow-up");
  await page.getByRole("button", { name: "Add action" }).click();
  await expect(page.getByRole("region", { name: /Action step/ })).toHaveCount(4);
  await page.getByRole("button", { name: "Remove step 4" }).click();
  await expect(page.getByRole("region", { name: /Action step/ })).toHaveCount(3);
  await page.getByRole("spinbutton", { name: /Minimum lead value/ }).fill("20000000");
  await page.getByRole("button", { name: "Test workflow", exact: true }).click();
  await expect(page.getByText("Conditions did not match")).toBeVisible();
  const after = (await (await page.request.get("/api/v1/automations")).json()).data;
  expect(after.rules).toEqual(before.rules);
  expect(after.counts).toEqual(before.counts);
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
  await page.getByRole("button", { name: "Execution history", exact: true }).click();
  await page.getByRole("combobox", { name: "Execution state" }).click();
  await page.getByRole("listbox").locator('[data-value="FAILED"]').click();
  const failed = page.locator(".workflow-run");
  await expect(failed).toHaveCount(1);
  await failed.locator("summary").click();
  await expect(failed.getByText("Step 2: Sample draft could not be saved.")).toBeVisible();
  await expect(failed.getByRole("button", { name: "Retry failed run" })).toBeDisabled();
  await page.getByRole("button", { name: "Builder", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Rule name" })).toHaveValue("New lead onboarding");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const side = document.querySelector(".desktop-sidebar")!.getBoundingClientRect();
        const main = document.querySelector(".workspace-main")!.getBoundingClientRect();
        return main.left + 1 >= side.right;
      }),
    )
    .toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/phase19-workflows.png", fullPage: true });
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect
    .poll(() =>
      page.evaluate(
        () => getComputedStyle(document.querySelector(".workflow-node")!).backgroundColor,
      ),
    )
    .not.toBe("rgb(255, 255, 255)");
  await page.screenshot({ path: "/tmp/phase19-workflows-dark.png", fullPage: true });
});
