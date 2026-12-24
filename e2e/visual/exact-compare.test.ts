import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  compareExact,
  decodePng,
  exactMismatch,
  MAX_MASKED_SHARE,
  maskBoxes,
  maskProblem,
  maskRect,
} from "./exact-compare.ts";

const SHOTS = join(
  import.meta.dirname,
  "__screenshots__",
  "tv-safety.visual.spec",
);
const read = (name: string) => decodePng(readFileSync(join(SHOTS, name)));

/** A copy of a committed image: what a run that changed nothing writes. */
const values = () => read("studio-canvas-values-chromium.png");

function pixel(
  image: { width: number; data: Uint8Array },
  x: number,
  y: number,
) {
  return (y * image.width + x) * 4;
}

describe("decodePng", () => {
  it("decodes Playwright's PNGs to RGBA of their size", () => {
    const image = values();
    expect([image.width, image.height]).toEqual([1364, 769]);
    expect(image.data.length).toBe(1364 * 769 * 4);
    // The device screen's black: RGB 0 0 0, opaque, in its middle.
    const portrait = read("studio-device-portrait-values-chromium.png");
    expect(portrait.data[pixel(portrait, 200, 120) + 3]).toBe(255);
  });

  it("refuses what is not a PNG", () => {
    expect(() => decodePng(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow(
      "not a PNG",
    );
  });
});

describe("compareExact", () => {
  it("passes a copy, and one pixel changed by 1 level", () => {
    const baseline = values();
    expect(compareExact(baseline, values()).count).toBe(0);
    const copy = values();
    const at = pixel(copy, 700, 400);
    copy.data[at] = copy.data[at]! < 255 ? copy.data[at]! + 1 : 254;
    const difference = compareExact(baseline, copy);
    expect(difference.count).toBe(0);
    expect(difference.largest).toBe(1);
    expect(exactMismatch("values.png", difference)).toBeNull();
  });

  it("fails one pixel changed by 2 levels, and names it", () => {
    const baseline = values();
    const copy = values();
    const at = pixel(copy, 700, 400);
    copy.data[at + 1] = copy.data[at + 1]! < 254 ? copy.data[at + 1]! + 2 : 253;
    const difference = compareExact(baseline, copy);
    expect(difference).toMatchObject({
      count: 1,
      largest: 2,
      box: { left: 700, top: 400, right: 700, bottom: 400 },
      pixels: [[700, 400, 2]],
    });
    expect(exactMismatch("values.png", difference)).toBe(
      "values.png: 1 pixels differ by more than 1 level from the baseline, the largest by 2 (within x 700–700, y 400–400)",
    );
  });

  it("fails an anti-aliased edge moved by one pixel", () => {
    // The canvas's top-left rounded corner: its anti-aliased pixels (the
    // only kind Playwright's comparison skips) shifted one pixel right.
    const baseline = values();
    const copy = values();
    for (let y = 0; y < 12; y++) {
      for (let x = 11; x >= 1; x--) {
        for (let c = 0; c < 4; c++)
          copy.data[pixel(copy, x, y) + c] =
            baseline.data[pixel(baseline, x - 1, y) + c]!;
      }
    }
    const difference = compareExact(baseline, copy);
    expect(difference.count).toBeGreaterThan(0);
    expect(difference.largest).toBeGreaterThan(20);
    expect(difference.box!.right).toBeLessThan(12);
    expect(difference.box!.bottom).toBeLessThan(12);
  });

  it("leaves out a masked area and its one-pixel edge, nothing more", () => {
    const baseline = values();
    const copy = values();
    // A mask from x 360.4 to 400, y 5 to 20: pixels 359 to 400, 4 to 20.
    const mask = maskRect({ x: 360.4, y: 5, width: 39.6, height: 15 });
    expect(mask).toEqual({ left: 359, top: 4, right: 400, bottom: 20 });
    for (const [x, y] of [
      [359, 10],
      [380, 4],
      [400, 20],
    ] as const)
      copy.data[pixel(copy, x, y)] =
        (baseline.data[pixel(baseline, x, y)]! + 60) % 256;
    expect(compareExact(baseline, copy, 1, [mask]).count).toBe(0);
    // One pixel past the edge is compared, on every side.
    const past = [
      [358, 10],
      [401, 10],
      [380, 3],
      [380, 21],
    ] as const;
    for (const [x, y] of past)
      copy.data[pixel(copy, x, y)] =
        (baseline.data[pixel(baseline, x, y)]! + 60) % 256;
    const difference = compareExact(baseline, copy, 1, [mask]);
    expect(difference.count).toBe(4);
    expect(
      difference.pixels.map(([x, y]) => [x, y]).sort((a, b) => a[0]! - b[0]!),
    ).toEqual([
      [358, 10],
      [380, 3],
      [380, 21],
      [401, 10],
    ]);
  });

  it("fails another size", () => {
    const baseline = values();
    const other = read("studio-canvas-empty-chromium.png");
    expect(exactMismatch("values.png", compareExact(baseline, other))).toBe(
      "values.png: size 1364 × 768, baseline 1364 × 769",
    );
  });
});

/** A blank image with the mask colour on the given inclusive boxes. */
function masked(
  width: number,
  height: number,
  boxes: Array<[number, number, number, number]>,
) {
  const data = new Uint8Array(width * height * 4).fill(20);
  for (const [left, top, right, bottom] of boxes)
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++)
        data.set([255, 0, 255, 255], (y * width + x) * 4);
  return { width, height, data };
}

describe("maskBoxes", () => {
  it("finds each masked element's box in a committed image", () => {
    expect(maskBoxes(read("tv-mode-widgets-chromium.png"))).toEqual([
      { left: 2407, top: 21, right: 2487, bottom: 54 },
      { left: 731, top: 884, right: 1016, bottom: 988 },
    ]);
    expect(maskBoxes(read("kiosk-widgets-chromium.png"))).toEqual([]);
  });
});

describe("maskProblem", () => {
  // The baseline's box 100–139 × 10–29; the run measured the element at
  // x 99.6, y 10, 40 × 20: maskRect gives 98–140 × 9–30.
  const baseline = masked(400, 200, [[100, 10, 139, 29]]);
  const measured = maskRect({ x: 99.6, y: 10, width: 40, height: 20 });

  it("passes masks that leave out the baseline's boxes and their edge", () => {
    expect(maskProblem("a.png", baseline, [measured])).toBeNull();
  });

  it("fails a mask larger than the baseline's box", () => {
    const wider = maskRect({ x: 99.6, y: 10, width: 60, height: 20 });
    expect(maskProblem("a.png", baseline, [wider])).toBe(
      "a.png: a mask leaves out x 98–160, y 9–30, which is not one of the baseline's masked boxes (x 100–139, y 10–29) and its edge",
    );
  });

  it("fails a mask the baseline does not have, or one it misses", () => {
    expect(
      maskProblem("a.png", baseline, [
        measured,
        maskRect({ x: 300, y: 100, width: 10, height: 10 }),
      ]),
    ).toBe("a.png: 2 masks in this run, 1 masked boxes in the baseline");
    expect(maskProblem("a.png", baseline, [])).toBe(
      "a.png: 0 masks in this run, 1 masked boxes in the baseline",
    );
  });

  it("fails masks that leave out more than the cap of the image", () => {
    // 200 × 100 of a 400 × 200 image: a quarter, over MAX_MASKED_SHARE.
    const large = masked(400, 200, [[0, 0, 199, 99]]);
    const rect = maskRect({ x: 0, y: 0, width: 200, height: 100 });
    expect(MAX_MASKED_SHARE).toBe(0.02);
    expect(maskProblem("a.png", large, [rect])).toBe(
      "a.png: the masks leave out 25.4 % of the image, more than 2 %",
    );
  });
});
