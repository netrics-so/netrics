import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";
import { Truncate } from "./truncate";

export type StatTileTone = "default" | "ok" | "warning" | "error";

export type StatTileProps = NativeAttributes & {
  label: string;
  /**
   * Already formatted for the locale: text, or an element such as a
   * `<time>` that writes itself in the browser.
   */
  value: ReactNode;
  /**
   * The value's whole text for the title while it is cut, when `value` is
   * not plain text.
   */
  valueText?: string;
  /** Context for the value, such as the period. */
  description?: string;
  /**
   * A change against before, such as a StatusChip or "+12%". Nothing
   * interactive: in a filter tile it sits inside the button.
   */
  trend?: ReactNode;
  /**
   * A dot in the status colour before the label. The label says what the
   * figure counts ("Failing"); the colour only repeats it.
   */
  tone?: StatTileTone;
  /** A filter tile's state; only with `onPressedChange`. */
  pressed?: boolean;
  /**
   * Makes the tile a filter toggle: a button with aria-pressed, called
   * with the opposite of `pressed`.
   */
  onPressedChange?: (pressed: boolean) => void;
  /** Layout only (a grid span), never the tile's look. */
  className?: string;
};

const DOT: Record<Exclude<StatTileTone, "default">, string> = {
  ok: "bg-ok",
  warning: "bg-warn",
  error: "bg-bad",
};

const ROOT =
  "m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4";
const LABEL = "text-[13px] break-words text-ink-muted";
const VALUE =
  "m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums";
const FOOTER =
  "m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted";

/** The tone's dot, read by nobody: the label says the same. */
function Dot({ tone }: { tone: StatTileTone }) {
  if (tone === "default") return null;
  return (
    <span
      aria-hidden="true"
      data-slot="stat-tile-dot"
      className={cn(
        "me-1.5 inline-block size-2 rounded-full align-[0.05em]",
        DOT[tone],
      )}
    />
  );
}

/**
 * One figure with its label, as in the summary row of a page: a `<dl>`.
 *
 * With `onPressedChange` it is a filter tile instead: a toggle button
 * (aria-pressed) of the same look, its label, value and line as spans.
 * Pressed shows as the fill surface with a hairline, the label in ink and
 * a check mark beside it: not told by colour alone, and never the 2 px
 * focus ring, which stays focus's own. Put filter tiles in a
 * StatTileGroup named for what they filter.
 */
export function StatTile({
  label,
  value,
  valueText,
  description,
  trend,
  tone = "default",
  pressed = false,
  onPressedChange,
  className,
  ...native
}: StatTileProps) {
  const footer =
    description || trend ? (
      <>
        {trend}
        {description ? <span>{description}</span> : null}
      </>
    ) : null;
  const toned = tone === "default" ? {} : { "data-tone": tone };

  if (!onPressedChange)
    return (
      <dl
        data-slot="stat-tile"
        className={cn(ROOT, className)}
        {...toned}
        {...native}
      >
        <dt className={LABEL}>
          <Dot tone={tone} />
          {label}
        </dt>
        <dd className={VALUE}>
          <Truncate text={valueText}>{value}</Truncate>
        </dd>
        {footer ? <dd className={FOOTER}>{footer}</dd> : null}
      </dl>
    );

  return (
    <button
      {...native}
      {...toned}
      // After the caller's attributes: the toggle's own state and slot
      // cannot be overridden.
      type="button"
      data-slot="stat-tile"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        ROOT,
        "w-full cursor-pointer text-start",
        "transition-[background-color,box-shadow] duration-fast ease-standard",
        // Focus is the only 2 px outline, pressed or not.
        "outline-none focus-visible:focus-ring",
        // Pressed: the fill, a 1 px hairline inside the tile (the grid's
        // gap stays even), the label in ink and a check mark. None of it
        // depends on the accent's hue.
        pressed
          ? "bg-fill ring-1 ring-line-strong ring-inset"
          : "hover:bg-subtle",
        className,
      )}
    >
      <span className="flex min-w-0 items-start justify-between gap-2">
        {/* A whole-pixel line (20 px, not the inherited 19.5), so a row
            of tiles never puts what follows on a half pixel. */}
        <span className={cn(LABEL, "min-w-0 leading-5", pressed && "text-ink")}>
          <Dot tone={tone} />
          {label}
        </span>
        {pressed ? (
          <Icon
            name="check"
            size={16}
            data-slot="stat-tile-check"
            className="mt-px shrink-0 text-ink"
          />
        ) : null}
      </span>
      <span className={cn(VALUE, "block")}>
        <Truncate text={valueText}>{value}</Truncate>
      </span>
      {footer ? <span className={FOOTER}>{footer}</span> : null}
    </button>
  );
}

export type StatTileGroupProps = NativeAttributes & {
  /** What the tiles count or filter ("Filter sources"). */
  label: string;
  children: ReactNode;
};

/**
 * A row of StatTiles: a group named by `label`, one tile per row on
 * phones, two from 720 px, all in one row of equal columns from 1280 px
 * (two to five tiles).
 */
export function StatTileGroup({
  label,
  children,
  ...native
}: StatTileGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="stat-tile-group"
      {...native}
      className="grid min-w-0 grid-cols-1 gap-3 phone:grid-cols-2 wide:grid-flow-col wide:grid-cols-none wide:auto-cols-fr"
    >
      {children}
    </div>
  );
}
