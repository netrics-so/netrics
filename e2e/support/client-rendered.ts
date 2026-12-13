import { expect, type Locator } from "@playwright/test";

/**
 * Waits until `scope` (a table, a row) shows its browser render: React
 * has hydrated it and its relative times (RelativeTime) follow the
 * browser's clock (`data-clock="browser"`). Needs a relative time in
 * `scope`.
 *
 * gotoReady waits for the shell only; a page's list hydrates later, in
 * the page's own Suspense boundary. The server already says the words
 * for the time it rendered the page at, so the rows no longer move on
 * hydration (#1140, support/first-paint.ts), but a pointer or a
 * click before it reaches no listener: what answers the pointer (a cut
 * name's title, measured when the pointer enters it) never comes
 * (#1132), and in a test that pins the browser's clock the words change
 * only now.
 */
export async function clientRendered(scope: Locator): Promise<void> {
  await expect
    .poll(
      () =>
        scope
          .locator("time")
          .evaluateAll(
            (times) =>
              times.length > 0 &&
              times.every(
                (time) => time.getAttribute("data-clock") === "browser",
              ),
          ),
      {
        message:
          "the relative times follow the browser's clock (none in scope, or the list not hydrated yet)",
      },
    )
    .toBe(true);
}
