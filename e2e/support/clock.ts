import type { Page } from "@playwright/test";

/**
 * Stops the page's clock a little ahead of its own now (`ahead` ms): from
 * there on only fastForward moves it. `clock.pauseAt` cannot go back, and
 * the page's time moves on while the call travels; on a busy machine it
 * can pass the target first ("Cannot fast-forward to the past", #1424).
 * Then the page's now is read again and the pause asked once more, at
 * most three times, so the margin can stay as small as a test needs.
 */
export async function pauseClockSoon(page: Page, ahead: number): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(now + ahead);
      return;
    } catch (error) {
      if (attempt >= 3 || !String(error).includes("to the past")) throw error;
    }
  }
}
