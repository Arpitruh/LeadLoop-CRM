import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    baseURL: "http://localhost:3000",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? {
          executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
          args:
            process.env.PLAYWRIGHT_SINGLE_PROCESS === "1"
              ? ["--no-zygote", "--single-process"]
              : [],
        }
      : undefined,
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1",
    port: 3000,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
