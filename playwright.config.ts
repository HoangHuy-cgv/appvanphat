import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.VERIFY_BASE_URL ?? "http://localhost:5173";
const port = new URL(baseURL).port || "local";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: `.audit/playwright/${port}`,
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    baseURL,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: process.env.CI ? "only-on-failure" : "off",
  },
  projects: [
    {
      name: "mobile-390",
      testMatch: /mobile-smoke\.spec\.ts/,
      use: { viewport: { width: 390, height: 844 }, isMobile: true },
    },
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1920, height: 1080 },
      },
    },
  ],
});
