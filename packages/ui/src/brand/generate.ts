/*
 * Turns the copies of netrics-so/brand's SVG files in this folder into
 * `generated.ts` (README "Tokens", "Logo"): their viewBox and paths as
 * data, so `Logo` draws them inline without a request and without anyone
 * typing path data by hand. The copies stay byte for byte what the brand
 * repository has (`manifest.json`, `brand.test.ts`); this reads them, it
 * never changes a colour or a shape.
 *
 * `pnpm --filter @netrics/ui brand:generate` runs it through
 * `scripts/generate-brand.ts`; `brand.test.ts` runs it in memory and
 * compares with the file.
 */

export interface BrandPath {
  /** The copy's fill, as it is in the file. */
  fill: string;
  fillRule?: "evenodd";
  transform?: string;
  d: string;
}

export interface BrandArt {
  /** minX, minY, width, height. */
  viewBox: readonly [number, number, number, number];
  /**
   * The first tile's box (x, y, width, height): the outline of the first
   * path's first shape. The brand's clear space is a quarter of its
   * height.
   */
  tile: readonly [number, number, number, number];
  /** The index of the first path of the last tile (a tile's outline is an even-odd path; a board's split line follows it). */
  lastTile: number;
  /**
   * The last tile's split line, top and bottom (y), where the copy draws
   * it as a path of its own after the tile (the board's tiles); null
   * when the split is a gap inside the tile's outline. The flip turns
   * the halves above and below it.
   */
  split: readonly [number, number] | null;
  paths: readonly BrandPath[];
}

export interface BrandCopy {
  /** The file's name in this folder, e.g. `netrics-symbol.svg`. */
  file: string;
  text: string;
}

const N = String.raw`-?\d*\.?\d+`;
const RECTANGLE = new RegExp(`^M${N} ${N}H${N}V${N}H${N}Z$`);
const ELEMENT = /<\/?([a-zA-Z][\w-]*)/g;
const ATTRIBUTE = /([a-zA-Z][\w:-]*)="([^"]*)"/g;

function attributes(source: string): Map<string, string> {
  return new Map(
    [...source.matchAll(ATTRIBUTE)].map((match) => [match[1]!, match[2]!]),
  );
}

/** The bounding box of the first closed shape of a path (absolute M, L, H, V, A and Z only). */
function firstShapeBox(d: string): [number, number, number, number] {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const xs: number[] = [];
  const ys: number[] = [];
  let x = 0;
  let y = 0;
  let index = 0;
  const number = () => {
    const value = Number(tokens[index++]);
    if (!Number.isFinite(value)) throw new Error(`Unreadable path: ${d}`);
    return value;
  };
  const visit = () => {
    xs.push(x);
    ys.push(y);
  };
  let command = "";
  while (index < tokens.length) {
    const token = tokens[index]!;
    if (/[a-zA-Z]/.test(token)) {
      command = token;
      index++;
      if (command === "Z") break;
    }
    switch (command) {
      case "M":
      case "L":
        x = number();
        y = number();
        break;
      case "H":
        x = number();
        break;
      case "V":
        y = number();
        break;
      case "A":
        // rx ry rotation large-arc sweep x y: the brand's corners are
        // quarter circles inside the box of their end points.
        index += 5;
        x = number();
        y = number();
        break;
      default:
        throw new Error(`The tile outline uses "${command}": ${d}`);
    }
    visit();
  }
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return [minX, minY, Math.max(...xs) - minX, Math.max(...ys) - minY];
}

/** One copy as data. Throws on anything but an svg with a title and paths. */
export function readBrandSvg(text: string): BrandArt {
  const elements = new Set(
    [...text.matchAll(ELEMENT)].map((match) => match[1]!),
  );
  for (const name of elements)
    if (!["svg", "title", "path"].includes(name))
      throw new Error(`Unexpected <${name}> in a brand copy`);
  const svg = /<svg\b([^>]*)>/.exec(text)?.[1];
  const box = attributes(svg ?? "")
    .get("viewBox")
    ?.split(/[\s,]+/)
    .map(Number);
  if (!box || box.length !== 4 || box.some((n) => !Number.isFinite(n)))
    throw new Error("A brand copy without a viewBox");
  const paths = [...text.matchAll(/<path\b([^>]*?)\/?>/g)].map((match) => {
    const attrs = attributes(match[1]!);
    for (const name of attrs.keys())
      if (!["fill", "fill-rule", "transform", "d"].includes(name))
        throw new Error(`Unexpected attribute ${name} on a brand path`);
    const fill = attrs.get("fill");
    const d = attrs.get("d");
    if (!fill || !d) throw new Error("A brand path without fill or d");
    const fillRule = attrs.get("fill-rule");
    if (fillRule !== undefined && fillRule !== "evenodd")
      throw new Error(`Unexpected fill-rule ${fillRule}`);
    const transform = attrs.get("transform");
    return {
      fill,
      ...(fillRule ? { fillRule } : {}),
      ...(transform ? { transform } : {}),
      d,
    } satisfies BrandPath;
  });
  if (paths.length === 0) throw new Error("A brand copy without paths");
  const tiles = paths.flatMap((path, i) => (path.fillRule ? [i] : []));
  const lastTile = tiles.at(-1) ?? 0;
  // A split line is a plain rectangle drawn after the tile (the board);
  // the lockup's wordmark, also after its tile, is not one.
  const band = paths
    .slice(lastTile + 1)
    .find(
      (path) => !path.fillRule && !path.transform && RECTANGLE.test(path.d),
    );
  const bandBox = band ? firstShapeBox(band.d) : null;
  return {
    viewBox: box as [number, number, number, number],
    tile: firstShapeBox(paths[0]!.d),
    lastTile,
    split: bandBox ? [bandBox[1], bandBox[1] + bandBox[3]] : null,
    paths,
  };
}

/** The art's name: the file's name without `.svg`. */
const artName = (file: string) => file.replace(/\.svg$/, "");

/** The text of `generated.ts` for these copies, in file-name order. */
export function generateBrandModule(copies: readonly BrandCopy[]): string {
  const sorted = [...copies]
    .filter((copy) => copy.file.endsWith(".svg"))
    .sort((a, b) => a.file.localeCompare(b.file, "en"));
  const entries = sorted.map(
    (copy) =>
      `  ${JSON.stringify(artName(copy.file))}: ${JSON.stringify(readBrandSvg(copy.text))},`,
  );
  return [
    "// Generated from the copies of netrics-so/brand in this folder by",
    "// `pnpm --filter @netrics/ui brand:generate` (src/brand/generate.ts).",
    "// Do not edit: copy the file again and run the script.",
    'import type { BrandArt } from "./generate";',
    "",
    "export const BRAND_ART = {",
    ...entries,
    "} as const satisfies Record<string, BrandArt>;",
    "",
    "export type BrandArtName = keyof typeof BRAND_ART;",
    "",
  ].join("\n");
}
