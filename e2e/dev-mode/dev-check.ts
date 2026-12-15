import { expect, type Page } from "@playwright/test";

import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import { ORIGIN } from "../support/origin.ts";

/*
 * What fails a development-mode journey (#1241): an answer of the web app
 * with a status of 500 or more (a page, a server component's payload, a
 * route handler), an uncaught exception in the page, Next's error overlay
 * or its issues badge (development only: a runtime error, a failed
 * render), and the text of an error boundary (the workspace routes'
 * RouteError, Next's own fallbacks). Errors the server logged are checked
 * by the runner (apps/web/scripts/dev-journeys.ts), which reads next
 * dev's output.
 */

const ERROR_TEXTS = [
  workspaceEn.workspace.routeStates.errorTitle,
  // Next's fallbacks without a boundary of the app's own.
  "Application error",
  "Internal Server Error",
  "Unhandled Runtime Error",
];

/** Watches `page` from now on; `healthy(step)` fails on anything seen. */
export function watchDevErrors(page: Page) {
  const seen: string[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(ORIGIN) && response.status() >= 500)
      seen.push(
        `${response.status()} ${response.request().method()} ${response.url()}`,
      );
  });
  page.on("pageerror", (error) => seen.push(`page error: ${error.message}`));
  return {
    /** Asserts that nothing failed up to `step` (a name for the report). */
    async healthy(step: string) {
      // Let the step's requests and renders finish.
      await page.waitForLoadState("load");
      expect(seen, `${step}: failed requests or page errors`).toEqual([]);
      // The overlay and its badge live in next dev's own shadow root,
      // which these locators pierce.
      await expect(
        page.locator("[data-nextjs-dialog], [data-issues]"),
        `${step}: Next's error overlay`,
      ).toHaveCount(0);
      for (const text of ERROR_TEXTS)
        await expect(
          page.getByText(text),
          `${step}: an error boundary`,
        ).toHaveCount(0);
    },
  };
}
