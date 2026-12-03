/* Capture authentic screenshots from a disposable demo session.
 * Usage: PORTFOLIO_BASE_URL=http://localhost:3000 node scripts/capture-portfolio.mjs
 * Never run with a signed-in personal session. The demo session is revoked at exit.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const base = process.env.PORTFOLIO_BASE_URL || "http://localhost:3000";
const out = resolve(process.env.PORTFOLIO_OUTPUT || "public/portfolio");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
    : {}),
  args: process.env.PLAYWRIGHT_SINGLE_PROCESS === "1" ? ["--no-zygote", "--single-process"] : [],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  colorScheme: "light",
  extraHTTPHeaders: { "x-real-ip": "192.0.2.99" },
  serviceWorkers: "block",
});
const page = await context.newPage();
page.on("pageerror", (error) => console.error("Page error:", error.message));
async function take(name) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  await page.screenshot({
    path: resolve(out, name + ".jpg"),
    type: "jpeg",
    quality: 88,
    animations: "disabled",
  });
  console.log("Captured", name);
}
try {
  await page.goto(base + "/login");
  await take("01-login");
  await page.getByRole("button", { name: "Try Demo" }).click();
  await page.waitForURL("**/dashboard", { timeout: 60000 });
  await page.getByRole("heading", { name: "Pipeline funnel" }).waitFor();
  await take("02-dashboard");
  await page.goto(base + "/leads");
  await page.getByText("150 leads", { exact: true }).waitFor();
  await take("03-leads");
  await page.getByRole("button", { name: "Save current view" }).click();
  await page.getByRole("textbox", { name: "View name" }).fill("My sales workspace");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("link", { name: "My sales workspace" }).waitFor();
  await take("04-views");
  await page.locator("tbody tr").first().getByRole("button").first().click();
  await page.getByRole("heading", { name: "Timeline", exact: true }).waitFor();
  await take("05-record-preview");
  await page.getByRole("link", { name: "Full record" }).click();
  await page.getByRole("heading", { name: "Record timeline" }).waitFor();
  await take("06-record");
  await page.goto(base + "/board");
  await page.getByRole("heading", { name: "Sales pipeline" }).waitFor();
  await take("07-pipeline");
  await page.goto(base + "/contacts");
  await page.getByText("200 contacts", { exact: true }).waitFor();
  await take("08-contacts");
  await page.goto(base + "/companies");
  await page.getByText("50 companies", { exact: true }).waitFor();
  await take("09-companies");
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await page.goto(base + "/dashboard");
  await page.getByRole("heading", { name: "Pipeline funnel" }).waitFor();
  await take("10-dark-dashboard");
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog", { name: "Command menu" }).waitFor();
  await take("11-command-menu");
  await page.keyboard.press("Escape");
  await page.goto(base + "/team");
  await page.getByRole("heading", { name: "Team members (4)" }).waitFor();
  await take("12-team");
} finally {
  await context.request.delete(base + "/api/demo").catch(() => {});
  await context.close();
  await browser.close();
}
