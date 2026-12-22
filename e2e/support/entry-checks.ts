import { expect, type Page } from "@playwright/test";

/**
 * Checks the entry pages' journeys share (stage 4 of milestone 18): a
 * secret that must have left the history entry, and no text cut short.
 */

/**
 * The current history entry holds no trace of `secret` (a token): neither
 * its URL nor its state (Next keeps the rendered URL in `history.state`).
 * Pass a long enough part of the secret to be unambiguous.
 */
export async function expectNotInHistory(
  page: Page,
  secret: string,
): Promise<void> {
  expect(secret).not.toBe("");
  await expect
    .poll(() =>
      page.evaluate(
        () => `${window.location.href} ${JSON.stringify(window.history.state)}`,
      ),
    )
    .not.toContain(secret);
}

/** No text in `scope` is cut with an ellipsis (a button's label). */
export async function expectNothingCut(page: Page, scope: string) {
  await expect
    .poll(() =>
      page.evaluate((selector) => {
        const cut: string[] = [];
        for (const element of document.querySelectorAll(`${selector} *`)) {
          const style = getComputedStyle(element);
          if (
            style.textOverflow === "ellipsis" &&
            element.scrollWidth > element.clientWidth + 1
          )
            cut.push(element.textContent ?? "");
        }
        return cut;
      }, scope),
    )
    .toEqual([]);
}
