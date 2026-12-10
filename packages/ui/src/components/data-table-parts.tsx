"use client";

import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import type { SortDirection } from "#lib/sort-rows";

import { Icon } from "./icon";
import { Skeleton } from "./skeleton";
import { Truncate } from "./truncate";

/*
 * The parts of DataTable that do not depend on a row's type: the cell and
 * row classes, the header cell with its sort button, and the skeleton row
 * shown while loading.
 */

/** What the parts read of a column (DataTableColumn without the row). */
export type Column = {
  id: string;
  header: string;
  priority?: "always" | "normal" | "low";
  role?: "primary" | "status";
  align?: "start" | "end";
  sortValue?: unknown;
  truncate?: unknown;
  description?: string;
};

/**
 * How the table meets a box narrower than its columns: "cut" (default)
 * fits the box, cutting cells and hiding columns by priority, with the
 * phone row grid below 720 px; "scroll" keeps every column at its least
 * width and the table form at every width, so the box around it scrolls
 * sideways, with the header held at the top of that box.
 */
export type TableOverflow = "cut" | "scroll";

/**
 * Every cell: Card's inner padding at the frame's edges (20 px), 16 px
 * between columns, at least 44 px tall (two-line primary cells make the
 * row 52 px). On phones the row is a grid, and the row pads instead.
 */
export const CELL =
  "min-w-0 align-middle phone:h-11 phone:px-4 phone:py-2 phone:first:pl-5 phone:last:pr-5";

/**
 * A row below 720 px: a grid of the primary cell, the status and the menu
 * on the first line, then phoneDetail across.
 */
export const ROW_GRID =
  "max-phone:grid max-phone:grid-cols-[minmax(0,1fr)_auto_auto] max-phone:items-center max-phone:gap-x-3 max-phone:gap-y-1 max-phone:px-4";

/** Every cell of a table that scrolls: CELL at every width. */
export const SCROLL_CELL =
  "min-w-0 h-11 px-4 py-2 align-middle first:pl-5 last:pr-5";

/** The row grid, only where the table is cut to fit. */
export const rowGrid = (overflow: TableOverflow) =>
  overflow === "cut" ? ROW_GRID : undefined;

/** Hidden by priority; the primary and status cells stay on phones. */
function hidden(column: Column): string | false {
  const priority = column.priority ?? "normal";
  if (column.role === "primary" || priority === "always") return false;
  if (column.role === "status")
    return priority === "low" && "phone:max-narrow:hidden";
  return priority === "low" ? "max-narrow:hidden" : "max-phone:hidden";
}

/** Where a cell sits in the phone grid. */
function phonePlace(column: Column): string {
  if (column.role === "primary")
    return "max-phone:col-start-1 max-phone:row-start-1";
  if (column.role === "status")
    return "max-phone:col-start-2 max-phone:row-start-1 max-phone:justify-self-end";
  return "max-phone:col-span-full";
}

export function cellClasses(
  column: Column,
  overflow: TableOverflow = "cut",
): string {
  const cut = column.role === "primary" || !!column.truncate;
  if (overflow === "scroll")
    return cn(
      SCROLL_CELL,
      // A cut column is 10 rem wide whatever its text; the others as
      // wide as their text.
      cut ? "max-w-0 min-w-40" : "whitespace-nowrap",
      column.align === "end" ? "text-end tabular-nums" : "text-start",
      // A grid of values: every column in ink, so a quieter value (a
      // null) can stand apart.
      "text-ink",
    );
  return cn(
    CELL,
    hidden(column),
    phonePlace(column),
    // Cut cells take no width from their text (the table never grows with
    // it): the primary column takes what the others leave, other cut
    // columns get 10 rem at least. On phones the grid sizes them.
    cut ? "phone:max-w-0" : "whitespace-nowrap",
    column.role === "primary" && "phone:w-full",
    column.role !== "primary" && column.truncate ? "phone:min-w-40" : null,
    column.align === "end" ? "text-end tabular-nums" : "text-start",
    column.role !== "primary" && "text-ink-muted",
    column.role === "status" && "text-ink",
  );
}

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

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
  return (
    <th
      role="columnheader"
      scope="col"
      aria-sort={sortable ? (sorted ? ARIA_SORT[sorted] : "none") : undefined}
      className={cn(
        "text-xs leading-4 font-medium text-ink-muted",
        overflow === "scroll"
          ? cn(
              SCROLL_CELL,
              "h-10 py-1.5",
              // Held at the top of the box that scrolls, over the rows
              // (each row is its own stacking context).
              "sticky top-0 z-[2] bg-subtle",
              (column.role === "primary" || !!column.truncate) &&
                "max-w-0 min-w-40",
            )
          : cn(
              CELL,
              hidden(column),
              phonePlace(column),
              "phone:h-10 phone:py-1.5",
              // Columns beside the primary one have no header line on phones.
              !column.role && "max-phone:sr-only",
            ),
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
            "font-medium outline-none hover:text-ink focus-visible:focus-ring focus-visible:outline-offset-0",
            "transition-colors duration-fast ease-standard max-phone:min-h-11",
            end ? "flex-row-reverse text-end" : "text-start",
            sorted && "text-ink",
          )}
        >
          <span>{column.header}</span>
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
        column.header
      )}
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
      <div className="flex h-9 flex-col justify-center gap-2">
        <Skeleton className="h-3 w-3/5 max-w-60" />
        <Skeleton className="h-2.5 w-2/5 max-w-36" />
      </div>
    );
  if (column.role === "status")
    return <Skeleton className="inline-block h-6 w-20 align-middle" />;
  if (column.align === "end") return <Skeleton className="ms-auto h-3 w-12" />;
  return <Skeleton className="h-3 w-4/5 max-w-40" />;
}

export function LoadingRow({
  columns,
  menu,
  detail,
  overflow = "cut",
}: {
  columns: Column[];
  menu: boolean;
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
        overflow === "cut" && "max-phone:py-3",
      )}
    >
      {columns.map((column) => (
        <td
          key={column.id}
          role="cell"
          className={cellClasses(column, overflow)}
        >
          <CellSkeleton column={column} />
        </td>
      ))}
      {menu ? (
        <td
          role="cell"
          className={
            overflow === "scroll"
              ? cn(SCROLL_CELL, "w-14")
              : cn(
                  CELL,
                  "w-14 max-phone:col-start-3 max-phone:row-start-1 max-phone:size-11",
                )
          }
        />
      ) : null}
      {detail ? (
        <td role="cell" className="col-span-full phone:hidden">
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
  /** A muted second line (the kind of thing, where it lives). */
  description?: string;
};

/**
 * The usual content of a primary cell: an icon tile, the name and a
 * muted second line, each cut to one line with a title while cut. 36 px
 * of text, so the row is 52 px tall.
 */
export function DataTableName({
  icon,
  title,
  description,
  ...native
}: DataTableNameProps) {
  return (
    <span
      {...native}
      data-slot="data-table-name"
      className="flex w-0 min-w-0 flex-1 items-center gap-3"
    >
      {icon ? (
        <span className="grid size-8 shrink-0 place-items-center rounded-small bg-subtle text-ink ring-1 ring-line-soft ring-inset max-phone:hidden">
          {icon}
        </span>
      ) : null}
      <span className="flex w-0 min-w-0 flex-1 flex-col">
        <Truncate className="leading-5 font-medium text-ink">{title}</Truncate>
        {description ? (
          <Truncate className="text-[13px] leading-4 text-ink-muted">
            {description}
          </Truncate>
        ) : null}
      </span>
    </span>
  );
}
