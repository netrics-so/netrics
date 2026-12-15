import { defineConfig, devices } from "@playwright/test";

import { apiServer } from "./playwright.config.ts";
import { ORIGIN } from "./e2e/support/origin.ts";

/**
 * One journey per area (Build, Data, Admin) against `next dev` (#1241):
 * crashes that exist only in development mode (#1227). Run it through
 * `pnpm web:dev-journeys` (apps/web/scripts/dev-journeys.ts), which starts
 * `next dev` on the journeys' web port, kills it afterwards and fails on
 * a server error in its output too. This config starts the built API
 * only, as `pnpm e2e` does (same database, seed and sign-in).
 *
 * English only, one journey per worker: the first request of a route
 * compiles it, so the timeouts allow for that.
 */
export default defineConfig({
  testDir: "e2e/dev-mode",
  testMatch: "**/*.dev.spec.ts",
  workers: 3,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  timeout: 300_000,
  expect: { timeout: 60_000 },
  use: {
    baseURL: ORIGIN,
    navigationTimeout: 120_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "en", use: { ...devices["Desktop Chrome"], locale: "en-US" } },
  ],
  webServer: [apiServer],
});
