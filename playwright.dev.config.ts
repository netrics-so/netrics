import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

import { ORIGIN } from "./e2e/support/origin.ts";
import { throwawayOwnerUrl } from "./e2e/support/owner-db.ts";

/**
 * One journey per area (Build, Data, Admin) against `next dev` (#1241):
 * crashes that exist only in development mode (#1227). Only through
 * `pnpm web:dev-journeys` (apps/web/scripts/dev-journeys.ts): it checks
 * the database is a throwaway one, starts the built API and next dev on
 * free ports of its own and passes them here (NETRICS_E2E_WEB_PORT,
 * NETRICS_E2E_API_PORT), so this config starts no server and never
 * reuses one. Run directly, it refuses.
 *
 * English only, one journey per worker: the first request of a route
 * compiles it, so the timeouts allow for that.
 */
if (process.env.NETRICS_DEV_JOURNEYS_RUN !== "1")
  throw new Error(
    "Run the development-mode journeys with `pnpm web:dev-journeys`: it starts their own servers on free ports (#1241).",
  );
// The seeds write as the owner of a throwaway database only.
throwawayOwnerUrl();

/*
 * Traces, screenshots and the reports go to this run's own folder, which
 * the runner makes outside the repository (next dev, Turbopack, watches
 * the whole workspace root), prints, keeps on failure and removes on
 * success. results.json lets the runner name the failed journeys.
 */
const output = process.env.NETRICS_DEV_JOURNEYS_RUN_DIR;
if (!output)
  throw new Error("NETRICS_DEV_JOURNEYS_RUN_DIR is set by the runner.");

export default defineConfig({
  testDir: "e2e/dev-mode",
  testMatch: "**/*.dev.spec.ts",
  outputDir: path.join(output, "test-results"),
  workers: 3,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [
    ["list"],
    ["json", { outputFile: path.join(output, "results.json") }],
    ...(process.env.CI
      ? ([
          [
            "html",
            { open: "never", outputFolder: path.join(output, "report") },
          ],
        ] as const)
      : []),
  ],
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
});
