import { readFileSync, writeFileSync } from "node:fs";

import { test, type Locator, type Page } from "@playwright/test";

import { compareExact, decodePng, exactMismatch } from "./exact-compare.ts";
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

/** The picture the exact check saw, in the report beside the baseline. */
async function attachActual(name: string, actual: Buffer): Promise<void> {
  const info = test.info();
  const path = info.outputPath(`${name}-exact-actual.png`);
  writeFileSync(path, actual);
  await info.attach(`${name}-exact-actual`, { path, contentType: "image/png" });
}
