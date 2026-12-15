import { Children, useId, type ReactNode } from "react";

import { callerElement } from "#lib/caller-element";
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

// Compact (tile-compact: in a group laid out compact, below 720 px): one
// line of 44 px or more: the mark (the tone's dot, or the check mark
// while pressed), the label, then the figure; the line
// under them leaves the sight (still read: the dl's own text, a toggle's
// description).
const ROOT = cn(
  "m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4",
  "tile-compact:min-h-11 tile-compact:flex-row tile-compact:items-center tile-compact:gap-2 tile-compact:rounded-control tile-compact:px-2.5 tile-compact:py-1.5",
);
// The label: the tone's dot, then its text, which wraps between words
// only (no hyphenation). A word wider than the line wraps inside on a
// large tile; on a compact one it is cut with an ellipsis, its whole
// text the title (Truncate) and still read whole.
const LABEL = cn(
  "flex min-w-0 items-baseline text-[13px] text-ink-muted",
  "tile-compact:flex-1 tile-compact:items-center tile-compact:leading-4",
);
const LABEL_TEXT =
  "flex-1 [--truncate-wrap:normal] hyphens-manual tile-compact:[overflow-wrap:normal]";
const VALUE = cn(
  "m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums",
  "tile-compact:mt-0 tile-compact:max-w-[40%] tile-compact:shrink-0 tile-compact:text-base tile-compact:leading-5 tile-compact:tracking-normal",
);
const FOOTER = cn(
  "m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted",
  "tile-compact:sr-only",
);

/** The tone's dot, read by nobody: the label says the same. */
function Dot({ tone }: { tone: StatTileTone }) {
  if (tone === "default") return null;
  return (
    <span
      aria-hidden="true"
      data-slot="stat-tile-dot"
      className={cn(
        // On the label's baseline, a hair above it, as an inline dot.
        // A compact tile shows it in its mark instead.
        "relative bottom-[0.05em] me-1.5 size-2 shrink-0 rounded-full tile-compact:hidden",
        DOT[tone],
      )}
    />
  );
}

/**
 * A compact tile's mark, before its label: one 14 px place for the
 * tone's dot or, while pressed, the check mark. Always there, drawn or
 * not, so pressing a tile moves nothing and the labels of a group start
 * at one line; the place of a check after the count would leave a word
 * such as "Fehlgeschlagen" no room on a 375 px phone (#1192 fix round 1).
 */
function Mark({ tone, pressed }: { tone: StatTileTone; pressed: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-slot="stat-tile-mark"
      className="me-1.5 hidden size-3.5 shrink-0 items-center justify-center tile-compact:flex"
    >
      {pressed ? (
        <Icon name="check" size={14} className="text-ink" />
      ) : tone === "default" ? null : (
        <span className={cn("size-2 rounded-full", DOT[tone])} />
      )}
    </span>
  );
}

