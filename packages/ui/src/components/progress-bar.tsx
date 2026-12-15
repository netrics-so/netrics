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
  /**
   * `ok` once reached: the fill in --ok and a tick before the text. The
   * caller sets it (Goals: the goal is reached); a value of 1 alone does
   * not.
   */
  tone?: "default" | "ok";
  /**
   * The value in words, read as the value ("83 %", "8,300 of 10,000 €",
   * "No data"). Up to 7 characters it sits beside the bar in a slot of
   * one width (tabular figures), so bars in a column line up; longer, it
   * goes under the bar. Without it a screen reader hears the percentage.
   */
  valueText?: string;
  /** `small` in a table cell, `medium` (the default) on its own. */
  size?: "small" | "medium";
} & NativeAttributes;

/**
 * How many characters the value slot beside the bar holds: a percent up
 * to "1,000 %" (and "1.000 %"), in tabular figures; one ch is one figure.
 * A longer text ("8,300 of 10,000 €", "Keine Daten") goes under the bar.
 */
const SLOT_CHARS = 7;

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
 * A value text of up to 7 characters sits beside the bar in a slot of
 * one width (7 figures and the tick's room, right-aligned), so the bars
 * of a column (Goals' Progress) have equal tracks and compare; a longer
 * text wraps under the bar at full width.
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
  // A short text sits in a slot of one width beside the bar, so bars in a
  // column keep equal tracks; a longer one goes under the bar.
  const long = valueText !== undefined && [...valueText].length > SLOT_CHARS;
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
      data-long={long ? "" : undefined}
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
    >
      <span
        data-slot="progress-bar-track"
        className={cn(
          "relative block min-w-16 flex-1 overflow-hidden rounded-full",
          size === "small" ? "h-1.5" : "h-2",
          // Unknown: a dashed edge at 3:1 (--ink-faint), seen at 6 px too.
          unknown ? "border border-dashed border-ink-faint" : "bg-line",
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
            "flex items-center gap-1 tabular-nums",
            long
              ? "max-w-full min-w-0 basis-full break-words"
              : // The tick's room (14 px + 4 px) and 7 figures: "1,000 %".
                "w-[calc(7ch+1.125rem)] shrink-0 justify-end whitespace-nowrap",
            // One weight on the slot: `ch` follows the font, so the slot is
            // as wide for "No data" as for "100 %".
            "font-[560]",
            size === "small" ? "text-[13px] leading-5" : "text-sm leading-5",
            unknown ? "text-ink-muted" : "text-ink",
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
          <span className={cn("min-w-0", unknown && "font-normal")}>
            {valueText}
          </span>
        </span>
      ) : null}
    </div>
  );
}
