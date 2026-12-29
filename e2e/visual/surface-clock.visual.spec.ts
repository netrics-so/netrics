import { expect } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { CLOCK, stopClock } from "./surface-clock.ts";

/**
 * stopClock on a page that answers late (#1424): install() starts the
 * clock at CLOCK and lets it run, and the pause used to aim at CLOCK plus
 * a second computed before the call, which a busy page (the kiosk, open
 * and polling) had already passed: "Cannot fast-forward to the past".
 * Here the call after install() is held until the page's clock has passed
 * that second, as on a loaded machine; the page still stands at CLOCK
 * plus a second, and only the returned tick moves it. No picture.
 */
test("stopClock stands at CLOCK plus a second however late the pause comes", async ({
  page,
}) => {
  const target = CLOCK.getTime() + 1_000;
  const install = page.clock.install.bind(page.clock);
  page.clock.install = async (options) => {
    await install(options);
    await expect
      .poll(() => page.evaluate(() => Date.now()), { timeout: 10_000 })
      .toBeGreaterThan(target);
  };
  const tick = await stopClock(page);
  expect(await page.evaluate(() => Date.now())).toBe(target);
  // A page opened afterwards gets the same time, still paused.
  await page.goto("/healthz");
  expect(await page.evaluate(() => Date.now())).toBe(target);
  await tick(500);
  expect(await page.evaluate(() => Date.now())).toBe(target + 500);
});
