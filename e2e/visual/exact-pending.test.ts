import { describe, expect, it } from "vitest";

import type { ExactDifference } from "./exact-compare.ts";
import {
  EXACT_PENDING,
  pendingVerdict,
  type PendingEntry,
} from "./exact-pending.ts";

/**
 * A pending entry as the owner would record one: #1418's ten pixels of
 * tv-mode-widgets (the list itself is empty since #1418 was fixed), so
 * the verdict stays tested for the next one.
 */
const ENTRY: PendingEntry = {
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
};
const FILE = "tv-mode-widgets.png";

/** The difference a run measures, from its pixels beyond 1 level. */
function difference(pixels: Array<[number, number, number]>): ExactDifference {
  return {
    sizes: null,
    count: pixels.length,
    largest: Math.max(0, ...pixels.map(([, , delta]) => delta)),
    box: null,
    pixels,
  };
}

const RECORDED = ENTRY.pixels.map(
  ([x, y, delta]) => [x, y, delta] as [number, number, number],
);

describe("EXACT_PENDING", () => {
  it("holds exactly the entries the owner decided (none since #1418), each with its issue", () => {
    // Adding an entry needs the owner's decision and an issue that finds
    // the cause; record both in the entry and change this list with them.
    expect(
      Object.keys(EXACT_PENDING),
      "an entry needs the owner's decision and an issue",
    ).toEqual([]);
  });
});

describe("pendingVerdict", () => {
  it("passes the recorded pixels at their recorded difference", () => {
    expect(pendingVerdict(FILE, difference(RECORDED), ENTRY)).toMatchObject({
      ok: true,
    });
  });

  it("passes fewer of them, or smaller differences", () => {
    expect(
      pendingVerdict(
        FILE,
        difference([
          [306, 299, 4],
          [325, 305, 2],
        ]),
        ENTRY,
      ).ok,
    ).toBe(true);
  });

  it("fails a differing pixel outside the set", () => {
    const verdict = pendingVerdict(
      FILE,
      difference([...RECORDED, [1000, 500, 2]]),
      ENTRY,
    );
    expect(verdict).toEqual({
      ok: false,
      message:
        "tv-mode-widgets.png: 1 pixels differ by more than 1 level outside the pending set of #1418, the first at x 1000, y 500 by 2",
    });
  });

  it("fails a larger difference on a pixel of the set", () => {
    const larger = RECORDED.map(
      ([x, y, delta]) =>
        [x, y, x === 352 && y === 299 ? delta + 1 : delta] as [
          number,
          number,
          number,
        ],
    );
    expect(pendingVerdict(FILE, difference(larger), ENTRY)).toEqual({
      ok: false,
      message:
        "tv-mode-widgets.png: pixel x 352, y 299 differs by 3, more than the 2 recorded for #1418",
    });
  });

  it("passes an exact match with a note naming the issue", () => {
    expect(pendingVerdict(FILE, difference([]), ENTRY)).toEqual({
      ok: true,
      note: "tv-mode-widgets.png matched its baseline exactly in this run; see #1418 (the entry stays until the issue removes it)",
    });
  });

  it("fails another size, even with only the recorded pixels differing", () => {
    expect(
      pendingVerdict(
        FILE,
        {
          ...difference(RECORDED),
          sizes: { expected: [2520, 1080], actual: [2520, 1081] },
        },
        ENTRY,
      ),
    ).toEqual({ ok: false, message: "tv-mode-widgets.png: its size changed" });
  });

  it("fails more differing pixels than compareExact lists", () => {
    expect(
      pendingVerdict(FILE, { ...difference(RECORDED), count: 5000 }, ENTRY).ok,
    ).toBe(false);
  });
});
