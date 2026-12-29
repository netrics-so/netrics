import { test as base, type BrowserContext, type Page } from "@playwright/test";

/**
 * Keeps a screenshot's own resizes from the page while a snap takes it.
 *
 * Chromium takes a screenshot larger than the window (an element taller
 * than the viewport: Playwright's `captureBeyondViewport`) by resizing the
 * page's viewport for the capture. A page slow to draw (a busy machine)
 * sees that: a `resize` to a window 1 px tall, then one back. A page that
 * sizes itself from the window reacts: the dashboard page's slide frame
 * takes the window's aspect ratio and collapses, the document gets
 * shorter than the window, and its scroll falls to 0. The picture is then
 * taken at that scroll, while Playwright's masks are fixed boxes measured
 * at the scroll it had set for the shot: the dashboard page's canvas mask
 * landed 74 px (the top bar) too high (`dashboard-page tablet-en-dark`).
 *
 * Every visual page gets a `resize` listener before its own scripts run,
 * so the window calls it first; while a snap holds (`whileResizeHeld`) it
 * stops the event there. Only the screenshot's resizes fall in that time:
 * a test's own viewport changes (setViewportSize between variants, the
 * 320 px check) happen outside a snap, and the page sees them.
 */
const HOLD = "__netricsVisualHoldResize";

/** The window as the hold's page functions see it. */
type HoldWindow = Record<string, unknown>;

/** Installs the hold's listener in every page of `context`. */
export async function holdResizeDuringSnaps(
  context: BrowserContext,
): Promise<void> {
  await context.addInitScript((hold: string) => {
    const scope = window as unknown as HoldWindow;
    scope[hold] = false;
    window.addEventListener(
      "resize",
      (event) => {
        if (scope[hold]) event.stopImmediatePropagation();
      },
      true,
    );
  }, HOLD);
}

/**
 * Runs `shot` with the page's resizes held. The hold ends when the shot
 * does, also when it fails; a page that closed or navigated meanwhile has
 * no hold left to end.
 */
export async function whileResizeHeld<T>(
  page: Page,
  shot: () => Promise<T>,
): Promise<T> {
  const installed = await page.evaluate(
    (hold) => typeof (window as unknown as HoldWindow)[hold] === "boolean",
    HOLD,
  );
  if (!installed)
    throw new Error(
      "The page has no resize hold: take `test` from e2e/visual/capture-resize.ts " +
        "(or call holdResizeDuringSnaps on a context of your own) before it opens.",
    );
  await page.evaluate((hold) => {
    (window as unknown as HoldWindow)[hold] = true;
  }, HOLD);
  try {
    return await shot();
  } finally {
    await page
      .evaluate((hold) => {
        (window as unknown as HoldWindow)[hold] = false;
      }, HOLD)
      .catch(() => undefined);
  }
}

/** Playwright's `test` with the hold in every page of the test's context. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await holdResizeDuringSnaps(context);
    await use(context);
  },
});
