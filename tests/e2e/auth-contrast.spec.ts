import { expect, test, type Locator } from "@playwright/test";

const parseColor = (color: string) => {
  const hex = color.startsWith("#")
    ? color
        .slice(1)
        .match(/.{2}/g)
        ?.map((channel) => parseInt(channel, 16))
    : null;
  const rgb =
    hex ??
    color
      .match(/[\d.]+/g)
      ?.slice(0, 3)
      .map(Number);
  if (!rgb || rgb.length !== 3) throw new Error(`Unsupported color: ${color}`);
  return rgb;
};
function luminance(color: string) {
  return parseColor(color)
    .map((channel) => channel / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(foreground: string, background: string) {
  const colors = [luminance(foreground), luminance(background)];
  return (Math.max(...colors) + 0.05) / (Math.min(...colors) + 0.05);
}
async function checkContrast(locator: Locator, backgrounds: string[], pseudo?: string) {
  await expect(locator).toBeVisible();
  const { color, opacity } = await locator.evaluate((el, pseudo) => {
    const styles = getComputedStyle(el, pseudo);
    return { color: styles.color, opacity: Number(styles.opacity) };
  }, pseudo);
  expect(opacity, `Text should not be dimmed: ${locator}`).toBe(1);
  for (const background of backgrounds) {
    expect(
      contrast(color, background),
      `${locator}: ${color} on ${background}`,
    ).toBeGreaterThanOrEqual(4.5);
  }
}
async function background(locator: Locator) {
  return locator.evaluate((el) => getComputedStyle(el).backgroundColor);
}

for (const theme of ["light", "dark"] as const) {
  test(`auth screens have readable text in ${theme} mode`, async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const path of ["/login", "/signup", "/forgot-password", "/reset-password"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const hero = page.locator(".auth-hero");
      const pane = page.locator(".auth-form-pane");
      const heroBg = await background(hero);
      for (const selector of [
        "a",
        ".auth-hero-title",
        ".auth-hero-accent",
        ".auth-hero-copy",
        ".auth-hero-footer",
      ]) {
        await checkContrast(hero.locator(selector), [heroBg]);
      }
      const heroBadge = hero.locator(".auth-hero-badge");
      await checkContrast(heroBadge, [await background(heroBadge)]);

      // Both ends of the actual gradient are checked, including its brightest
      // background in dark mode and most saturated backdrop in light mode.
      const paneBackgrounds = await pane.evaluate((el) => {
        const style = getComputedStyle(el);
        return [
          style.getPropertyValue("--auth-background"),
          style.getPropertyValue("--auth-glow"),
        ].map((color) => color.trim());
      });
      for (const selector of ["h1", "p.muted", "label", ".auth-link"]) {
        const targets = pane.locator(selector);
        for (const target of await targets.all()) {
          if (await target.isVisible()) {
            await checkContrast(
              target,
              (await target.locator("..").evaluate((el) => el.closest(".auth-demo") !== null))
                ? [await background(pane.locator(".auth-demo"))]
                : paneBackgrounds,
            );
          }
        }
      }
      const badge = pane.locator(".auth-badge");
      await checkContrast(badge, [await background(badge)]);
      for (const input of await pane.locator("input").all()) {
        const inputBg = await background(input);
        await checkContrast(input, [inputBg]);
        await checkContrast(input, [inputBg], "::placeholder");
      }
      const submit = pane.locator(".btn-primary");
      const gradientColors = await submit.evaluate(
        (el) => getComputedStyle(el).backgroundImage.match(/rgb\([^)]+\)/g) ?? [],
      );
      expect(gradientColors.length).toBe(2);
      await checkContrast(submit, gradientColors);
      if (path === "/login") {
        const demo = pane.locator(".auth-demo");
        await checkContrast(demo.locator("h2"), [await background(demo)]);
        const demoButton = demo.getByRole("button", { name: "Try Demo" });
        await checkContrast(demoButton, [await background(demoButton)]);
        const resend = pane.getByRole("button", { name: "Resend verification email" });
        await expect(resend).toBeDisabled();
        await checkContrast(resend, paneBackgrounds);
        await page.getByLabel("Email address").fill("sample@example.com");
        await expect(resend).toBeEnabled();
        await checkContrast(resend, paneBackgrounds);
      }
    }
    for (const width of [320, 390, 1024]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto("/login");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      const mobileBrand = page.locator(".auth-form-pane a.heading");
      if (width < 1024) {
        const backgrounds = await page.locator(".auth-form-pane").evaluate((el) => {
          const style = getComputedStyle(el);
          return [
            style.getPropertyValue("--auth-background"),
            style.getPropertyValue("--auth-glow"),
          ].map((color) => color.trim());
        });
        await checkContrast(mobileBrand, backgrounds);
      } else {
        await expect(page.locator(".auth-hero")).toBeVisible();
      }
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Try Demo" })).toBeVisible();
    }
  });
}
