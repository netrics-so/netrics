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
