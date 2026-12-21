import { test as base, type Browser } from "@playwright/test";

import { de as mailDe } from "../../apps/server/src/mail/messages/de.ts";
import { en as mailEn } from "../../apps/server/src/mail/messages/en.ts";
import {
  CLIENT_ADDRESS_HEADER,
  freshClientAddress,
} from "../support/client-address.ts";
import type { Locale } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";

/**
 * The `mail` journeys' test (playwright.mail.config.ts): every test's
 * context sends a client address of its own in CLIENT_ADDRESS_HEADER, as
 * the proxy in front of the web server would. The stack believes it
 * through the product's own proxy settings, so each test is one client
 * address to the API and no two tests share a send budget.
 */
export const test: typeof base = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use) => {
    await use({
      ...extraHTTPHeaders,
      [CLIENT_ADDRESS_HEADER]: freshClientAddress(),
    });
  },
});

export { expect } from "@playwright/test";

/** The journey's language, from the project's locale. */
export function localeOf(testInfo: {
  project: { use: { locale?: string } };
}): Locale {
  return testInfo.project.use.locale?.startsWith("de") ? "de" : "en";
}

/**
 * A second browser context in `locale`, with a client address of its own
 * (`clientAddress: false`: none, as a stack without a proxy header sees).
 */
export function newContext(
  browser: Browser,
  locale: Locale,
  options: { clientAddress?: boolean } = {},
) {
  return browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
    baseURL: ORIGIN,
    ...(options.clientAddress === false
      ? {}
      : {
          extraHTTPHeaders: { [CLIENT_ADDRESS_HEADER]: freshClientAddress() },
        }),
  });
}

/**
 * The subject of the server's `kind` mail in `locale` (the account's
 * language), placeholders matching any text: for waitForMail's `subject`.
 */
export function mailSubject(
  locale: Locale,
  kind: "verification" | "passwordReset" | "invitation",
): RegExp {
  const subject = (locale === "de" ? mailDe : mailEn)[kind].subject;
  const pattern = subject
    .split(/\{[^}]+\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".+");
  return new RegExp(`^${pattern}$`);
}
