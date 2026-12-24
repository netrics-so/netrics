import { defineConfig, devices } from "@playwright/test";

import e2e from "./playwright.config.ts";
import { ORIGIN } from "./e2e/support/origin.ts";
import { MAIL_ENV, TERMS_ENV, mailSinkServer } from "./e2e/support/stack.ts";
import { suiteSpecs } from "./e2e/visual/suite.ts";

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
 * CI splits the checks in suites that each get their own shards
 * (NETRICS_VISUAL_SUITE: `gallery`, `build`, `admin`, `studio` or `pages`;
 * e2e/visual/suite.ts).
 * Unset (a local run) is every suite of the default stack; scripts/visual.sh
 * runs `admin` after it.
 */
const suite = suiteSpecs(process.env.NETRICS_VISUAL_SUITE);
/**
 * The `admin` suite's own stack: the API sends mail to the sink
 * (e2e/support/mail-sink.ts) and names invented terms (e2e/support/stack.ts),
 * so the entry pages show what an installation with mail and terms shows
 * and the address confirmation's gate is on (admin-seed.ts confirms the
 * accounts whose states need a workspace). One state reads a mail: the
 * new-password page opened from the mailed reset link, which leads
 * through the web origin as in a real installation (BETTER_AUTH_URL, as
 * the `mail` journeys' stack sets it). Every other suite keeps the
 * default stack.
 */
const mailStack = process.env.NETRICS_VISUAL_SUITE === "admin";

const ignored = (...specs: string[]) => [...suite.testIgnore, ...specs];

const servers = [e2e.webServer ?? []].flat();

export default defineConfig({
  testDir: "e2e/visual",
  testMatch: suite.testMatch,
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
  // check reads. The API runs without exchange rates. The `admin` suite
  // adds the sink and the API's mail and terms settings. The web app turns
  // on the Studio canvas harness (NETRICS_VISUAL_HARNESS).
  webServer: [
    ...(mailStack ? [mailSinkServer()] : []),
    ...servers
      .filter((server) => !server.command.includes("custom-api-fixture"))
      .map((server) => {
        const api = server.command.includes("apps/server/dist");
        return {
          ...server,
          reuseExistingServer: false,
          ...(api
            ? {
                env: {
                  ...server.env,
                  // No exchange rates, as in CI (ci.yml): a local run
                  // fetches nothing from the ECB and pictures what CI
                  // pictures (Settings' Currency is its one line). A run
                  // that wants them sets NETRICS_EXCHANGE_RATES=ecb.
                  NETRICS_EXCHANGE_RATES:
                    process.env.NETRICS_EXCHANGE_RATES ?? "off",
                  ...(mailStack
                    ? { ...MAIL_ENV, ...TERMS_ENV, BETTER_AUTH_URL: ORIGIN }
                    : {}),
                },
              }
            : {
                // Every server but the API (today only the web app): the
                // Studio canvas harness exists only here
                // (/gallery/studio-canvas, read at request time); the
                // hosted service and self-hosters never set it.
                env: { ...server.env, NETRICS_VISUAL_HARNESS: "on" },
              }),
        };
      }),
  ],
});
