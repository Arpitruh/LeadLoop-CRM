import { expect, test } from "@playwright/test";

// Exercise real UI state with deterministic network responses. The existing
// demo-session and workspace browser tests cover the real database-backed flow.
test.use({ serviceWorkers: "block" });

function gate() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

test("the branded splash follows a pending demo request and disappears on navigation", async ({
  page,
}) => {
  const response = gate();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.route("**/api/demo", async (route) => {
    await response.pending;
    await route.fulfill({ status: 201, json: { data: { ready: true } } });
  });
  await page.route("**/dashboard", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Demo dashboard</h1>" }),
  );
  try {
    await page.goto("/login");
    await page.getByRole("button", { name: "Try Demo" }).click();
    const splash = page.getByRole("status", { name: "Preparing your demo workspace…" });
    await expect(splash).toBeVisible();
    await expect(splash.locator(".login-splash-wordmark")).toHaveText("LeadLoop.");
    await expect(page.locator("main.auth-form-page")).toHaveAttribute("inert", "");
    await expect(splash.locator(".login-splash-orbit")).toHaveCSS("animation-name", "splash-orbit");
    await expect(splash).toHaveCSS("position", "fixed");
    await expect(splash).toHaveCSS("background-color", "rgb(16, 28, 37)");
    await page.setViewportSize({ width: 375, height: 812 });
    const box = await splash.boundingBox();
    expect(box).toEqual({ x: 0, y: 0, width: 375, height: 812 });

    response.release();
    await expect(page.getByRole("heading", { name: "Demo dashboard" })).toBeVisible();
    await expect(splash).toHaveCount(0);
  } finally {
    response.release();
  }
});

test("the reduced-motion splash clears on demo failure and leaves the form usable", async ({
  page,
}) => {
  const response = gate();
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/api/demo", async (route) => {
    await response.pending;
    await route.fulfill({
      status: 503,
      json: { error: { message: "Demo temporarily unavailable" } },
    });
  });
  try {
    await page.goto("/login");
    await page.getByRole("button", { name: "Try Demo" }).click();
    const splash = page.getByRole("status", { name: "Preparing your demo workspace…" });
    await expect(splash).toBeVisible();
    await expect(splash.locator(".login-splash-orbit")).toHaveCSS("animation-name", "none");
    await expect(splash).toHaveCSS("background-color", "rgb(245, 251, 249)");
    response.release();
    await expect(
      page.getByRole("alert").filter({ hasText: "Demo temporarily unavailable" }),
    ).toBeVisible();
    await expect(splash).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Try Demo" })).toBeEnabled();
    await expect(page.getByLabel("Email address")).toBeEditable();
  } finally {
    response.release();
  }
});

test("sign-in shows a branded loader, reports failure, and then navigates after success", async ({
  page,
}) => {
  test.setTimeout(90000);
  const first = gate();
  const second = gate();
  const navigation = gate();
  let signIns = 0;
  await page.route("**/api/auth/sign-in/email", async (route) => {
    signIns++;
    if (signIns === 1) {
      await first.pending;
      await route.fulfill({
        status: 401,
        json: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
      });
    } else {
      await second.pending;
      await route.fulfill({
        status: 200,
        json: {
          token: "test-session",
          user: { id: "test-user", name: "Test User", email: "demo@example.test" },
        },
      });
    }
  });
  await page.route("**/api/demo", (route) =>
    route.fulfill({ status: 200, json: { data: { signedOut: true } } }),
  );
  // Use an uncached public route to exercise the App Router transition
  // without inventing an authenticated server session.
  await page.route("**/reset-password**", async (route) => {
    await navigation.pending;
    await route.continue();
  });

  try {
    await page.goto("/login?next=%2Freset-password");
    await page.getByLabel("Email address").fill("demo@example.test");
    await page.getByLabel("Password", { exact: true }).fill("example-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    const signingIn = page.getByRole("status", { name: "Signing in securely…" });
    await expect(signingIn).toBeVisible();
    first.release();
    await expect(
      page.getByRole("alert").filter({ hasText: "Invalid email or password" }),
    ).toBeVisible();
    await expect(signingIn).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();

    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(signingIn).toBeVisible();
    second.release();
    const opening = page.getByRole("status", { name: "Opening your workspace…" });
    await expect(opening).toBeVisible();
    navigation.release();
    await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
    await expect(page.locator(".login-splash")).toHaveCount(0);
    expect(signIns).toBe(2);
  } finally {
    first.release();
    second.release();
    navigation.release();
  }
});
