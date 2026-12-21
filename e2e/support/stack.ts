import { MAIL_PORT } from "./origin.ts";

/**
 * What a stack that sends mail adds to the e2e servers (stage 4 of
 * milestone 18): the `mail` journeys' (playwright.mail.config.ts) and the
 * `admin` visual suite's (playwright.visual.config.ts). The default e2e
 * stack and every other visual suite set none of it: there the address
 * confirmation's gate is off and invitations are links.
 */

/** The API's mail settings: SMTP to the sink on the loopback address. */
export const MAIL_ENV: Record<string, string> = {
  SMTP_URL: `smtp://127.0.0.1:${MAIL_PORT}`,
  MAIL_FROM: "netrics <no-reply@example.org>",
};

/** Invented terms and privacy addresses (never the hosted service's). */
export const TERMS = {
  termsUrl: "https://example.org/terms",
  privacyUrl: "https://example.org/privacy",
} as const;

/** The API's terms settings: both addresses, as an operator sets them. */
export const TERMS_ENV: Record<string, string> = {
  NETRICS_TERMS_URL: TERMS.termsUrl,
  NETRICS_PRIVACY_URL: TERMS.privacyUrl,
};

/**
 * A sign-up's acceptance of TERMS (`x-netrics-terms-accepted`: both
 * addresses, one space between). Written out here rather than imported
 * from @netrics/contracts' termsAcceptedValue, so a change of the format
 * there fails the seed instead of following it silently.
 */
export const TERMS_HEADERS: Record<string, string> = {
  "x-netrics-terms-accepted": `${TERMS.termsUrl} ${TERMS.privacyUrl}`,
};

/**
 * The environment variable Playwright stores the sink's HTTP port in: the
 * sink takes any free port and prints it, and the `wait` pattern below
 * captures it before any worker starts (e2e/support/mail.ts reads it).
 */
export const MAIL_SINK_PORT_VARIABLE = "NETRICS_MAIL_SINK_PORT";

/**
 * The sink as one of a config's web servers: ready once it printed its
 * ports (after both sides listen), never reused. Its stdout holds only
 * that line; it never prints a mail.
 */
export function mailSinkServer() {
  return {
    command: "node e2e/support/mail-sink.ts",
    wait: {
      stdout: new RegExp(
        `http port (?<${MAIL_SINK_PORT_VARIABLE.toLowerCase()}>\\d+)`,
      ),
    },
    reuseExistingServer: false,
    timeout: 30_000,
    gracefulShutdown: { signal: "SIGTERM" as const, timeout: 2_000 },
  };
}
