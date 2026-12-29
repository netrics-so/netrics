"use client";

import type { CSSProperties, ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import type { SortDirection } from "#lib/sort-rows";
import { narrowWidthStep, tableWidthStep } from "#lib/table-widths";

import { Icon } from "./icon";
import type { PageActionProps } from "./page-header";
import { Skeleton } from "./skeleton";
import { Truncate } from "./truncate";

/*
 * The parts of DataTable that do not depend on a row's type: the column
 * widths, the cell and row classes, the header cell with its sort button,
 * and the skeleton row shown while loading.
 */

/**
 * How a column takes width (README "Column widths"): "content" is as wide
 * as its widest value up to its maxWidth (15 rem), then wraps at a word,
 * and never takes spare width; "fill" shares the spare width with the
 * other fill columns, from its minWidth on, and cuts or wraps its text
 * inside, which never widens it.
 */
export type ColumnWidth = "content" | "fill";

/** What the parts read of a column (DataTableColumn without the row). */
export type Column = {
  id: string;
  label: string;
  priority?: "always" | "normal" | "low";
  role?: "primary" | "status";
  align?: "start" | "end";
  sortValue?: unknown;
  truncate?: unknown;
  description?: string;
  width?: ColumnWidth;
  minWidth?: number;
  maxWidth?: number;
  omittable?: boolean;
};

/** "fill" for the primary column and cut (truncate) ones, else "content". */
export function columnWidth(column: Column): ColumnWidth {
  return (
    column.width ??
    (column.role === "primary" || column.truncate ? "fill" : "content")
  );
}

const rem = (value: number) => `${value}rem`;

/** The row menu's column: its 40 px button and the frame's padding. */
const MENU_TRACK = "3.5rem";

/**
 * A column's grid track. Fill: at least minWidth (10 rem; the primary
 * column 12 rem or a quarter of the table, whichever is more), then a
 * share of the spare width (1fr), or up to maxWidth. Content: its widest
 * value up to maxWidth (15 rem), at least its longest word (cells and
 * header set that minimum). A table that scrolls has no width to share
 * out: fill columns get their least width (10 rem; more where the box is
 * wider than the columns), content columns their widest value.
 */
export function columnTrack(
  column: Column,
  overflow: TableOverflow = "cut",
  first = false,
): string {
  if (columnWidth(column) === "fill") {
    const primary = column.role === "primary" && overflow === "cut";
    const least = rem(column.minWidth ?? (primary ? 12 : 10));
    const min = primary ? `max(${least}, 25%)` : least;
    // First of several fill columns: up to its widest value, grown with
    // the content columns before the other fill columns share the rest.
    const max = column.maxWidth
      ? rem(column.maxWidth)
      : first
        ? "max-content"
        : "1fr";
    return `minmax(${min}, ${max})`;
  }
  if (overflow === "scroll") return "max-content";
  return `fit-content(${rem(column.maxWidth ?? 15)})`;
}

/**
 * The least width (rem) a column needs before the table gives it up
 * (README "Column widths"): for a fill column, minWidth or 12 (the
 * primary one) or 10; for a status or content column, what its header
 * needs on at most two lines (its longer half, estimated from its
 * length, with the sort icon and the cell's padding), and at least
 * minWidth, else 6 rem for a status and 4 rem for content. Give a
 * content column whose values are wider than its header (a mode, a
 * number) a minWidth.
 */
export function leastWidth(column: Column): number {
  if (columnWidth(column) === "fill")
    return column.minWidth ?? (column.role === "primary" ? 12 : 10);
  // A content column needs its header on two lines whatever its values.
  const header =
    longerHalf(column.label).length * HEADER_REM_PER_CHARACTER +
    CELL_PADDING_REM +
    (column.sortValue ? SORT_ICON_REM : 0);
  return Math.max(
    column.minWidth ?? (column.role === "status" ? 6 : 4),
    Math.round(header * 100) / 100,
  );
}

/**
 * The least width (rem) of a status column whose chips say one of
 * `labels`: the longest label (a 12 px semibold letter, on average), the
 * chip's padding and dot, and the cell's padding. Pass it as the status
 * column's minWidth, so the table stacks before a chip would be cut.
 */
export function chipLeastWidth(labels: readonly string[]): number {
  const longest = Math.max(0, ...labels.map((label) => label.length));
  return (
    Math.round(
      (longest * CHIP_REM_PER_CHARACTER + CHIP_PADDING_REM + CELL_PADDING_REM) *
        100,
    ) / 100
  );
}

const CHIP_REM_PER_CHARACTER = 0.4;
const CHIP_PADDING_REM = 2;

/**
 * The least width (rem) of the row-action column (#1307): its widest
 * label on a small button (a 13 px letter, on average; the button's
 * padding; its icon and gap, if any) and the cell's padding, at least
 * 4 rem. Measured like a status column's chips (chipLeastWidth), from
 * the actions the rows have (none while loading).
 */
export function actionLeastWidth(
  actions: readonly (PageActionProps | null)[],
): number {
  const widest = Math.max(
    0,
    ...actions.map((action) =>
      action
        ? action.label.length * ACTION_REM_PER_CHARACTER +
          ACTION_PADDING_REM +
          (action.icon ? ACTION_ICON_REM : 0)
        : 0,
    ),
  );
  return Math.max(4, Math.round((widest + CELL_PADDING_REM) * 100) / 100);
}

const ACTION_REM_PER_CHARACTER = 0.45;
const ACTION_PADDING_REM = 1.5;
const ACTION_ICON_REM = 1.375;

/** A 12 px medium header letter, on average, and the cell's padding. */
const HEADER_REM_PER_CHARACTER = 0.4;
const CELL_PADDING_REM = 2;
const SORT_ICON_REM = 1.25;

/** Gives way first: a low priority column beside the name and status. */
export const dropsFirst = (column: Column) =>
  !column.role && column.priority === "low";

/**
 * Never gives way: a column beside the name and status with priority
 * "always" (a dataset's switch). Stacked, its cell is a line of its own
 * under the row's lines.
 */
export const staysShown = (column: Column) =>
  !column.role && column.priority === "always";

/**
 * Shown on the row's line ("Header: value") while it is not a column:
 * every column but the primary, the status and those that never give
 * way, unless omittable.
 */
export const onRowLine = (column: Column) =>
  !column.role && !staysShown(column) && !column.omittable;

/** The row menu's width and the frame's wider edge padding, in rem. */
const MENU_REM = 3.5;
const EDGE_REM = 0.5;

/**
 * A stacked row's padding (1 rem each side) and the gap between the name
 * and the chip (0.75 rem): 2.75 rem, where the two cells' least widths
 * count 4 (their padding as columns, 2 rem each).
 */
const STACKED_SAVING_REM = 4 - 2.75;
/** The stacked menu: its 2.75 rem button and the gap before it. */
const STACKED_MENU_REM = 2.75 + 0.75;
/**
 * A name's least width beside its chip in a stacked row (with its
 * cell's padding, as leastWidth counts it): 8 rem, about 15 characters a
 * line. Stacked, a name wraps at a word and its other lines take the
 * row's whole width, so it needs less than its 12 rem as a column.
 */
const STACKED_NAME_REM = 8;

/**
 * The widths (rem, steps of TABLE_WIDTH_STEPS) below which a cut table
 * stacks its rows (`stack`: its non-low columns no longer fit at their
 * least widths) and below which its low priority columns give way
 * (`drop`: all columns no longer fit). A primary fill column also keeps a
 * quarter of the table. `need` is the unrounded width of all columns.
 * `narrow` (a step of NARROW_WIDTH_STEPS, null without a primary and a
 * status column): below it a stacked row's chip goes under the name.
 */
export function layoutWidths(
  columns: Column[],
  menu: boolean,
  /** The row-action column's least width (actionLeastWidth), or 0. */
  action = 0,
): { stack: number; drop: number; need: number; narrow: number | null } {
  const need = (shown: Column[]) => {
    const primary = shown.find(
      (column) => column.role === "primary" && columnWidth(column) === "fill",
    );
    const others =
      shown
        .filter((column) => column !== primary)
        .reduce((sum, column) => sum + leastWidth(column), 0) +
      action +
      (menu ? MENU_REM : 0) +
      EDGE_REM;
    if (!primary) return others;
    return Math.max(leastWidth(primary) + others, others / 0.75);
  };
  const all = need(columns);
  // Under `narrow` a stacked row puts its chip below the name (#1180):
  // the primary cell's least width (a name that wraps: 8 rem; a time
  // or another content column: its own) beside the widest chip (the
  // status column's least width, its minWidth) and the menu, per table,
  // so short chips ("Failed", "In use") stay beside the name on a phone
  // while long ones ("Anmeldung fehlgeschlagen") go below. A row action
  // is a line of its own there and takes no part.
  const primary = columns.find((column) => column.role === "primary");
  const status = columns.find((column) => column.role === "status");
  const narrow =
    primary && status
      ? narrowWidthStep(
          (columnWidth(primary) === "fill"
            ? STACKED_NAME_REM
            : leastWidth(primary)) +
            leastWidth(status) -
            STACKED_SAVING_REM +
            (menu ? STACKED_MENU_REM : 0),
        )
      : null;
  return {
    narrow,
    stack: tableWidthStep(
      need(columns.filter((column) => !dropsFirst(column))),
    ),
    drop: tableWidthStep(all),
    need: Math.round(all * 100) / 100,
  };
}

/**
 * The table's columns as CSS variables: --data-table-columns (all
 * columns, and at every width of a table that scrolls) and, where the
 * table is cut to fit, --data-table-columns-compact (without the low
 * priority columns, once they have given way). Stacked rows are their
 * own grids.
 */
/**
 * Whether the primary column comes first among the fill columns of
 * `columns`: it is a fill column and another one shares spare width
 * (1fr). Then the primary column grows to its widest value before
 * the others get any (a name is never cut while a connector or a
 * source keeps width beyond its least).
 */
export function nameFirst(columns: Column[]): boolean {
  return (
    columns.some(
      (column) =>
        column.role === "primary" &&
        columnWidth(column) === "fill" &&
        !column.maxWidth,
    ) &&
    columns.some(
      (column) =>
        column.role !== "primary" &&
        columnWidth(column) === "fill" &&
        !column.maxWidth,
    )
  );
}

export function columnTemplates(
  columns: Column[],
  overflow: TableOverflow,
  menu: boolean,
  /** A row-action column: its track (as wide as its widest button) before the menu's. */
  action = false,
): CSSProperties {
  // A cut table without a fill column keeps its rows the frame's width:
  // an empty track takes the spare width, before the menu (styles.css
  // places the menu cell in the last track).
  const filler =
    overflow === "cut" &&
    !columns.some((column) => columnWidth(column) === "fill");
  const template = (shown: Column[]) =>
    [
      ...shown.map((column) =>
        columnTrack(
          column,
          overflow,
          overflow === "cut" && column.role === "primary" && nameFirst(shown),
        ),
      ),
      ...(filler ? ["1fr"] : []),
      ...(action ? ["max-content"] : []),
      ...(menu ? [MENU_TRACK] : []),
    ].join(" ");
  return {
    "--data-table-columns": template(columns),
    ...(overflow === "cut"
      ? {
          "--data-table-columns-compact": template(
            columns.filter((column) => !dropsFirst(column)),
          ),
        }
      : {}),
  } as CSSProperties;
}

/**
 * How the table meets a box narrower than its columns: "cut" (default)
 * fits the box, cutting cells, letting columns give way and stacking its
 * rows as on a phone; "scroll" keeps every column at its least width and
 * the table form at every width, so the box around it scrolls sideways,
 * with the header held at the top of that box.
 */
export type TableOverflow = "cut" | "scroll";

/** Every cell of a table that scrolls. */
export const SCROLL_CELL =
  "min-w-0 px-4 py-2 align-middle first:pl-5 last:pr-5";

/**
 * A row, and the head and body, of a table that scrolls: they share the
 * table's grid columns (subgrid), cells centred in a row of at least
 * 44 px. A cut table's rows, cells and lines are laid out by the
 * component rules in styles.css ("DataTable layouts"), read from the
 * data attributes cellProps sets.
 */
export const rowGrid = (overflow: TableOverflow, header = false) =>
  overflow === "cut"
    ? undefined
    : cn(
        "col-span-full grid grid-cols-subgrid items-center",
        header ? "min-h-10" : "min-h-11",
      );

/** The head and body of a table that scrolls. */
export const groupGrid = (overflow: TableOverflow) =>
  overflow === "cut" ? undefined : "col-span-full grid grid-cols-subgrid";

/**
 * The data attributes the layout rules of a cut table read (styles.css):
 * where the cell sits in a stacked row (`data-place`), whether and when
 * its column gives way (`data-give`: "normal" when the rows stack, "low"
 * already when low priority columns give way), and how it takes width
 * (`data-width`).
 */
export type CellLayout = {
  "data-place"?: "primary" | "status" | "menu" | "detail" | "line" | "action";
  "data-give"?: "normal" | "low" | "narrow";
  "data-width"?: ColumnWidth;
  /** Cut to one line (truncate): never wider than its track for it. */
  "data-cut"?: "";
  /** On the header: the column's least width (rem), for journeys. */
  "data-least"?: number;
  /** On a fill column's header: its maxWidth (rem), for journeys. */
  "data-max"?: number;
};

export function cellLayout(
  column: Column,
  overflow: TableOverflow,
  part: "cell" | "header" = "cell",
): CellLayout {
  if (overflow === "scroll") return {};
  // A column that never gives way: stacked, its cell is a line of its
  // own; its header, like the others beside the name, is not shown then.
  const line = staysShown(column) && part === "cell";
  return {
    "data-place": column.role ?? (line ? "line" : undefined),
    // The Status header gives way where every chip goes under its name
    // (narrow, stacked): no column is left under it.
    "data-give":
      column.role === "status" && part === "header"
        ? "narrow"
        : column.role || line
          ? undefined
          : dropsFirst(column)
            ? "low"
            : "normal",
    "data-width": columnWidth(column),
    "data-cut": column.truncate ? "" : undefined,
    "data-least":
      part === "header"
        ? Math.round(leastWidth(column) * 100) / 100
        : undefined,
    "data-max":
      part === "header" && columnWidth(column) === "fill"
        ? column.maxWidth
        : undefined,
  };
}

export function cellClasses(
  column: Column,
  overflow: TableOverflow = "cut",
): string {
  if (overflow === "scroll")
    return cn(
      SCROLL_CELL,
      columnWidth(column) === "fill" ? "w-0 min-w-full" : "whitespace-nowrap",
      column.align === "end" ? "text-end tabular-nums" : "text-start",
      // A grid of values: every column in ink, so a quieter value (a
      // null) can stand apart.
      "text-ink",
    );
  return cn(
    "align-middle",
    // Content: wraps (a long token anywhere) rather than widen its track.
    columnWidth(column) === "content" && "[overflow-wrap:anywhere]",
    column.align === "end" ? "text-end tabular-nums" : "text-start",
    column.role !== "primary" && "text-ink-muted",
    column.role === "status" && "text-ink",
  );
}

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

/**
 * The longer half of a header split into two lines at the space that
 * balances them best ("Rows written": "written"); the whole of a
 * one-word header.
 */
export function longerHalf(header: string): string {
  const words = header.trim().split(/\s+/);
  let best = header;
  for (let index = 1; index < words.length; index++) {
    const first = words.slice(0, index).join(" ");
    const second = words.slice(index).join(" ");
    const longer = first.length >= second.length ? first : second;
    if (longer.length < best.length) best = longer;
  }
  return best;
}

export function HeaderCell({
  column,
  sorted,
  onSort,
  overflow = "cut",
}: {
  column: Column;
  sorted: SortDirection | null;
  onSort: () => void;
  overflow?: TableOverflow;
}) {
  const sortable = !!column.sortValue;
  const end = column.align === "end";
  const cut = overflow === "cut";
  // A content column's header (in a cut table) is on one line while the
  // table has room, and wraps, balanced, onto two lines when it is short
  // of space: invisible copies give the column its least width (the
  // longer half, on one line) and its natural width (the whole header up
  // to 7 rem of text, which a fit-content track grows to while there is
  // spare width; a longer header always wraps); the label takes none.
  const wraps = cut && columnWidth(column) === "content";
  const label = (
    <span
      data-slot="data-table-header-label"
      className={cn(
        cut && "block text-balance break-words",
        wraps && (sortable ? "w-0 min-w-0 flex-1" : "w-0 min-w-full"),
      )}
    >
      {column.label}
    </span>
  );
  const sizer = wraps ? (
    <span
      aria-hidden="true"
      data-slot="data-table-header-size"
      className={cn(
        "invisible block h-0 overflow-hidden whitespace-nowrap",
        // The sort icon and its gap beside the label.
        sortable && "pe-5",
      )}
    >
      {longerHalf(column.label)}
    </span>
  ) : null;
  const naturalSizer = wraps ? (
    <span
      aria-hidden="true"
      data-slot="data-table-header-natural"
      className={cn(
        "invisible block h-0 overflow-hidden",
        // At most 7 rem of header text (and the sort icon): a longer
        // header wraps rather than take that width from the name.
        sortable ? "max-w-33 pe-5" : "max-w-28",
      )}
    >
      {column.label}
    </span>
  ) : null;
  // A column that can give way: while it has (its header visually
  // hidden), its sort button leaves the page (no invisible focus stop)
  // and this text names the column instead; the table's "Sort by" control
  // sorts by it then. The status column's header gives way where the
  // chips go under the names (narrow).
  const gives = cut && (!column.role || column.role === "status") && sortable;
  return (
    <th
      role="columnheader"
      scope="col"
      aria-sort={sortable ? (sorted ? ARIA_SORT[sorted] : "none") : undefined}
      {...cellLayout(column, overflow, "header")}
      // A content column is never narrower than its least width, the
      // width its giving way is worked out from (styles.css).
      style={
        cut && columnWidth(column) === "content"
          ? ({ "--dt-least": `${leastWidth(column)}rem` } as CSSProperties)
          : undefined
      }
      className={cn(
        "text-xs leading-4 font-medium text-ink-muted",
        overflow === "scroll"
          ? cn(
              SCROLL_CELL,
              "py-1.5",
              columnWidth(column) === "fill"
                ? "w-0 min-w-full"
                : "whitespace-nowrap",
            )
          : "align-middle",
        end ? "text-end" : "text-start",
      )}
    >
      {sortable ? (
        <button
          type="button"
          data-slot="data-table-sort"
          onClick={onSort}
          className={cn(
            "group/sort -mx-1.5 inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-small px-1.5",
            // As wide as the column, the label wrapping inside it.
            // (A button shrinks to fit, unlike a block: give it the
            // width, and its negative margins back.)
            wraps && "flex w-[calc(100%+0.75rem)]",
            "font-medium outline-none hover:text-ink focus-visible:focus-ring focus-visible:outline-offset-0",
            "transition-colors duration-fast ease-standard max-phone:min-h-11",
            end ? "flex-row-reverse text-end" : "text-start",
            sorted && "text-ink",
          )}
        >
          {label}
          <Icon
            name="chevron-down"
            size={14}
            className={cn(
              "transition-[opacity,rotate] duration-fast ease-standard",
              sorted !== "desc" && "rotate-180",
              !sorted &&
                "opacity-0 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100",
            )}
          />
        </button>
      ) : (
        label
      )}
      {gives ? (
        <span data-slot="data-table-header-text">{column.label}</span>
      ) : null}
      {sizer}
      {naturalSizer}
      {column.description ? (
        <span
          data-slot="data-table-header-description"
          className="block truncate font-normal"
        >
          {column.description}
        </span>
      ) : null}
    </th>
  );
}

/** A skeleton of a cell, shaped like what the column shows. */
function CellSkeleton({ column }: { column: Column }) {
  if (column.role === "primary")
    return (
      <>
        <div className="flex h-9 flex-col justify-center gap-2">
          <Skeleton className="h-3 w-3/5 max-w-60" />
          <Skeleton className="h-2.5 w-2/5 max-w-36" />
        </div>
        {/* A typical name's width (15 rem), for a name that comes first
            (its track grows to its widest value): the loaded names'
            width is not known yet, so the columns move less on load. */}
        <span
          aria-hidden="true"
          className="invisible block h-0 w-60 max-w-full"
        />
      </>
    );
  if (column.role === "status")
    return <Skeleton className="inline-block h-6 w-20 align-middle" />;
  if (column.align === "end") return <Skeleton className="ms-auto h-3 w-12" />;
  return <Skeleton className="h-3 w-4/5 max-w-40" />;
}

/**
 * The row-action column's cells (#1307), above the stretched row link
 * like the menu's. A cut table places them by styles.css (data-place
 * "action").
 */
export const actionCellClasses = (overflow: TableOverflow) =>
  overflow === "scroll"
    ? cn(
        SCROLL_CELL,
        "relative z-[1] cursor-default text-end whitespace-nowrap",
      )
    : "relative z-[1] cursor-default text-end align-middle";

/** The row menu's cell (and its empty header and skeleton cell). */
export const menuCellClasses = (overflow: TableOverflow) =>
  overflow === "scroll" ? cn(SCROLL_CELL, "w-14") : "align-middle";

export function LoadingRow({
  columns,
  menu,
  action = false,
  detail,
  overflow = "cut",
}: {
  columns: Column[];
  menu: boolean;
  /** The row-action column's cell: a small button's skeleton. */
  action?: boolean;
  detail: boolean;
  overflow?: TableOverflow;
}) {
  return (
    <tr
      role="row"
      data-slot="data-table-row"
      className={cn(
        "border-b border-line-soft last:border-b-0",
        rowGrid(overflow),
      )}
    >
      {columns.map((column) => (
        <td
          key={column.id}
          role="cell"
          {...cellLayout(column, overflow)}
          className={cellClasses(column, overflow)}
        >
          <CellSkeleton column={column} />
        </td>
      ))}
      {action ? (
        <td
          role="cell"
          data-place={overflow === "cut" ? "action" : undefined}
          className={actionCellClasses(overflow)}
        >
          <Skeleton className="ms-auto h-8 w-20 rounded-full" />
        </td>
      ) : null}
      {menu ? (
        <td
          role="cell"
          data-place={overflow === "cut" ? "menu" : undefined}
          className={menuCellClasses(overflow)}
        />
      ) : null}
      {detail ? (
        <td role="cell" data-place="detail">
          <Skeleton className="h-2.5 w-1/2" />
        </td>
      ) : null}
    </tr>
  );
}

export type DataTableNameProps = NativeAttributes & {
  /** A glyph or logo, shown in a small tile at the start. */
  icon?: ReactNode;
  /** The row's name, its first line. */
  title: string;
  /**
   * StatusChips right after the name, on its line ("You" on one's own
   * row): they keep their width, the name is cut (or wraps, stacked)
   * before them. Not interactive: they sit inside the row link.
   */
  badges?: ReactNode;
  /** A muted second line (the kind of thing, where it lives). */
  description?: string;
  /**
   * The second line wraps (a long token anywhere) instead of being cut:
   * for a line that must be read whole at every width (a dataset's state,
   * an observation's breakdown).
   */
  wrapDescription?: boolean;
  /**
   * The name and the second line are values read exactly (a person known
   * only by an email address, the address under a name): neither is
   * hyphenated where a stacked row wraps it (`hyphens: none`; each breaks
   * at its own characters only). Not a `Verbatim`: each line is one line
   * in columns, and a `<wbr>` there would only change WebKit's kerning.
   */
  verbatim?: boolean;
};

/**
 * The usual content of a primary cell: an icon tile, the name and a
 * muted second line, each cut to one line with a title while cut. 36 px
 * of text, so the row is 52 px tall.
 *
 * In a stacked row (#1160) the name's least width is its first line
 * (an invisible sizer showing it as generated text, capped by
 * --dt-name-cap so a chip's longest word keeps room) and its second
 * line's longest word; the second line takes no width of its own
 * (--truncate-contain: inline-size containment, as every cut text in a
 * stacked row: it wraps there, at any width). So a long second line
 * never makes a short chip wrap, the chip wraps before the first line
 * does, and the second line fills what the chip leaves.
 */
export function DataTableName({
  icon,
  title,
  badges,
  description,
  wrapDescription = false,
  verbatim = false,
  ...native
}: DataTableNameProps) {
  // No zero width (w-0): a name that comes first sizes its column by
  // its widest value (nameFirst); min-w-0 still lets it shrink and cut.
  return (
    <span
      {...native}
      data-slot="data-table-name"
      className="flex min-w-0 flex-1 items-center gap-3"
    >
      {icon ? (
        <span className="grid size-8 shrink-0 place-items-center rounded-small bg-subtle text-ink ring-1 ring-line-soft ring-inset max-phone:hidden">
          {icon}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        {badges ? (
          // In columns (--dt-name-line: flex) the name is cut before the
          // badges, which keep their width. Stacked (block, contained as
          // a lone name's Truncate is, so the least width is the same),
          // the name is inline text that wraps at its words and the
          // badges follow it as one inline unit: on the next line when
          // they do not fit after the last word, never squeezing it.
          <span
            data-slot="data-table-name-title"
            className="min-w-0 items-center [contain:var(--truncate-contain,none)] [display:var(--dt-name-line,flex)]"
          >
            <Truncate
              className={cn(
                "leading-5 font-medium text-ink [display:var(--dt-name-text,block)]!",
                verbatim && "hyphens-none",
              )}
            >
              {title}
            </Truncate>
            {/* Stacked, a space (dropped where the line wraps) parts
                them; in columns the margin (the space is no flex item).
                -my-0.5 and align-top: the chip (24 px) takes exactly the
                name's 20 px line, so the row keeps its height and the
                line box stays a whole number of pixels (align-middle
                would offset it by a fraction of the x-height). */}{" "}
            <span
              data-slot="data-table-name-badges"
              className="-my-0.5 ms-[var(--dt-name-gap,0.5rem)] inline-flex shrink-0 items-center gap-1 align-top"
            >
              {badges}
            </span>
          </span>
        ) : (
          <Truncate
            className={cn(
              "leading-5 font-medium text-ink",
              verbatim && "hyphens-none",
            )}
          >
            {title}
          </Truncate>
        )}
        {/* The name's least width in a stacked row: its first line, at
            most --dt-name-cap. Generated text (not in the DOM twice);
            in columns as wide as the name, as before. */}
        <span
          aria-hidden="true"
          data-slot="data-table-name-size"
          data-line={title}
          className={cn(
            "invisible block h-0 max-w-[var(--dt-name-cap,none)] overflow-hidden leading-5 font-medium whitespace-nowrap after:content-[attr(data-line)]",
            // Beside the icon (shown from 720 px): the cap less the
            // icon and its gap, so the row still holds the chip's
            // longest word.
            icon && "phone:max-w-[calc(var(--dt-name-cap,9999px)_-_2.75rem)]",
          )}
        />
        {description ? (
          wrapDescription ? (
            <span
              data-slot="data-table-name-description"
              className={cn(
                "text-[13px] leading-4 [contain:var(--truncate-contain,none)] [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto whitespace-normal text-ink-muted",
                verbatim && "hyphens-none",
              )}
            >
              {description}
            </span>
          ) : (
            <Truncate
              className={cn(
                "text-[13px] leading-4 text-ink-muted",
                verbatim && "hyphens-none",
              )}
            >
              {description}
            </Truncate>
          )
        ) : null}
        {description ? (
          // The second line's least width (its longest word, unbroken)
          // for the name's column; one line long while it does not wrap.
          // Generated text (no copy in the DOM: not found twice by text).
          <span
            aria-hidden="true"
            data-slot="data-table-name-line-size"
            data-line={description}
            className={cn(
              "invisible block h-0 w-min max-w-[var(--dt-name-cap,100%)] overflow-hidden text-[13px] hyphens-none [white-space:var(--truncate-wrap,nowrap)] after:content-[attr(data-line)]",
              icon &&
                "phone:max-w-[calc(var(--dt-name-cap,100%_+_2.75rem)_-_2.75rem)]",
            )}
          />
        ) : null}
      </span>
    </span>
  );
}