/**
 * One figure with its label, as in the summary row of a page: a `<dl>`.
 *
 * With `onPressedChange` it is a filter tile instead: a toggle button
 * (aria-pressed) of the same look, its label, value and line as spans;
 * the line (description, trend) is the button's description
 * (aria-describedby), not part of its name. Pressed shows as the
 * selected surface with a 1.5 px line in the ink, the label in ink and
 * a check mark: not told by colour alone, and never the
 * 2 px focus ring, which stays focus's own (#1192). Put filter tiles in
 * a StatTileGroup named for what they filter.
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
  const footerId = useId();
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
          <Mark tone={tone} pressed={false} />
          <Dot tone={tone} />
          <Truncate className={LABEL_TEXT}>{label}</Truncate>
        </dt>
        <dd className={VALUE}>
          <Truncate text={valueText}>{value}</Truncate>
        </dd>
        {footer ? <dd className={FOOTER}>{footer}</dd> : null}
      </dl>
    );

  // The caller's description first, then the tile's own line.
  const describedBy =
    [native["aria-describedby"], footer ? footerId : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <button
      {...native}
      {...toned}
      // After the caller's attributes: the toggle's own state and slot
      // cannot be overridden.
      type="button"
      data-slot="stat-tile"
      aria-pressed={pressed}
      aria-describedby={describedBy}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        ROOT,
        "w-full cursor-pointer text-start",
        "transition-[background-color,box-shadow] duration-fast ease-standard",
        // Focus is the only 2 px outline (outside, with a gap), pressed
        // or not.
        "outline-none focus-visible:focus-ring",
        // Pressed: the selected surface, a 1.5 px line in the ink inside
        // the tile (the grid's gap stays even), the label in ink and a
        // check mark. None of it is the accent or a status colour, and
        // none of it moves anything: the label keeps its weight and the
        // check its place, drawn or not (#1192 fix round 1).
        pressed
          ? "bg-selected ring-[1.5px] ring-selected-line ring-inset"
          : "hover:bg-subtle",
        className,
      )}
    >
      {/* Compact, its parts are the tile's own line (contents): the
          mark (dot or check), the label, then the figure. */}
      <span className="flex min-w-0 items-start justify-between gap-2 tile-compact:contents">
        {/* A whole-pixel line (20 px, not the inherited 19.5), so a row
            of tiles never puts what follows on a half pixel. */}
        <span className={cn(LABEL, "leading-5", pressed && "text-ink")}>
          <Mark tone={tone} pressed={pressed} />
          <Dot tone={tone} />
          <Truncate className={LABEL_TEXT}>{label}</Truncate>
        </span>
        <Icon
          name="check"
          size={16}
          data-slot="stat-tile-check"
          className={cn(
            // A compact tile draws it in its mark instead.
            "mt-px shrink-0 text-ink tile-compact:hidden",
            // Its place is kept while not pressed: the label's width
            // never depends on the state.
            !pressed && "invisible",
          )}
        />
      </span>
      <span className={cn(VALUE, "block")}>
        <Truncate text={valueText}>{value}</Truncate>
      </span>
      {footer ? (
        // Read as the description (aria-describedby reads hidden text),
        // not a second time in the name.
        <span id={footerId} aria-hidden="true" className={FOOTER}>
          {footer}
        </span>
      ) : null}
    </button>
  );
}

/**
 * How a StatTileGroup lays out below 720 px. "auto" (default): compact
 * when every tile is a filter tile, else stacked. "compact": two tiles
 * per row, each one line of 44 px or more (label, figure, the check mark
 * in the mark before the label when pressed); description and trend leave the sight and stay the
 * tile's description. "stacked": one full tile per row (figures with a
 * description or trend).
 */
export type StatTilePhoneLayout = "auto" | "compact" | "stacked";

export type StatTileGroupProps = NativeAttributes & {
  /** What the tiles count or filter ("Filter sources"). */
  label: string;
  /**
   * Below 720 px (#1187). Default "auto": compact when every tile is a
   * filter tile. Set "compact" for filters beside a plain figure, and
   * for their loading skeleton, so it has the loaded group's shape.
   */
  phoneLayout?: StatTilePhoneLayout;
  children: ReactNode;
};

/**
 * Every child is a StatTile with onPressedChange (a filter tile). Read
 * through callerElement: a Server Component's tiles may arrive as lazy
 * references.
 */
function allFilterTiles(children: ReactNode): boolean {
  const items = Children.toArray(children);
  return (
    items.length > 0 &&
    items.every((item) => {
      const tile = callerElement<Partial<StatTileProps>>(item);
      return typeof tile?.props.onPressedChange === "function";
    })
  );
}

/**
 * A row of StatTiles: a group named by `label`, two per row from 720 px,
 * all in one row of equal columns from 1280 px (two to five tiles).
 * Below 720 px, by `phoneLayout`: compact, two one-line tiles per row,
 * so the list under a row of filters is on the first screen; or
 * stacked, one full tile per row.
 */
export function StatTileGroup({
  label,
  phoneLayout = "auto",
  children,
  ...native
}: StatTileGroupProps) {
  const compact =
    phoneLayout === "compact" ||
    (phoneLayout === "auto" && allFilterTiles(children));
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="stat-tile-group"
      {...native}
      data-phone-layout={compact ? "compact" : "stacked"}
      className={cn(
        "grid min-w-0 phone:grid-cols-2 phone:gap-3 wide:grid-flow-col wide:grid-cols-none wide:auto-cols-fr",
        compact ? "grid-cols-2 gap-2" : "grid-cols-1 gap-3",
      )}
    >
      {children}
    </div>
  );
}
