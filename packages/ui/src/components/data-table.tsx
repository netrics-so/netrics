"use client";

import {
  cloneElement,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { flushSync } from "react-dom";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { sortRows, type SortDirection } from "#lib/sort-rows";

import {
  cellClasses,
  CELL,
  HeaderCell,
  LoadingRow,
  rowGrid,
  SCROLL_CELL,
  type Column,
  type TableOverflow,
} from "./data-table-parts";
import { RowMenu } from "./data-table-menu";
import { Truncate } from "./truncate";

/*
 * The list of every list page (spec "Data table"): a real <table> in a
 * quiet frame (one hairline, the card radius, no stripes, no vertical
 * rules), the header on --subtle, rows split by --line-soft.
 *
 * - The whole row is the link: the primary cell's anchor (rowLink) draws
 *   a stretched ::after over its row, which also carries the focus ring,
 *   inset so the frame's rounded corners never clip it. The menu cell
 *   sits above it, a tab stop of its own; row actions live only there.
 * - Columns hide by CSS alone (priority: "normal" below 720 px, "low"
 *   below 1020 px), so the server render is right at every width.
 * - Below 720 px a row is a two-line grid: primary, status, menu, then
 *   phoneDetail. Rows, cells and headers carry their roles explicitly,
 *   because a browser drops table semantics when `display` changes.
 * - Sorting: sortable headers are buttons in a <th aria-sort>. Without
 *   `sort` the table sorts its rows itself (sortRows: stable, null last);
 *   with `sort` it only reports onSortChange and shows rows as given.
 * - Nothing scrolls sideways: cells that may be long are cut (truncate),
 *   with the whole text as their title while cut.
 *
 * Cut cells (truncate) sit above the stretched link, so their title shows
 * on hover; each holds its own copy of the row link (rowLink again, out of
 * the tab order and hidden from assistive technology, which reads the
 * text from a visually hidden copy). A click there is a click on a real
 * link: Cmd/Ctrl/Shift and middle clicks open the page as anywhere else
 * on the row. The row link covers the cells, so cell text is not
 * selectable.
 */

export type { SortDirection, TableOverflow };
export { DataTableName, type DataTableNameProps } from "./data-table-parts";
export type SortState = { columnId: string; direction: SortDirection };

export type DataTableColumn<Row> = {
  id: string;
  header: string;
  /** A quieter second line under the header (a column's type). */
  description?: string;
  cell: (row: Row) => ReactNode;
  /** "always": every width. "normal" (default): from 720 px. "low": from 1020 px. */
  priority?: "always" | "normal" | "low";
  /** primary: first cell, holds the row link, first line on phones. status: beside it on phones. */
  role?: "primary" | "status";
  /** "end" also sets tabular numerals. */
  align?: "start" | "end";
  /** Makes the header a sort button; null sorts last in both directions. */
  sortValue?: (row: Row) => string | number | null;
  /**
   * Cut to one line with a title: pass the text for the title. Text only
   * (no links or buttons in `cell`): with a rowLink the content sits in a
   * hidden copy of the row link.
   */
  truncate?: (row: Row) => string;
};

/** A row menu needs its button's name: both or neither. */
type RowMenuProps<Row> =
  | {
      /** DropdownMenuItems; null for a row with nothing to offer (no button). */
      rowMenu: (row: Row) => ReactNode;
      /** The menu button's name: "Actions for <name>". */
      rowMenuLabel: (row: Row) => string;
    }
  | { rowMenu?: never; rowMenuLabel?: never };

export type DataTableProps<Row> = RowMenuProps<Row> & {
  /** The table's accessible name (its caption, for assistive technology). */
  label: string;
  /** Exactly one with role "primary". */
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /**
   * Wraps the primary cell's content in the app's link; the table
   * stretches it over the row. Also called for each truncate cell, whose
   * copy gets tabIndex -1 and aria-hidden: the element must forward
   * tabIndex, aria-hidden, className and data-* to its anchor.
   */
  rowLink?: (row: Row, content: ReactNode) => ReactElement;
  /** Second line of a row below 720 px. */
  phoneDetail?: (row: Row) => ReactNode;
  sort?: SortState;
  defaultSort?: SortState;
  onSortChange?: (sort: SortState) => void;
  /** Collation of string sort values. */
  locale?: string;
  loading?: boolean;
  /** Skeleton rows while loading (default 5). */
  loadingRows?: number;
  /** An EmptyState, shown inside the frame when rows is []. */
  empty: ReactNode;
  /** A Pagination. */
  footer?: ReactNode;
  /**
   * "cut" (default): the table fits its box; nothing scrolls sideways.
   * "scroll", for a grid of many columns in a box that scrolls (an
   * editor's preview pane): every column keeps its least width (10 rem
   * for a cut one), the table keeps its form at every width (no phone
   * rows, no columns hidden by priority) and grows wider than the box,
   * which scrolls sideways; the header stays at the top of that box.
   */
  overflow?: TableOverflow;
} & NativeAttributes;

/** The anchor of the row link: stretched over the row, ringed on focus. */
const LINK = cn(
  "flex min-w-0 items-center text-inherit no-underline outline-none",
  "after:absolute after:inset-0 after:rounded-small after:content-['']",
  "focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent focus-visible:after:outline-solid",
);

export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  rowLink,
  rowMenu,
  rowMenuLabel,
  phoneDetail,
  sort,
  defaultSort,
  onSortChange,
  locale,
  loading = false,
  loadingRows = 5,
  empty,
  footer,
  overflow = "cut",
  ...native
}: DataTableProps<Row>): ReactElement {
  const [own, setOwn] = useState<SortState | null>(defaultSort ?? null);
  const controlled = sort !== undefined;
  const current = controlled ? sort : own;
  const ordered = useMemo(() => {
    if (controlled || !current) return rows;
    const column = columns.find((c) => c.id === current.columnId);
    return column?.sortValue
      ? sortRows(rows, column.sortValue, current.direction, locale)
      : rows;
  }, [controlled, current, columns, rows, locale]);

  const toggle = (column: Column) => {
    const next: SortState = {
      columnId: column.id,
      direction:
        current?.columnId === column.id && current.direction === "asc"
          ? "desc"
          : "asc",
    };
    if (!controlled) setOwn(next);
    onSortChange?.(next);
  };

  const menu = !!rowMenu;
  const showEmpty = !loading && rows.length === 0;

  const frame = (
    <div
      data-slot="data-table"
      data-overflow={overflow}
      className={cn(
        "rounded-card border border-line bg-surface",
        // Scroll: as wide as the columns need, at least the box; clipped
        // without being a scroll box itself, so the header can stick to
        // the box that scrolls.
        overflow === "scroll"
          ? "w-max min-w-full overflow-clip"
          : "min-w-0 overflow-hidden",
      )}
    >
      <table
        {...native}
        role="table"
        aria-busy={loading || undefined}
        className={cn(
          "w-full border-collapse text-sm text-ink",
          overflow === "cut" && "max-phone:block",
        )}
      >
        <caption className="sr-only">{label}</caption>
        <thead
          role="rowgroup"
          className={cn("bg-subtle", overflow === "cut" && "max-phone:block")}
        >
          <tr
            role="row"
            className={cn(
              "border-b border-line-soft",
              rowGrid(overflow),
              overflow === "cut" && "max-phone:py-2",
            )}
          >
            {columns.map((column) => (
              <HeaderCell
                key={column.id}
                column={column}
                sorted={
                  current?.columnId === column.id ? current.direction : null
                }
                onSort={() => toggle(column)}
                overflow={overflow}
              />
            ))}
            {menu ? (
              // The menu column has no heading: each button is named.
              <th
                aria-hidden="true"
                className={
                  overflow === "scroll"
                    ? cn(SCROLL_CELL, "sticky top-0 z-[2] w-14 bg-subtle")
                    : cn(
                        CELL,
                        "w-14 max-phone:col-start-3 max-phone:row-start-1 max-phone:w-11",
                      )
                }
              />
            ) : null}
          </tr>
        </thead>
        <tbody
          role="rowgroup"
          className={cn(overflow === "cut" && "max-phone:block")}
        >
          {loading
            ? Array.from({ length: loadingRows }, (_, index) => (
                <LoadingRow
                  key={index}
                  columns={columns}
                  menu={menu}
                  detail={!!phoneDetail && overflow === "cut"}
                  overflow={overflow}
                />
              ))
            : ordered.map((row, index) => (
                <DataRow
                  key={rowKey(row)}
                  row={row}
                  columns={columns}
                  rowLink={rowLink}
                  rowMenu={rowMenu}
                  rowMenuLabel={rowMenuLabel}
                  phoneDetail={overflow === "cut" ? phoneDetail : undefined}
                  corner={index === ordered.length - 1 && !footer}
                  overflow={overflow}
                />
              ))}
        </tbody>
      </table>
      {showEmpty ? (
        <div data-slot="data-table-empty" className="p-3 phone:p-5">
          {empty}
        </div>
      ) : null}
      {footer}
    </div>
  );
  return overflow === "scroll" ? (
    <ScrollRegion label={label}>{frame}</ScrollRegion>
  ) : (
    frame
  );
}

