import { useId, type CSSProperties, type ReactNode } from "react";

import { BRAND_ART, type BrandArtName } from "../brand/generated";
import type { BrandArt } from "../brand/generate";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type LogoVariant = "symbol" | "horizontal" | "board";

export type LogoProps = {
  variant: LogoVariant;
  /**
   * auto (the default): the brand's colours on a light surface, and the
   * on-dark cut under the dark theme (chosen or the system's). on-brand:
   * paper on the brand's graphite (a brand surface, dark in both themes).
   */
  tone?: "auto" | "on-brand";
  /** Names the logo (an img with this name); without it it is decorative (aria-hidden). */
  label?: string;
  /** board only: the last tile flips once when it mounts, as the brand's flip does (0.8 s, motion-safe only). */
  flip?: boolean;
  /**
   * clear-space (the default): the box is the copy with its clear space
   * around it. tile: drawn the clear space's width towards the start, so
   * the first tile's start edge is on the box's start edge and lines up
   * with text beside or under it; the clear space then lies in the room
   * before the box (a pane's padding), which the caller keeps free.
   * Layout is unchanged: the box keeps its place and size.
   */
  align?: "clear-space" | "tile";
  /** The caller's width utility: the size, clear space included. */
  className?: string;
} & NativeAttributes;

/**
 * Which copy of netrics-so/brand each variant draws: [light surface,
 * dark surface] for tone auto (one entry when the same copy reads on
 * both), and the copy for tone on-brand.
 */
const CUTS: Record<
  LogoVariant,
  { auto: readonly BrandArtName[]; onBrand: BrandArtName }
> = {
  horizontal: {
    auto: ["netrics-horizontal", "netrics-horizontal-on-dark"],
    onBrand: "netrics-horizontal-on-dark",
  },
  // The orange tile reads on light and on dark surfaces alike.
  symbol: { auto: ["netrics-symbol"], onBrand: "netrics-symbol-paper" },
  board: { auto: ["netrics-board"], onBrand: "netrics-board-paper" },
};

/**
 * The room the brand's clear space (a quarter of the tile's height, on
 * every side) needs beyond the copy's own viewBox, in its units. A copy
 * may carry some of it already (the symbol's file has 36 units beside
 * the tile and 20 above and below it); its padding is the same on both
 * sides.
 */
export function logoClearSpace(art: BrandArt): {
  x: number;
  top: number;
  bottom: number;
} {
  const [minX, minY, , height] = art.viewBox;
  const [tileX, tileY, , tileHeight] = art.tile;
  const space = tileHeight / 4;
  return {
    x: Math.max(0, space - (tileX - minX)),
    top: Math.max(0, space - (tileY - minY)),
    bottom: Math.max(0, space - (minY + height - (tileY + tileHeight))),
  };
}

const percent = (value: number) => `${(value * 100).toFixed(4)}%`;

/**
 * The room before the first tile (clear space and the copy's own
 * padding beside the tile), as a share of the box's width.
 */
export function tileShift(art: BrandArt): number {
  const space = logoClearSpace(art);
  const total = art.viewBox[2] + 2 * space.x;
  return (space.x + (art.tile[0] - art.viewBox[0])) / total;
}

/**
 * The copy's width and margins as shares of the root's width (margins in
 * per cent resolve against it, vertical ones too): the root keeps the
 * copy's aspect ratio with the clear space around it, at any width.
 */
function layout(art: BrandArt): CSSProperties {
  const space = logoClearSpace(art);
  const total = art.viewBox[2] + 2 * space.x;
  return {
    width: percent(art.viewBox[2] / total),
    margin: `${percent(space.top / total)} ${percent(space.x / total)} ${percent(space.bottom / total)}`,
  };
}

/**
 * The brand's flip (BRAND.md "Motion", assets/motion/netrics-flip.svg
 * there): over the still tile, a copy of its top half falls to the split
 * line, then a copy of its bottom half lands from it, each half of
 * --dur-flip on the brand's two curves. The halves are the copy's own
 * tile path clipped above and below the split line the copy draws; no
 * path is drawn here. At rest, and under reduced motion (the classes are
 * motion-safe only), the top flap lies on the tile and the bottom flap is
 * folded away: the still tile.
 */
