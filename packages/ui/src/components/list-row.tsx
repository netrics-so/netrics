import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type ListRowProps = NativeAttributes & {
  /**
   * The one row of its list that is chosen (the slide being previewed):
   * the subtle ground, a bar of ink at its start (Highlight in forced
   * colours), and `aria-current="true"`.
   */
  current?: boolean;
  /** Before the text: a picture (a SlideThumbnail in a box of its width) or a glyph. */
  leading?: ReactNode;
  /** The row's name, on one line (a `Truncate` inside for long text). */
  children: ReactNode;
  /** Under the name, muted and wrapping: marks, a duration, StatusChips. */
  description?: ReactNode;
  /**
   * After the row, outside its press area: its own controls (an "Edit"
   * IconButton). Never inside the button, which may hold no control.
   */
  trailing?: ReactNode;
  /**
   * Choosing the row (a click, Enter or Space): the row is a button with
   * the hover ground and the focus ring. Without it the row is static.
   */
  onSelect?: () => void;
  /** Layout only, never the look. */
  className?: string;
};

/*
 * A row of a plain list (review mode's slides): a picture, the name and
 * a muted line, with the fill on hover; the current row has the subtle
 * ground and a bar of ink at its start. Its name is its words; an
 * `aria-label` keeps them in their order (WCAG 2.5.3). Native
 * attributes (that label, an `id` to link to) reach the button, or
 * without `onSelect` the row's content.
 */
const MAIN = cn(
  "relative flex min-w-0 flex-1 items-center gap-3 rounded-small p-1.5 ps-2.5 text-start text-ink outline-none aria-[current]:bg-subtle",
  // The current row is told by a shape too, not by its faint ground
  // alone (about 1.04:1 on the surface): a bar of ink at its start, in
  // the row's wider start padding, clear of a leading picture (about
  // 16:1, WCAG 1.4.11). Forced colours replace grounds; the bar keeps
  // the system's selection colour.
  "before:absolute before:inset-y-2 before:start-0.5 before:hidden before:w-0.75 before:rounded-full before:bg-ink aria-[current]:before:block",
  "forced-colors:before:[forced-color-adjust:none] forced-colors:before:bg-system-selected",
);

const PRESSABLE =
  "cursor-pointer transition-colors duration-fast ease-standard hover:bg-fill focus-visible:focus-ring";

export function ListRow({
  current = false,
  leading,
  children,
  description,
  trailing,
  onSelect,
  className,
  ...native
}: ListRowProps) {
  const content = (
    <>
      {leading ? (
        <span data-slot="list-row-leading" className="flex shrink-0">
          {leading}
        </span>
      ) : null}
      {/* No width of its own (w-0): a long name is cut, never widens a
          list sized by its content. */}
      <span className="flex w-0 min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 gap-1 text-sm leading-5 font-medium">
          {children}
        </span>
        {description ? (
          <span
            data-slot="list-row-description"
            className="flex min-w-0 flex-wrap items-center gap-1 text-xs leading-4 text-ink-muted"
          >
            {description}
          </span>
        ) : null}
      </span>
    </>
  );
  const own = {
    ...native,
    "aria-current": current ? ("true" as const) : undefined,
    "data-slot": "list-row-main",
  };
  return (
    <div
      data-slot="list-row"
      className={cn("flex min-w-0 items-center gap-1", className)}
    >
      {onSelect ? (
        <button
          type="button"
          {...own}
          onClick={onSelect}
          className={cn(MAIN, PRESSABLE)}
        >
          {content}
        </button>
      ) : (
        <div {...own} className={MAIN}>
          {content}
        </div>
      )}
      {trailing}
    </div>
  );
}
