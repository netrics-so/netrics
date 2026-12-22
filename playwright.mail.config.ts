import { defineConfig, devices } from "@playwright/test";

/**
 * Journeys with mail (`pnpm e2e:mail`, stage 4 of milestone 18, spec
 * "Testing"): the default journeys' servers (playwright.config.ts) with
 * the API sending mail to the sink (e2e/support/mail-sink.ts) on the
 * loopback address, so the address confirmation's gate is on, invitations
 * are mailed and the reset link can be followed; and naming invented
 * terms (TERMS_ENV), so every sign-up shows and needs the terms box. One config of its own,
 * as one config cannot start a different API per project.
 *
 * A client address per test, through the product's own proxy settings:
 * the web server reads it from x-real-ip (NETRICS_CLIENT_IP_HEADER), the
 * API believes the web server's hop (NETRICS_TRUSTED_PROXIES=loopback),
 * and each test's browser plays the proxy and sends a fresh address
 * (e2e/mail/fixtures.ts). So the budget for mails to unproven addresses
 * runs as in production; no test shares or resets one.
 *
 * Its own ports (web 3220, API 3221, the sink's SMTP 3225), moved by
 * NETRICS_E2E_WEB_PORT, NETRICS_E2E_API_PORT and NETRICS_E2E_MAIL_PORT;
 * never a running server. Needs `pnpm build` and a migrated database.
 */

// Before e2e/support/origin.ts is read (by the imports below and, in the
// workers, which inherit this environment, by the journeys).
process.env.NETRICS_E2E_WEB_PORT ??= "3220";
process.env.NETRICS_E2E_API_PORT ??= "3221";

const { default: e2e } = await import("./playwright.config.ts");
const { ORIGIN } = await import("./e2e/support/origin.ts");
const { MAIL_ENV, TERMS_ENV, mailSinkServer } =
  await import("./e2e/support/stack.ts");

const servers = [e2e.webServer ?? []].flat();
const isApi = (command: string) => command.includes("apps/server/dist");
const isWeb = (command: string) => command.includes("@netrics/web");

export default defineConfig({
  ...e2e,
  testDir: "e2e/mail",
  testMatch: "**/*.spec.ts",
  testIgnore: [],
  outputDir: "test-results/mail",
  reporter: process.env.CI
    ? [
        ["list"],
        ["html", { open: "never", outputFolder: "playwright-report/mail" }],
      ]
    : [["list"]],
  projects: [
    {
      name: "mail",
      use: { ...devices["Desktop Chrome"], locale: "en-US" },
    },
  ],
  webServer: [
    mailSinkServer(),
    // The API and the web app; not the custom API fixture, which no mail
    // journey reads.
    ...servers
      .filter((server) => isApi(server.command) || isWeb(server.command))
      .map((server) => ({
        ...server,
        reuseExistingServer: false,
        env: isApi(server.command)
          ? {
              ...server.env,
              ...MAIL_ENV,
              // Invented terms (never the hosted service's): every form
              // that creates an account here shows and needs the box.
              ...TERMS_ENV,
              // The mailed reset link goes through the web origin, as in
              // a real installation (deploy/compose sets it to the public
              // URL); the API's own address would not be the web app's.
              BETTER_AUTH_URL: ORIGIN,
              NETRICS_TRUSTED_PROXIES: "loopback",
            }
          : { ...server.env, NETRICS_CLIENT_IP_HEADER: "x-real-ip" },
      })),
  ],
});
