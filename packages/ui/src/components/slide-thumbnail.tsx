import type { CSSProperties, ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

/*
 * A schematic of a dashboard slide: the theme's background with each
 * widget as a stub at its place. A dashboard's colours are data (its
 * theme), not tokens, so they arrive as props and are set as CSS
 * variables on the root; every part draws with those variables only. The
 * package knows nothing of dashboards, formats or widgets: the caller
 * turns a slide into stubs in percent (the app's `slideStubs()`).
 *
 * This is not the Studio canvas or TV mode (tv.css, the `--t-*`
 * variables): it shares no code or CSS with the dashboard surfaces.
 */

/**
 * One widget of the slide, in percent of the slide's widget area: the
 * slide less a built-in 5 % margin on each side (the caller maps the
 * dashboard's grid to 0–100 % and adds no padding).
 */
export type SlideStub = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** What is drawn inside: a line chart, bars, lines of text, or nothing. */
  kind?: "plain" | "chart" | "bars" | "text";
  /** Drawn quieter, between surface and background (text, an image). */
  quiet?: boolean;
};

/** The dashboard theme's colours (data, as CSS colour strings). */
export type SlideColors = {
  background: string;
  surface: string;
  border: string;
  /** Charts and bars; the border colour when there is none. */
  accent?: string;
};

export type SlideThumbnailProps = {
  /** The slide's width over its height (16 / 9, 9 / 16, 21 / 9). */
  aspectRatio: number;
  colors: SlideColors;
  stubs: readonly SlideStub[];
  /** On top, at the end: "3 slides". */
  badge?: ReactNode;
  /** Over the whole slide, on a scrim: "Offline". */
  overlayLabel?: string;
  /** `default`: as wide as its container; `small`: the 40 px icon slot of a Flyout. */
  size?: "default" | "small";
  /**
   * A slide without stubs is drawn as an empty slide: its widget area
   * as one quiet panel with a dashed edge in the theme's border colour,
   * so it does not read as a dark block (a card's picture). Off, it is the background alone
   * (the Studio's rail, where the slide is being made).
   */
  markEmpty?: boolean;
} & NativeAttributes;

/** The box every slide is drawn in: 16:9, whatever the slide's format. */
const BOX_RATIO = 16 / 9;

/** Percent, to three decimals: stable markup on server and client. */
const percent = (value: number) => `${Number(value.toFixed(3))}%`;

/**
 * The slide's width and height inside the 16:9 box, in percent: a wider
 * format fills the width, a narrower one the height (letterboxed).
 */
function frameOf(aspectRatio: number): { width: number; height: number } {
  const ratio =
    aspectRatio > 0 && Number.isFinite(aspectRatio) ? aspectRatio : BOX_RATIO;
  return ratio >= BOX_RATIO
    ? { width: 100, height: (BOX_RATIO / ratio) * 100 }
    : { width: (ratio / BOX_RATIO) * 100, height: 100 };
}

/** The surface of a stub, the quieter one between surface and background. */
const SURFACE = "bg-(--slide-surface)";
const QUIET =
  "bg-[color-mix(in_srgb,var(--slide-surface)_60%,var(--slide-background))]";
/** Radii in the drawing: a fraction of the small radius (a slide is tiny). */
const STUB_RADIUS = "rounded-[calc(var(--radius-small)/3)]";

