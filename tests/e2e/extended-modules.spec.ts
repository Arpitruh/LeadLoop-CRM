import { expect, test } from "@playwright/test";
// Use a distinct synthetic client for the shared CI demo quota.
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.82" } });
test("demo opens each extended module with fictional records and protected billing", async ({
  page,
}) => {
  // This flow cold-compiles nine modules and validates four viewport widths
  // repeatedly; keep each assertion intact while allowing for CI runner load.
  test.setTimeout(120_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
  await page.getByRole("link", { name: "Automations", exact: true }).click();
  await expect(
    page.getByText("New lead follow-up (sample)", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Create rule" })).toBeDisabled();
  await page.getByRole("link", { name: "Communications", exact: true }).click();
  await expect(page.getByText("Follow-up draft", { exact: false }).first()).toBeVisible();
  await page.locator(".inbox-row").filter({ hasText: "Project brief · sample" }).click();
  const thread = page.getByRole("dialog", { name: "Conversation details" });
  await expect(thread.getByText("Project brief · sample", { exact: true })).toBeVisible();
  await expect(thread.getByText("Re: Project brief · sample", { exact: true })).toBeVisible();
  await expect(
    thread.getByText("Attachment: sample-project-brief.pdf", { exact: false }),
  ).toBeVisible();
  await expect(thread.getByText("Follow-up draft", { exact: false })).toHaveCount(0);
  await thread.getByRole("button", { name: "Close conversation" }).click();
  await page
    .locator(".inbox-row")
    .filter({ hasText: "discovery appointment is confirmed" })
    .click();
  await expect(
    thread.getByText("Template: appointment_confirmation", { exact: false }),
  ).toBeVisible();
  await thread.getByRole("button", { name: "Close conversation" }).click();
  await page.getByLabel("Search conversations").fill("delivery milestone");
  await expect(page.locator(".inbox-row")).toHaveCount(1);
  await expect(page.locator(".inbox-row").first()).toContainText("Re: Project brief · sample");
  const originalViewport = page.viewportSize()!;
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        { message: `Communication hub overflow at ${width}px` },
      )
      .toBeLessThanOrEqual(1);
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole("link", { name: "Revenue", exact: true }).click();
  await expect(page.getByRole("link", { name: "QUOTE-DEMO-001" })).toBeVisible();
  await page.getByRole("link", { name: "Intelligence", exact: true }).click();
  await page.getByRole("button", { name: "Analyze CRM records" }).click();
  await expect(page.getByRole("heading", { name: /matching leads/ })).toBeVisible();
  await page.getByRole("button", { name: "Analyze sales pipeline" }).click();
  await expect(page.getByRole("heading", { name: "Sales forecast" })).toBeVisible();
  await expect(page.getByText("Scored 110 of 110 open leads", { exact: false })).toBeVisible();
  await page.getByLabel("Search scored leads").fill("Website redesign");
  await page
    .getByRole("button", { name: "Review assistant for Website redesign", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Lead assistant: Website redesign" }),
  ).toBeVisible();
  await expect(
    page.getByText("Latest 3 recorded interactions (up to 8): 2 inbound · 1 outbound.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByLabel("Message draft")).toHaveValue(/thank you for getting back/);
  await expect(page.getByRole("button", { name: "Generate AI message" })).toHaveCount(0);
  await page.getByLabel("Message draft").fill("Sample edited draft.");
  await expect(page.getByRole("button", { name: "Copy draft" })).toBeEnabled();
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        { message: `Sales assistant overflow at ${width}px` },
      )
      .toBeLessThanOrEqual(1);
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole("link", { name: "Reports", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Custom report builder" })).toBeVisible();
  await page.getByRole("button", { name: "Run report" }).click();
  await expect(page.getByRole("heading", { name: "Revenue & forecast" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Monthly outcome trend" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download CSV" })).toBeDisabled();
  await page.getByRole("combobox", { name: "Group by", exact: true }).click();
  await page.getByRole("listbox").locator('[data-value="assignee"]').click();
  await expect(page.getByText("Filters changed.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Run report" }).click();
  await expect(page.getByRole("heading", { name: "Team member performance" })).toBeVisible();
  await page.getByRole("combobox", { name: "Lead source", exact: true }).click();
  await page.getByRole("listbox").locator('[data-value="REFERRAL"]').click();
  await page.getByRole("button", { name: "Run report" }).click();
  await expect(page.getByText("Matching leads", { exact: true }).locator("..")).toContainText(
    /[1-9]\d*/,
  );
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        { message: `Custom report overflow at ${width}px` },
      )
      .toBeLessThanOrEqual(1);
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole("link", { name: "Integrations", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Integration marketplace" })).toBeVisible();
  await expect(page.getByText("Zapier · sample connection", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Create webhook endpoint" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Send test" })).toBeDisabled();
  await page.getByRole("button", { name: /Zapier Receive events/ }).click();
  await expect(page.getByText("Setup: Zapier", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Delivery status", exact: true }).click();
  await page.getByRole("listbox").locator('[data-value="FAILED"]').click();
  await expect(page.getByText("Sample receiver unavailable", { exact: true })).toBeVisible();
  await expect(page.getByText("webhook.test", { exact: true })).toHaveCount(0);
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        { message: `Integration marketplace overflow at ${width}px` },
      )
      .toBeLessThanOrEqual(1);
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole("link", { name: "Monitoring", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Enterprise monitoring" })).toBeVisible();
  await expect(
    page.getByText("Observed API requests", { exact: true }).locator(".."),
  ).toContainText("60");
  await expect(page.getByText("Database probe passed", { exact: true })).toBeVisible();
  await page.getByLabel("Server errors only").check();
  await expect(
    page.locator("code").filter({ hasText: /^\/api\/v1\/reports\/custom$/ }),
  ).toBeVisible();
  await expect(page.locator("code").filter({ hasText: /^\/api\/v1\/leads$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Last 7 days" }).click();
  await expect(page.getByRole("button", { name: "Last 7 days" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Refresh health" }).click();
  await expect(page.getByRole("button", { name: "Refresh health" })).toBeEnabled();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        { message: `Monitoring overflow at ${width}px` },
      )
      .toBeLessThanOrEqual(1);
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole("link", { name: "Billing", exact: true }).click();
  await expect(page.getByText("FREE", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upgrade to Pro" })).toBeDisabled();
  await page.getByRole("link", { name: "Audit log", exact: true }).click();
  await expect(page.getByText("DEMO_INITIALIZED")).toBeVisible();
  await page.getByRole("button", { name: "Log out", exact: true }).click();
});