function Flip({
  art,
  id,
  draw,
}: {
  art: BrandArt;
  id: string;
  draw: (path: BrandArt["paths"][number], key: number) => ReactNode;
}) {
  const [, tileY, , tileHeight] = art.tile;
  const [splitTop, splitBottom] = art.split!;
  const above = (splitTop - tileY) / tileHeight;
  const below = (splitBottom - tileY) / tileHeight;
  // The hinge: the middle of the split line, in the tile's own box.
  const origin: CSSProperties = {
    transformOrigin: `50% ${percent((above + below) / 2)}`,
  };
  const tile = art.paths[art.lastTile]!;
  return (
    <>
      <defs>
        <clipPath id={`${id}-top`} clipPathUnits="objectBoundingBox">
          <rect x="0" y="0" width="1" height={above} />
        </clipPath>
        <clipPath id={`${id}-bottom`} clipPathUnits="objectBoundingBox">
          <rect x="0" y={below} width="1" height={1 - below} />
        </clipPath>
      </defs>
      <g
        data-slot="logo-flap"
        data-flap="fall"
        className="transform-fill motion-safe:animate-flip-fall"
        style={origin}
      >
        <g clipPath={`url(#${id}-top)`}>{draw(tile, 0)}</g>
      </g>
      <g
        data-slot="logo-flap"
        data-flap="land"
        className="scale-y-0 transform-fill motion-safe:animate-flip-land"
        style={origin}
      >
        <g clipPath={`url(#${id}-bottom)`}>{draw(tile, 0)}</g>
      </g>
    </>
  );
}

function Art({
  name,
  flip,
  className,
}: {
  name: BrandArtName;
  flip: boolean;
  className?: string;
}) {
  const art: BrandArt = BRAND_ART[name];
  // Clip paths need ids unique on the page: one per drawn copy.
  const id = `logo-${useId().replace(/[^\w-]/g, "")}`;
  const draw = (path: BrandArt["paths"][number], key: number) => (
    <path
      key={key}
      fill={path.fill}
      fillRule={path.fillRule}
      transform={path.transform}
      d={path.d}
    />
  );
  return (
    <svg
      data-slot="logo-art"
      data-art={name}
      viewBox={art.viewBox.join(" ")}
      aria-hidden="true"
      focusable="false"
      className={cn("block h-auto", className)}
      style={layout(art)}
    >
      {art.paths.map(draw)}
      {flip && art.split ? <Flip art={art} id={id} draw={draw} /> : null}
    </svg>
  );
}

/**
 * The netrics logo (BRAND.md in netrics-so/brand): the symbol, the
 * horizontal lockup or the name in tiles, drawn from byte-identical
 * copies of the brand's files (src/brand/, generated.ts), never redrawn
 * or recoloured here. The size comes from the caller's width utility;
 * the component keeps the copy's aspect ratio and the brand's clear
 * space around it, and nothing else: the minimum sizes (lockup 110 px
 * wide, symbol 28 px) are the caller's to respect. A server component.
 */
export function Logo({
  variant,
  tone = "auto",
  label,
  flip = false,
  align = "clear-space",
  className,
  ...native
}: LogoProps) {
  const cuts =
    tone === "on-brand" ? [CUTS[variant].onBrand] : CUTS[variant].auto;
  // The clear space before the first tile, as a share of the box's width
  // (the same for every cut of a variant).
  const shift = align === "tile" ? tileShift(BRAND_ART[cuts[0]!]) : undefined;
  const flips = flip && variant === "board";
  return (
    <span
      data-slot="logo"
      data-variant={variant}
      data-tone={tone}
      {...(label
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true })}
      {...native}
      data-align={align}
      style={
        shift
          ? ({ "--logo-shift": percent(shift) } as CSSProperties)
          : undefined
      }
      className={cn(
        "inline-block shrink-0 align-middle leading-none",
        shift &&
          "[translate:calc(var(--logo-shift)*-1)_0] rtl:[translate:var(--logo-shift)_0]",
        className,
      )}
    >
      {cuts.map((name, index) => (
        <Art
          key={name}
          name={name}
          flip={flips}
          className={
            cuts.length === 1
              ? undefined
              : index === 0
                ? "dark:hidden"
                : "hidden dark:block"
          }
        />
      ))}
    </span>
  );
}