/** What a stub of `kind` shows inside its box. */
function StubMarks({ kind }: { kind: NonNullable<SlideStub["kind"]> }) {
  if (kind === "chart")
    return (
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="absolute top-[30%] left-[14%] h-[48%] w-[72%] overflow-visible"
      >
        <polyline
          points="0,34 20,26 40,30 60,14 80,18 100,4"
          fill="none"
          stroke="var(--slide-accent)"
          strokeWidth="1.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  if (kind === "bars")
    return (
      <span className="absolute inset-x-[16%] top-[30%] bottom-[20%] flex items-end gap-[12%]">
        {[55, 85, 40, 70].map((height) => (
          <span
            key={height}
            className="flex-1 rounded-t-[1px] bg-(--slide-accent) opacity-70"
            style={{ height: `${height}%` }}
          />
        ))}
      </span>
    );
  if (kind === "text")
    return (
      <>
        {[
          [30, 72],
          [50, 56],
          [70, 64],
        ].map(([top, width]) => (
          <span
            key={top}
            className="absolute left-[14%] h-px bg-(--slide-border)"
            style={{ top: `${top}%`, width: `${width}%` }}
          />
        ))}
      </>
    );
  return null;
}

/**
 * A dashboard slide, drawn schematically in its own theme's colours
 * inside a 16:9 box (another format letterboxed). Decorative
 * (`aria-hidden`): the caller names the thing it belongs to, and says in
 * words what the badge and overlay show.
 */
export function SlideThumbnail({
  aspectRatio,
  colors,
  stubs,
  badge,
  overlayLabel,
  size = "default",
  markEmpty = false,
  ...native
}: SlideThumbnailProps) {
  const frame = frameOf(aspectRatio);
  const letterboxed = frame.width < 100 || frame.height < 100;
  const small = size === "small";
  return (
    <div
      {...native}
      aria-hidden="true"
      data-slot="slide-thumbnail"
      data-size={size}
      className={cn(
        "relative isolate flex aspect-video shrink-0 items-center justify-center overflow-hidden bg-(--slide-background)",
        small
          ? "w-10 rounded-[calc(var(--radius-small)/2)]"
          : "w-full rounded-small",
      )}
      style={
        {
          "--slide-background": colors.background,
          "--slide-surface": colors.surface,
          "--slide-border": colors.border,
          "--slide-accent": colors.accent ?? colors.border,
        } as CSSProperties
      }
    >
      <div
        data-slot="slide-thumbnail-frame"
        data-letterboxed={letterboxed || undefined}
        className={cn(
          "relative",
          // The slide's own edge, where it does not meet the box's.
          letterboxed &&
            "outline outline-1 -outline-offset-1 outline-dashed outline-(--slide-border)",
        )}
        style={{ width: percent(frame.width), height: percent(frame.height) }}
      >
        <div className="absolute inset-[5%]">
          {markEmpty && stubs.length === 0 ? (
            <span
              data-slot="slide-thumbnail-empty"
              className={cn(
                "absolute inset-0 border border-dashed border-(--slide-border)",
                STUB_RADIUS,
                QUIET,
              )}
            />
          ) : null}
          {stubs.map((stub, index) => {
            const kind = stub.kind ?? "plain";
            return (
              <span
                // Stubs have no identity of their own; the list is redrawn whole.
                key={index}
                data-slot="slide-thumbnail-stub"
                data-kind={kind}
                data-quiet={stub.quiet || undefined}
                className={cn(
                  "absolute box-border",
                  small ? "p-px" : "p-[2px]",
                )}
                style={{
                  left: percent(stub.left),
                  top: percent(stub.top),
                  width: percent(stub.width),
                  height: percent(stub.height),
                }}
              >
                <span
                  className={cn(
                    "relative block size-full border border-(--slide-border)",
                    STUB_RADIUS,
                    stub.quiet ? QUIET : SURFACE,
                  )}
                >
                  {small ? null : <StubMarks kind={kind} />}
                </span>
              </span>
            );
          })}
        </div>
      </div>
      {overlayLabel ? (
        <span
          data-slot="slide-thumbnail-overlay"
          className="absolute inset-0 grid place-items-center bg-scrim"
        >
          {small ? null : (
            <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs leading-4 font-semibold text-ink shadow-pill">
              {overlayLabel}
            </span>
          )}
        </span>
      ) : null}
      {badge && !small ? (
        <span
          data-slot="slide-thumbnail-badge"
          className="absolute end-2 top-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-surface px-2 py-0.5 text-[11px] leading-4 font-semibold text-ink tabular-nums shadow-pill"
        >
          {badge}
        </span>
      ) : null}
    </div>
  );
}
