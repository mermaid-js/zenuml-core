import { defineConfig, devices } from "@playwright/test";
import type { View } from "./tests/fixtures";
import { SVG_VIEW_SPECS, SVG_VIEW_NOT_PORTED } from "./tests/svg-view-scope";

const PORT = Number(process.env.PORT) || 14000;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig<{ view: View }>({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  outputDir: "test-results/",
  reporter: process.env.CI
    ? [
        ["github"],
        ["html", { open: "never", outputFolder: "playwright-report" }],
        // Per-test durations for scripts/e2e-shard-timings.mjs. Lives under
        // outputDir (cleared at start, kept at end), not under the html
        // reporter's folder, which that reporter rewrites.
        ["json", { outputFile: "test-results/report.json" }],
      ]
    : [["html", { outputFolder: "playwright-report" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1200, height: 800 },
        // Force color profile like Cypress config
        launchOptions: {
          args: ["--force-color-profile=srgb"],
        },
      },
    },
    {
      // The editing specs again, on the workbench's editable SVG view. The
      // HTML screenshots do not apply to it; see tests/svg-view-scope.ts.
      name: "svg-view",
      testMatch: SVG_VIEW_SPECS,
      grepInvert: SVG_VIEW_NOT_PORTED,
      ignoreSnapshots: true,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1200, height: 800 },
        launchOptions: {
          args: ["--force-color-profile=srgb"],
        },
        view: "svg",
      },
    },
    // WebKit places SVG text differently under a CSS transform; the text
    // fields of the editable SVG view must still line up there, and keep
    // the focus. Opt-in: CI installs Chromium only. Run with
    // `PW_WEBKIT=1 bunx playwright test --project=webkit` after
    // `bunx playwright install webkit`.
    ...(process.env.PW_WEBKIT
      ? [
          {
            name: "webkit",
            testMatch: /svg-view-(field-scale|focus)\.spec\.ts$/,
            use: {
              ...devices["Desktop Safari"],
              viewport: { width: 1200, height: 800 },
            },
          },
        ]
      : []),
  ],
  webServer: {
    command: `bun run dev -- --port=${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
  },
});