/**
 * The box a table of overflow="scroll" scrolls in, both ways: a region
 * named like the table, at most as tall as its container when that has a
 * height (an editor's pane), so the header sticks to its top; otherwise
 * as tall as the table, scrolling sideways only. A tab stop only while
 * something overflows, so the arrow keys can scroll it; a table that fits
 * adds no stop. Inline-size containment: the table's width never reaches
 * the containers around it, whatever they are (a grid track, a flex item).
 */
function ScrollRegion({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // A tab stop until measured (the server's render, before layout): an
  // overflowing region is never without one; one that fits drops it.
  const [overflows, setOverflows] = useState(true);
  const measure = () => {
    const box = ref.current;
    if (!box) return;
    setOverflows(
      box.scrollWidth > box.clientWidth + 1 ||
        box.scrollHeight > box.clientHeight + 1,
    );
  };
  // After every render (new rows or columns) and on every resize.
  useLayoutEffect(measure);
  useEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      tabIndex={overflows ? 0 : undefined}
      data-slot="data-table-scroll"
      data-overflowing={overflows || undefined}
      className="max-h-full min-h-0 min-w-0 overflow-auto overscroll-contain rounded-card outline-none contain-inline-size focus-visible:focus-ring"
    >
      {children}
    </div>
  );
}

