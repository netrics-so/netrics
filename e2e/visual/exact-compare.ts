import { inflateSync } from "node:zlib";

/**
 * The exact comparison of the dashboard surfaces' images (tv-safety, web UI
 * redesign stage 5): every pixel of every channel within `tolerance` levels
 * of the baseline, anti-aliased pixels included, no share of pixels
 * allowed to differ. Playwright's own comparison (pixelmatch at threshold
 * 0.2, anti-aliased pixels skipped) lets a change of up to about 52 levels
 * on every pixel and any change on an edge pass; this one does not. The
 * tolerance of 1 level absorbs the ±1 raster noise the same build shows
 * between runs (rounded corners on the `widgets` board).
 *
 * The PNGs are decoded here, with Node's zlib, so the comparison does not
 * depend on a toolkit option or a decoder inside another package: what
 * Playwright writes is 8-bit RGB or RGBA, not interlaced. Pure.
 */

/** A decoded image: `data` holds RGBA, 4 bytes a pixel, row by row. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array;
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) return left;
  return pb <= pc ? up : upLeft;
}

/** Decodes an 8-bit RGB or RGBA PNG, not interlaced (what Playwright writes). */
export function decodePng(png: Uint8Array): Rgba {
  const buffer = Buffer.from(png);
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const compressed: Buffer[] = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("latin1", offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, colour, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || interlace !== 0 || (colour !== 2 && colour !== 6))
        throw new Error(
          `PNG not supported: bit depth ${depth}, colour type ${colour}, interlace ${interlace}`,
        );
      channels = colour === 6 ? 4 : 3;
    } else if (type === "IDAT") {
      compressed.push(body);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (!channels) throw new Error("PNG without IHDR");
  const raw = inflateSync(Buffer.concat(compressed));
  const stride = width * channels;
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const source = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[source + x]!;
      const left = x >= channels ? rows[row + x - channels]! : 0;
      const up = y > 0 ? rows[row - stride + x]! : 0;
      const upLeft =
        x >= channels && y > 0 ? rows[row - stride + x - channels]! : 0;
      let predicted: number;
      switch (filter) {
        case 0:
          predicted = 0;
          break;
        case 1:
          predicted = left;
          break;
        case 2:
          predicted = up;
          break;
        case 3:
          predicted = (left + up) >> 1;
          break;
        case 4:
          predicted = paeth(left, up, upLeft);
          break;
        default:
          throw new Error(`PNG filter ${filter} unknown`);
      }
      rows[row + x] = (value + predicted) & 0xff;
    }
  }
  if (channels === 4) return { width, height, data: rows };
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < rows.length; i += 3, j += 4) {
    data[j] = rows[i]!;
    data[j + 1] = rows[i + 1]!;
    data[j + 2] = rows[i + 2]!;
    data[j + 3] = 255;
  }
  return { width, height, data };
}

/** What differs by more than the tolerance; `count` 0 when nothing does. */
export interface ExactDifference {
  sizes: { expected: [number, number]; actual: [number, number] } | null;
  /** Pixels with a channel more than `tolerance` levels away. */
  count: number;
  /** The largest difference in any channel of any pixel (levels). */
  largest: number;
  /** The box holding the differing pixels, inclusive; null when none. */
  box: { left: number; top: number; right: number; bottom: number } | null;
  /**
   * The differing pixels as [x, y, largest difference], in reading order;
   * the first MAX_LISTED only (`count` has them all).
   */
  pixels: Array<[number, number, number]>;
}

/** How many differing pixels `compareExact` lists. */
export const MAX_LISTED = 1000;

/** A rectangle of pixels, inclusive: what a mask covers, and its edge. */
export interface PixelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The pixels to leave out for a masked element: its box in the image
 * (relative to the image's top-left in CSS px, 1 px a pixel) with one
 * pixel more on every side. A mask hides what changes from run to run (the
 * clock's digits). Its box does not change with them: the clock uses
 * tabular figures, so every time has the same width. But the digits' ink
 * reaches one pixel past the element's box, so that pixel changes with
 * the time and is left out too.
 */
export function maskRect(box: {
  x: number;
  y: number;
  width: number;
  height: number;
}): PixelRect {
  return {
    left: Math.floor(box.x) - 1,
    top: Math.floor(box.y) - 1,
    right: Math.ceil(box.x + box.width),
    bottom: Math.ceil(box.y + box.height),
  };
}

/** Playwright's mask colour (its default, #FF00FF), as screenshots carry it. */
const MASK_COLOUR = [255, 0, 255] as const;

/**
 * The largest share of an image its masks and their edges may leave out.
 * Today's largest is 1.2 % (the widgets boards: the header clock and the
 * clock widget); a mask that grows past this fails instead of leaving
 * more of the picture uncompared.
 */
export const MAX_MASKED_SHARE = 0.02;

/**
 * The boxes a screenshot's masks cover, inclusive, in reading order of
 * their top-left pixel: each connected area of the mask colour (only the
 * pixels a mask covers wholly carry the colour exactly).
 */
export function maskBoxes(image: Rgba): PixelRect[] {
  const { width, height, data } = image;
  const isMask = (pixel: number) =>
    data[pixel * 4] === MASK_COLOUR[0] &&
    data[pixel * 4 + 1] === MASK_COLOUR[1] &&
    data[pixel * 4 + 2] === MASK_COLOUR[2];
  const seen = new Uint8Array(width * height);
  const boxes: PixelRect[] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !isMask(start)) continue;
    seen[start] = 1;
    const stack = [start];
    const box = {
      left: width,
      top: height,
      right: -1,
      bottom: -1,
    };
    while (stack.length > 0) {
      const pixel = stack.pop()!;
      const x = pixel % width;
      const y = (pixel - x) / width;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x);
      box.bottom = Math.max(box.bottom, y);
      const next = [
        x > 0 ? pixel - 1 : -1,
        x < width - 1 ? pixel + 1 : -1,
        y > 0 ? pixel - width : -1,
        y < height - 1 ? pixel + width : -1,
      ];
      for (const neighbour of next) {
        if (neighbour < 0 || seen[neighbour] || !isMask(neighbour)) continue;
        seen[neighbour] = 1;
        stack.push(neighbour);
      }
    }
    boxes.push(box);
  }
  return boxes;
}

