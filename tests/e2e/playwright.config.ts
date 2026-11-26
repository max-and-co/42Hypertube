import { defineConfig, devices } from "@playwright/test";

// Run inside the QA compose network (tests/run.sh). The browser talks to
// http://localhost:18080, forwarded to nginx by global-setup: the same origin
// a person uses, and a secure context like the defence's localhost:8080.
const out = process.env.OUT || "test-results";
const mobile = { viewport: { width: 390, height: 844 } };

export default defineConfig({
  testDir: "./specs",
  globalSetup: "./global-setup.ts",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 2,
  fullyParallel: false,
  reporter: [["list"], ["junit", { outputFile: `${out}/e2e-junit.xml` }], ["json", { outputFile: `${out}/e2e-results.json` }]],
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:18080",
    // OAuth providers are local stubs with a QA certificate.
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  outputDir: `${out}/e2e-artifacts`,
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "chromium-mobile", use: { ...devices["Desktop Chrome"], ...mobile, isMobile: true, hasTouch: true } },
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"] } },
    { name: "firefox-mobile", use: { ...devices["Desktop Firefox"], ...mobile } },
  ],
});