function DataRow<Row>({
  row,
  columns,
  rowLink,
  rowMenu,
  rowMenuLabel,
  phoneDetail,
  corner,
  overflow,
}: {
  row: Row;
  columns: DataTableColumn<Row>[];
  rowLink?: (row: Row, content: ReactNode) => ReactElement;
  rowMenu?: (row: Row) => ReactNode;
  rowMenuLabel?: (row: Row) => string;
  phoneDetail?: (row: Row) => ReactNode;
  /** The last row with no footer under it: its ring follows the frame's corners. */
  corner: boolean;
  overflow: TableOverflow;
}) {
  // The row's menu mounts on first use (lib: RowMenu); pointing at the
  // row or moving the focus into it is first use.
  const [menuLive, setMenuLive] = useState(false);
  const wake = rowMenu && !menuLive ? () => setMenuLive(true) : undefined;
  // Synchronously: the press that follows must land on the real button.
  const wakeNow = wake ? () => flushSync(wake) : undefined;
  return (
    <tr
      role="row"
      data-slot="data-table-row"
      onPointerEnter={wakeNow}
      onFocus={wake}
      className={cn(
        "group/row relative isolate border-b border-line-soft last:border-b-0",
        "transition-colors duration-fast ease-standard hover:bg-subtle",
        rowLink && "cursor-pointer",
        rowGrid(overflow),
        overflow === "cut" && "max-phone:py-3",
      )}
    >
      {columns.map((column) => {
        const content = column.cell(row);
        if (column.role === "primary") {
          const inner = (
            <span className="relative z-[1] flex w-full min-w-0 items-center gap-3">
              {column.truncate ? (
                <Truncate text={column.truncate(row)}>{content}</Truncate>
              ) : (
                content
              )}
            </span>
          );
          const link = rowLink?.(row, inner);
          return (
            <td
              key={column.id}
              role="cell"
              className={cellClasses(column, overflow)}
            >
              {link
                ? cloneElement(
                    link as ReactElement<{ className?: string }>,
                    {
                      "data-slot": "data-table-link",
                      className: cn(
                        LINK,
                        corner && "after:rounded-b-card",
                        (link.props as { className?: string }).className,
                      ),
                    } as { className: string },
                  )
                : inner}
            </td>
          );
        }
        if (column.truncate) {
          const text = column.truncate(row);
          const cut = <Truncate text={text}>{content}</Truncate>;
          const copy = rowLink?.(row, cut);
          return (
            <td
              key={column.id}
              role="cell"
              className={cellClasses(column, overflow)}
            >
              {copy ? (
                <>
                  {cloneElement(
                    copy as ReactElement<{ className?: string }>,
                    {
                      "data-slot": "data-table-cell-link",
                      tabIndex: -1,
                      "aria-hidden": true,
                      className: cn(
                        "relative z-[1] block min-w-0 text-inherit no-underline outline-none",
                        (copy.props as { className?: string }).className,
                      ),
                    } as { className: string },
                  )}
                  <span className="sr-only">{text}</span>
                </>
              ) : (
                cut
              )}
            </td>
          );
        }
        return (
          <td
            key={column.id}
            role="cell"
            className={cellClasses(column, overflow)}
          >
            {content}
          </td>
        );
      })}
      {rowMenu && rowMenuLabel ? (
        <td
          role="cell"
          data-slot="data-table-menu"
          className={
            overflow === "scroll"
              ? cn(
                  SCROLL_CELL,
                  "relative z-[1] w-14 cursor-default py-1 pr-3 text-end",
                )
              : cn(
                  CELL,
                  "relative z-[1] w-14 cursor-default text-end phone:py-1 phone:pr-3 max-phone:w-11",
                  "max-phone:col-start-3 max-phone:row-start-1 max-phone:pr-0",
                )
          }
        >
          <div
            className={cn(
              "inline-flex transition-opacity duration-fast ease-standard",
              // Quiet until the row is pointed at or focused, where a
              // pointer can hover; always shown on touch screens.
              "[@media(hover:hover)]:opacity-0 group-hover/row:opacity-100",
              "group-focus-within/row:opacity-100 has-[[aria-expanded=true]]:opacity-100",
            )}
          >
            {/* A row with nothing to offer has no button; the cell stays,
                so the columns line up. */}
            {rowMenu(row) === null ? null : (
              <RowMenu
                live={menuLive}
                onLive={() => setMenuLive(true)}
                label={rowMenuLabel(row)}
              >
                {() => rowMenu(row)}
              </RowMenu>
            )}
          </div>
        </td>
      ) : null}
      {phoneDetail ? (
        <td
          role="cell"
          data-slot="data-table-detail"
          className="col-span-full min-w-0 text-[13px] leading-5 break-words text-ink-muted phone:hidden"
        >
          {phoneDetail(row)}
        </td>
      ) : null}
    </tr>
  );
}
