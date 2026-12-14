import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";

export type ProgressBarProps = {
  /**
   * How far, from 0 to 1. Below 0 draws an empty bar and above 1 a full
   * one (a goal at 140 % is full, its text says 140 %); null: unknown
   * (a goal with no data), drawn as an empty dashed track.
   */
  value: number | null;
  /** Its accessible name: what is measured ("Sales goal"). */
  label: string;
  /** `ok` once reached: the fill in --ok and a tick before the text. */
  tone?: "default" | "ok";
  /**
   * The value in words, shown beside the bar in tabular figures and
   * read as the value ("83 %", "8,300 of 10,000 €", "No data"). Without
   * it a screen reader hears the percentage.
   */
  valueText?: string;
  /** `small` in a table cell, `medium` (the default) on its own. */
  size?: "small" | "medium";
} & NativeAttributes;

/**
 * The percent a screen reader hears: whole, rounded down, so a goal at
 * 99.9 % is never announced as 100 before it is reached (0.29 is 29,
 * not 28: the float error is absorbed first). Clamped to 0…100.
 */
function percentOf(value: number): number {
  if (!Number.isFinite(value)) return value > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, Math.floor(value * 100 + 1e-9)));
}

/**
 * A value as a share of a whole (a goal's progress): a rounded track with
 * a fill, and the value in words beside it. `role="progressbar"` from 0 to
 * 100 with `aria-valuenow` (whole percent, clamped) unless unknown, and
 * `aria-valuetext` from `valueText`. Reached (`tone="ok"`) is told by a
 * tick and the text too, not by the colour alone; unknown is a dashed
 * track without a fill, so it never reads as 0 %. The fill's width moves
 * on the motion tokens: with reduced motion it does not animate.
 *
 * The track is --line on any surface, the fill the accent (ink until an
 * accent is chosen) or --ok: both stand out from the track and the page.
 * A server component.
 */
export function ProgressBar({
  value,
  label,
  tone = "default",
  valueText,
  size = "medium",
  ...native
}: ProgressBarProps) {
  const unknown = value === null || Number.isNaN(value);
  const percent = unknown ? null : percentOf(value);
  // The fill's width: the exact share, clamped (37.5 % draws 37.5 %).
  const width = unknown
    ? 0
    : Math.min(
        1,
        Math.max(0, Number.isFinite(value) ? value : value > 0 ? 1 : 0),
      );
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      aria-valuetext={valueText}
      {...native}
      data-slot="progress-bar"
      data-size={size}
      data-tone={tone}
      data-unknown={unknown ? "" : undefined}
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
    >
      <span
        data-slot="progress-bar-track"
        className={cn(
          "relative block min-w-16 flex-[1_1_5rem] overflow-hidden rounded-full",
          size === "small" ? "h-1.5" : "h-2",
          unknown ? "border border-dashed border-line-strong" : "bg-line",
        )}
      >
        {unknown ? null : (
          <span
            data-slot="progress-bar-fill"
            className={cn(
              "absolute inset-y-0 start-0 block rounded-full",
              "transition-[width] duration-slow ease-standard",
              tone === "ok" ? "bg-ok" : "bg-accent",
            )}
            style={{ width: `${Number((width * 100).toFixed(3))}%` }}
          />
        )}
      </span>
      {valueText ? (
        <span
          data-slot="progress-bar-value"
          className={cn(
            "flex max-w-full min-w-0 items-center gap-1 break-words tabular-nums",
            size === "small" ? "text-[13px] leading-5" : "text-sm leading-5",
            unknown ? "text-ink-muted" : "font-[560] text-ink",
          )}
        >
          {tone === "ok" && !unknown ? (
            <Icon
              name="check"
              size={14}
              strokeWidth={2.5}
              className="shrink-0 text-ok"
            />
          ) : null}
          <span className="min-w-0">{valueText}</span>
        </span>
      ) : null}
    </div>
  );
}
