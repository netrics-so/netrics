import { readFileSync, writeFileSync } from "node:fs";

import { test, type Locator, type Page } from "@playwright/test";

import { compareExact, decodePng, exactMismatch } from "./exact-compare.ts";
import { snap } from "./variants.ts";

/**
 * Images the exact check found drifted from their baseline on the
 * unchanged app, waiting for the owner's decision (stage 5, Task 2, fix
 * round 1): the difference measured then, which a run may not exceed. They
 * still pass Playwright's comparison. A run within the recorded difference
 * is reported as an annotation; more pixels or a larger difference fail,
 * and so does an exact match (then the entry goes). Never add an entry to
 * make a run green: a new difference is a regression.
 */
const EXACT_PENDING: Readonly<
  Record<string, { count: number; largest: number; note: string }>
> = {
  "tv-mode-widgets": {
    count: 10,
    largest: 7,
    note: "the vertices of the Visitors line chart (x 306–461, y 296–305), the same in every run on the unchanged app; baseline of 2026-12-08 (4516f09b), before settle() stepped the clock in 5 ms steps (a45ce248): with the old single step it matched exactly in one of two runs; owner decision pending",
  },
};

/**
 * A dashboard surface's picture (tv-safety): Playwright's comparison
 * first, as every visual check, then the exact one (exact-compare.ts):
 * every pixel within 1 level per channel of the committed baseline,
 * anti-aliased pixels included.
 *
 * The exact check compares a second screenshot, taken with the same
 * options right after Playwright's comparison found two equal ones in a
 * row, with the baseline file. `pnpm visual:update` rewrites a baseline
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
  const difference = compareExact(
    decodePng(readFileSync(baseline)),
    decodePng(actual),
  );
  const message = exactMismatch(file, difference);
  const pending = EXACT_PENDING[name];
  if (pending && message && !difference.sizes) {
    if (
      difference.count <= pending.count &&
      difference.largest <= pending.largest
    ) {
      const description = `${message}; recorded: ${pending.note}`;
      info.annotations.push({ type: "exact-pending", description });
      // In the run's log as well as the report.
      console.warn(`exact-pending: ${description}`);
      return;
    }
  }
  if (pending && !message)
    throw new Error(
      `${file} now matches its baseline exactly: remove it from EXACT_PENDING (surface-snap.ts).`,
    );
  if (message) {
    const path = info.outputPath(`${name}-exact-actual.png`);
    writeFileSync(path, actual);
    await info.attach(`${name}-exact-actual`, {
      path,
      contentType: "image/png",
    });
    throw new Error(`Exact comparison failed: ${message}`);
  }
}
