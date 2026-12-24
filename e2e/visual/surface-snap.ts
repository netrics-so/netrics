import { readFileSync, writeFileSync } from "node:fs";

import { test, type Locator, type Page } from "@playwright/test";

import {
  compareExact,
  decodePng,
  exactMismatch,
  maskProblem,
  maskRect,
  type PixelRect,
} from "./exact-compare.ts";
import { EXACT_PENDING, pendingVerdict } from "./exact-pending.ts";
import { snap } from "./variants.ts";

/**
 * A dashboard surface's picture (tv-safety): Playwright's comparison
 * first, as every visual check, then the exact one (exact-compare.ts):
 * every pixel within 1 level per channel of the committed baseline,
 * anti-aliased pixels included.
 *
 * The exact check compares a second screenshot, taken with the same
 * options right after Playwright's comparison found two equal ones in a
 * row, with the baseline file. The masks' pixels and their one-pixel edge
 * are left out, and first held to the baseline: each must be one of its
 * masked boxes, and together at most MAX_MASKED_SHARE of the image
 * (exact-compare.ts, maskProblem). `pnpm visual:update` rewrites a baseline
 * only when Playwright's comparison fails (it then compares with the image
 * just written); a change that only the exact check sees fails the run and
 * is never written. On a failure the actual image is attached.
 */
export async function snapSurface(
  page: Page,
  name: string,
  target: Locator | undefined,
  mask: Locator[] = [],
): Promise<void> {
  await repaint(page);
  await snap(page, name, null, target, mask);
  const info = test.info();
  const file = `${name}.png`;
  const baseline = info.snapshotPath(file, { kind: "screenshot" });
  const options = {
    animations: "disabled" as const,
    caret: "hide" as const,
    scale: "css" as const,
    mask,
  };
  const actual = target
    ? await target.screenshot(options)
    : await page.screenshot(options);
  const expected = decodePng(readFileSync(baseline));
  const ignore = await maskedPixels(target, mask);
  // What the masks leave out is what the baseline shows masked, no more.
  const masks = maskProblem(file, expected, ignore);
  if (masks) {
    await attachActual(name, actual);
    throw new Error(`Exact comparison failed: ${masks}`);
  }
  const difference = compareExact(expected, decodePng(actual), 1, ignore);
  const pending = EXACT_PENDING[name];
  if (pending) {
    // An image the owner keeps pending (exact-pending.ts): only its
    // recorded pixels may differ, each within its recorded difference.
    const verdict = pendingVerdict(file, difference, pending);
    if (!verdict.ok) {
      await attachActual(name, actual);
      throw new Error(`Exact comparison failed: ${verdict.message}`);
    }
    info.annotations.push({ type: "exact-pending", description: verdict.note });
    // In the run's log as well as the report.
    console.warn(`exact-pending: ${verdict.note}`);
    return;
  }
  const message = exactMismatch(file, difference);
  if (message) {
    await attachActual(name, actual);
    throw new Error(`Exact comparison failed: ${message}`);
  }
}

/**
 * Draws the whole page anew before it is snapped (#1418). After a slide's
 * enter motion the picture Chromium shows depended on its drawing history:
 * which of the motion's frames it had drawn, which follows from how the
 * paused clock's steps met the browser's real frames. The same page gave
 * two pictures, up to 7 levels apart on a few anti-aliased pixels. A
 * fresh drawing of the final state gives the same picture every time, the
 * one a page without motion gets.
 *
 * The page is hidden for one frame and shown again. The frame is forced
 * by a screenshot, not by waiting for two animation frames: the paused
 * test clock fakes requestAnimationFrame, so that wait would never end.
 * Nothing the page shows changes in between: its clock stands still, and
 * CSS visibility changes neither layout nor the page's visibility state.
 */
async function repaint(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.visibility = "hidden";
  });
  try {
    await page.screenshot();
  } finally {
    await page.evaluate(() => {
      document.documentElement.style.removeProperty("visibility");
    });
  }
}

/** The picture the exact check saw, in the report beside the baseline. */
async function attachActual(name: string, actual: Buffer): Promise<void> {
  const info = test.info();
  const path = info.outputPath(`${name}-exact-actual.png`);
  writeFileSync(path, actual);
  await info.attach(`${name}-exact-actual`, { path, contentType: "image/png" });
}

/**
 * Where the masks lie in the picture (the target's box is cut on whole
 * pixels from its top-left): their pixels and their edge are not
 * compared, since the clock's digits change from run to run and their ink
 * reaches one pixel past the masked box (maskRect).
 */
async function maskedPixels(
  target: Locator | undefined,
  mask: Locator[],
): Promise<PixelRect[]> {
  const origin = target ? await target.boundingBox() : { x: 0, y: 0 };
  if (!origin) return [];
  const rects: PixelRect[] = [];
  for (const locator of mask) {
    for (const element of await locator.all()) {
      const box = await element.boundingBox();
      if (!box) continue;
      rects.push(
        maskRect({
          ...box,
          x: box.x - Math.floor(origin.x),
          y: box.y - Math.floor(origin.y),
        }),
      );
    }
  }
  return rects;
}
