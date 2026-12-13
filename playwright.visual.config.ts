import { defineConfig, devices } from "@playwright/test";

import e2e from "./playwright.config.ts";
import { ORIGIN } from "./e2e/support/origin.ts";

/**
 * Visual checks (ADR 0033, spec "Testing"): screenshots compared with
 * baselines in e2e/visual/__screenshots__, plus axe and overflow checks.
 * Run them with `pnpm visual` (scripts/visual.sh), never directly: the
 * browsers run in the pinned Playwright container, reached through
 * NETRICS_VISUAL_WS_ENDPOINT, so every machine and CI renders the same
 * pixels. The test runner and the servers stay on the host; the container
 * reaches them through Playwright's own tunnel (`exposeNetwork`), so it
 * needs no host networking on macOS or Linux.
 *
 * The servers are the e2e journeys' API and web app (playwright.config.ts),
 * built (`pnpm build`) and always started fresh: a reused `pnpm dev` would
 * add its dev overlay to the screenshots. scripts/visual.sh moves them to
 * their own ports so they do not meet a running dev server or e2e run.
 */
const wsEndpoint = process.env.NETRICS_VISUAL_WS_ENDPOINT;
if (!wsEndpoint) {
  throw new Error(
    "Visual checks run their browsers in the pinned Playwright container: use `pnpm visual` or `pnpm visual:update` (scripts/visual.sh).",
  );
}

/**
 * CI splits the checks in two suites that each get their own shards
 * (NETRICS_VISUAL_SUITE): `gallery` is the gallery spec, the long pole
 * (three whole-page tests per variant, 48 per engine), `pages` is every
 * other spec, so a new spec is run without a change in CI. Unset (a local
 * run) is everything.
 */
const GALLERY_SPEC = "**/gallery.visual.spec.ts";
const suite = process.env.NETRICS_VISUAL_SUITE;
if (suite && suite !== "gallery" && suite !== "pages") {
  throw new Error(
    `NETRICS_VISUAL_SUITE is "gallery" or "pages", not "${suite}".`,
  );
}
const ignored = (...specs: string[]) => [
  ...(suite === "pages" ? [GALLERY_SPEC] : []),
  ...specs,
];

const servers = [e2e.webServer ?? []].flat();

export default defineConfig({
  testDir: "e2e/visual",
  testMatch: suite === "gallery" ? GALLERY_SPEC : "**/*.visual.spec.ts",
  // Refuses a browser outside the pinned container (global-setup.ts).
  globalSetup: "./e2e/visual/global-setup.ts",
  workers: Number(process.env.NETRICS_VISUAL_WORKERS ?? 4),
  // Every test is one variant (size, language, theme) that seeds and opens
  // its own page, so tests may run in parallel inside a file. Without this
  // a file is one unit: the gallery alone took 12 to 26 minutes on one
  // worker, whatever the shards and workers, and `--shard` could not split it.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // Baselines are written only by `pnpm visual:update`; a missing one fails.
  updateSnapshots: "none",
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report/visual" }],
  ],
  outputDir: "test-results/visual",
  timeout: 120_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      // The file name says browser, size, language and theme:
      // tokens-phone-en-light-webkit.png. No platform: one container.
      pathTemplate:
        "{testDir}/__screenshots__/{testFileBaseName}/{arg}-{projectName}{ext}",
    },
  },
  use: {
    baseURL: ORIGIN,
    connectOptions: { wsEndpoint, exposeNetwork: "<loopback>" },
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "light",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: ignored(),
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      // The dashboard surfaces' safety net is a Chromium check.
      testIgnore: ignored("**/tv-safety.visual.spec.ts"),
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
      testIgnore: ignored("**/tv-safety.visual.spec.ts"),
    },
  ],
  // The API and the web app; not the custom API fixture, which no visual
  // check reads.
  webServer: servers
    .filter((server) => !server.command.includes("custom-api-fixture"))
    .map((server) => ({
      ...server,
      reuseExistingServer: false,
    })),
});
