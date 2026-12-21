import type { CSSProperties } from "react";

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
  /** board only: the last tile flips once when it mounts (0.8 s, motion-safe only). */
  flip?: boolean;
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
      {flip ? (
        <>
          {art.paths.slice(0, art.lastTile).map(draw)}
          <g className="origin-center transform-fill motion-safe:animate-flip">
            {art.paths
              .slice(art.lastTile)
              .map((path, i) => draw(path, art.lastTile + i))}
          </g>
        </>
      ) : (
        art.paths.map(draw)
      )}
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
  className,
  ...native
}: LogoProps) {
  const cuts =
    tone === "on-brand" ? [CUTS[variant].onBrand] : CUTS[variant].auto;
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
      className={cn(
        "inline-block shrink-0 align-middle leading-none",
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
