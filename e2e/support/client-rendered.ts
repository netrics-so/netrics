import { expect, type Locator } from "@playwright/test";

/**
 * Waits until `scope` (a table, a row) shows its browser render: React
 * has hydrated it and its relative times (RelativeTime) have changed
 * from the server's dates to their words ("Dec 10, 2026, 4:28 AM UTC",
 * title the same, becomes "yesterday", titled with the date). Needs a
 * relative time in `scope`.
 *
 * gotoReady waits for the shell only; a page's list hydrates later, in
 * the page's own Suspense boundary. The change of words then moves the
 * rows: a table's content-sized columns wrap a long date onto two lines
 * (DataTable), so the rows get shorter and move up. Point at a row
 * before that and the pointer ends up beside it, and what answers the
 * pointer (a cut name's title, measured when the pointer enters it)
 * never comes (#1132).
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
                (time) => time.textContent !== time.getAttribute("title"),
              ),
          ),
      {
        message:
          "the relative times show their words (none in scope, or the list not hydrated yet)",
      },
    )
    .toBe(true);
}
