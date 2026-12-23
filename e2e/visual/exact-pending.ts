import type { ExactDifference } from "./exact-compare.ts";

/**
 * A wall-screen image that fails the exact comparison on the unchanged app
 * and that the owner has decided to keep pending: the exact pixels that
 * differ by more than 1 level and, per pixel, the largest difference
 * allowed. Pure.
 */
export interface PendingEntry {
  /** The issue that finds the cause. */
  issue: number;
  /** The owner's decision: date and words. */
  decision: string;
  /** [x, y, largest difference allowed] per pixel. */
  pixels: ReadonlyArray<readonly [number, number, number]>;
}

/**
 * Only the owner adds or removes an entry, each with its issue
 * (`exact-pending.test.ts` holds the list to exactly these keys).
 */
export const EXACT_PENDING: Readonly<Record<string, PendingEntry>> = {
  // #1418: the Visitors line chart's vertices render slightly differently
  // depending on when the page hydrates. Owner, 2026-12-23: find the cause
  // first; until then pending at exactly this difference (measured on the
  // unchanged app, the same in four runs); then it matches again or is
  // retaken with the owner's consent. A run that matches exactly passes
  // with a note.
  "tv-mode-widgets": {
    issue: 1418,
    decision:
      "2026-12-23: find the cause first; pending at exactly this difference",
    pixels: [
      [461, 296, 3],
      [338, 298, 3],
      [459, 298, 3],
      [306, 299, 6],
      [337, 299, 3],
      [352, 299, 2],
      [354, 299, 2],
      [369, 299, 2],
      [458, 299, 3],
      [325, 305, 7],
    ],
  },
};

/** What a pending image's exact comparison means. */
export type PendingVerdict =
  { ok: true; note: string } | { ok: false; message: string };

/**
 * A pending image passes only when every pixel beyond 1 level is one of the
 * entry's pixels, each within its recorded difference (fewer may differ).
 * An exact match passes with a note (the drift depends on timing). Another
 * size, a pixel outside the set or a larger difference on one of them
 * fail.
 */
export function pendingVerdict(
  file: string,
  difference: ExactDifference,
  entry: PendingEntry,
): PendingVerdict {
  if (difference.sizes)
    return { ok: false, message: `${file}: its size changed` };
  if (difference.count === 0)
    // The drift depends on timing: a run may draw the baseline. That must
    // not turn the required check red; #1418 removes the entry.
    return {
      ok: true,
      note: `${file} matched its baseline exactly in this run; see #${entry.issue} (the entry stays until the issue removes it)`,
    };
  const allowed = new Map(
    entry.pixels.map(([x, y, largest]) => [`${x},${y}`, largest]),
  );
  if (difference.count > difference.pixels.length)
    return {
      ok: false,
      message: `${file}: ${difference.count} pixels differ by more than 1 level; only the ${entry.pixels.length} of #${entry.issue} may`,
    };
  const outside = difference.pixels.filter(
    ([x, y]) => !allowed.has(`${x},${y}`),
  );
  if (outside.length > 0) {
    const [x, y, delta] = outside[0]!;
    return {
      ok: false,
      message: `${file}: ${outside.length} pixels differ by more than 1 level outside the pending set of #${entry.issue}, the first at x ${x}, y ${y} by ${delta}`,
    };
  }
  const larger = difference.pixels.filter(
    ([x, y, delta]) => delta > allowed.get(`${x},${y}`)!,
  );
  if (larger.length > 0) {
    const [x, y, delta] = larger[0]!;
    return {
      ok: false,
      message: `${file}: pixel x ${x}, y ${y} differs by ${delta}, more than the ${allowed.get(`${x},${y}`)} recorded for #${entry.issue}`,
    };
  }
  return {
    ok: true,
    note: `${file}: ${difference.count} of the ${entry.pixels.length} pending pixels of #${entry.issue} differ, the largest by ${difference.largest} (${entry.decision})`,
  };
}
