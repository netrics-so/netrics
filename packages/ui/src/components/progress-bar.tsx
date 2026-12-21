import { Fragment } from "react";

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
   * `ok` once reached: the fill in --ok and a tick before the value text.
   * The caller sets it (Goals: the goal is reached); a value of 1 alone
   * does not. Give it a `valueText` too: the tick sits in the text, so
   * without one the tone is told by the colour alone.
   */
  tone?: "default" | "ok";
  /**
   * The value in words, read as the value ("83 %", "8,300 of 10,000 €",
   * "No data"). Up to 7 characters it sits beside the bar (from 10 rem),
   * longer it goes under; the track is the same length either way, and
   * without a text. Without it a screen reader hears the percentage.
   */
  valueText?: string;
  /** `small` in a table cell; `default` on its own. */
  size?: "default" | "small";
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
 * tick and the text too, not by the colour alone (with a `valueText`,
 * which holds the tick); unknown is a dashed
 * track without a fill, so it never reads as 0 %. The fill's width moves
 * on the motion tokens: with reduced motion it does not animate.
 *
 * One layout for a column (Goals' Progress), so every track has the
 * same length and place whatever its text: a size container inside the
 * bar decides, and the rows of a column are equally wide. The bar is 12
 * rem wide where its place sizes to its content (a DataTable "content"
 * column) and down to 1 rem where there is no room. From 10 rem the
 * track is followed by a slot of one width (7 tabular figures and a
 * tick's room); a text of up to 7 characters sits in it, right-aligned;
 * a longer one ("Keine Daten") goes under the track, ending with the
 * slot; without a text the slot stays empty. Narrower than 10 rem (a
 * phone's table cell) the track takes the width and every text is on its
 * own line under it, at the start.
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
  size = "default",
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
      className="grid min-w-0"
    >
      {/* The bar's own widths, for a place that sizes to its content (a
          DataTable content column): twelve 1 rem pieces with a break
          between each, so 12 rem when there is room (the slot layout
          holds) and down to 1 rem when there is not (a phone's cell).
          Invisible, no height. The container below has no width of its
          own (inline-size containment). */}
      <span
        aria-hidden="true"
        data-slot="progress-bar-size"
        className="invisible col-start-1 row-start-1 block h-0 overflow-hidden"
      >
        {Array.from({ length: 12 }, (_, i) => (
          <Fragment key={i}>
            {i > 0 ? <wbr /> : null}
            <span className="inline-block w-4" />
          </Fragment>
        ))}
      </span>
      {/* A size container: every bar of a column has the same width, so
          the whole column takes one layout. */}
      <span className="@container col-start-1 row-start-1 block min-w-0">
        <span
          data-slot="progress-bar-grid"
          className={cn(
            "grid grid-cols-1 items-center gap-y-1",
            // From 10 rem: the track, then the slot's column, kept also when
            // it is empty or the text goes under (equal tracks in a column).
            // The slot: 7 tabular figures and the tick's room (14 + 4 px).
            "@min-[10rem]:grid-cols-[minmax(0,1fr)_calc(7ch+1.125rem)] @min-[10rem]:gap-x-3",
            // The slot's font on the grid: `ch` follows it, so the slot is
            // one width whatever the text and its weight.
            "font-[560] tabular-nums",
            size === "small" ? "text-[13px] leading-5" : "text-sm leading-5",
          )}
        >
          <span
            data-slot="progress-bar-track"
            className={cn(
              "relative col-start-1 row-start-1 block overflow-hidden rounded-full",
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
                // Narrower than 10 rem: every text on its own line under the
                // track, at the start.
                "col-start-1 row-start-2 justify-start",
                "flex min-w-0 items-center gap-1",
                long
                  ? // Under the track at every width, ending with the slot.
                    "break-words @min-[10rem]:col-span-2 @min-[10rem]:justify-end @min-[10rem]:text-end"
                  : "whitespace-nowrap @min-[10rem]:col-start-2 @min-[10rem]:row-start-1 @min-[10rem]:justify-end",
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
        </span>
      </span>
    </div>
  );
}