/**
 * Why the pixels a run leaves out (`ignore`, from `maskRect`) are not what
 * the baseline shows masked; null when they are. Each left-out rectangle
 * must be one of the baseline's masked boxes with its one-pixel edge (one
 * or two pixels wider on each side, as the element's box falls on the
 * pixel grid), one rectangle per box, and all of them together at most
 * MAX_MASKED_SHARE of the image. So the exclusion cannot grow silently:
 * not by a mask that covers more than it did, nor by a new one.
 */
export function maskProblem(
  name: string,
  baseline: Rgba,
  ignore: readonly PixelRect[],
): string | null {
  const { width, height } = baseline;
  let leftOut = 0;
  for (const r of ignore) {
    const w = Math.min(r.right, width - 1) - Math.max(r.left, 0) + 1;
    const h = Math.min(r.bottom, height - 1) - Math.max(r.top, 0) + 1;
    if (w > 0 && h > 0) leftOut += w * h;
  }
  const share = leftOut / (width * height);
  if (share > MAX_MASKED_SHARE)
    return `${name}: the masks leave out ${(share * 100).toFixed(1)} % of the image, more than ${MAX_MASKED_SHARE * 100} %`;
  const boxes = maskBoxes(baseline);
  if (ignore.length !== boxes.length)
    return `${name}: ${ignore.length} masks in this run, ${boxes.length} masked boxes in the baseline`;
  const within = (gap: number) => gap >= 1 && gap <= 2;
  const matched = new Set<PixelRect>();
  for (const r of ignore) {
    const box = boxes.find(
      (b) =>
        !matched.has(b) &&
        within(b.left - r.left) &&
        within(b.top - r.top) &&
        within(r.right - b.right) &&
        within(r.bottom - b.bottom),
    );
    if (!box) {
      const near = boxes
        .map((b) => `x ${b.left}–${b.right}, y ${b.top}–${b.bottom}`)
        .join("; ");
      return `${name}: a mask leaves out x ${r.left}–${r.right}, y ${r.top}–${r.bottom}, which is not one of the baseline's masked boxes (${near}) and its edge`;
    }
    matched.add(box);
  }
  return null;
}

export function compareExact(
  expected: Rgba,
  actual: Rgba,
  tolerance = 1,
  /** Masked pixels, not compared (`maskRect`). */
  ignore: readonly PixelRect[] = [],
): ExactDifference {
  if (expected.width !== actual.width || expected.height !== actual.height)
    return {
      sizes: {
        expected: [expected.width, expected.height],
        actual: [actual.width, actual.height],
      },
      count: Math.max(
        expected.width * expected.height,
        actual.width * actual.height,
      ),
      largest: 255,
      box: null,
      pixels: [],
    };
  let count = 0;
  let largest = 0;
  let box: ExactDifference["box"] = null;
  const pixels: ExactDifference["pixels"] = [];
  const { width } = expected;
  for (let i = 0; i < expected.data.length; i += 4) {
    let worst = 0;
    for (let c = 0; c < 4; c++) {
      const delta = Math.abs(expected.data[i + c]! - actual.data[i + c]!);
      if (delta > worst) worst = delta;
    }
    if (worst <= tolerance) {
      if (worst > largest) largest = worst;
      continue;
    }
    const pixel = i / 4;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    if (
      ignore.some(
        (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
      )
    )
      continue;
    if (worst > largest) largest = worst;
    count += 1;
    if (pixels.length < MAX_LISTED) pixels.push([x, y, worst]);
    box = box
      ? {
          left: Math.min(box.left, x),
          top: Math.min(box.top, y),
          right: Math.max(box.right, x),
          bottom: Math.max(box.bottom, y),
        }
      : { left: x, top: y, right: x, bottom: y };
  }
  return { sizes: null, count, largest, box, pixels };
}

/** The failure message, or null when the images match within the tolerance. */
export function exactMismatch(
  name: string,
  difference: ExactDifference,
  tolerance = 1,
): string | null {
  if (difference.sizes) {
    const { expected, actual } = difference.sizes;
    return `${name}: size ${actual[0]} × ${actual[1]}, baseline ${expected[0]} × ${expected[1]}`;
  }
  if (difference.count === 0) return null;
  const { left, top, right, bottom } = difference.box!;
  return `${name}: ${difference.count} pixels differ by more than ${tolerance} level from the baseline, the largest by ${difference.largest} (within x ${left}–${right}, y ${top}–${bottom})`;
}
