"use client";

import {
  cloneElement,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";

import { flushSync } from "react-dom";

import { oneCallerElement } from "#lib/caller-element";
import { cn } from "#lib/cn";
import { FOCUSABLE } from "#lib/focusable";
import type { NativeAttributes } from "#lib/native";
import { sortRows, type SortDirection } from "#lib/sort-rows";

import {
  actionCellClasses,
  actionLeastWidth,
  cellClasses,
  cellLayout,
  columnTemplates,
  groupGrid,
  HeaderCell,
  layoutWidths,
  nameFirst,
  LoadingRow,
  menuCellClasses,
  onRowLine,
  dropsFirst,
  rowGrid,
  SCROLL_CELL,
  type Column,
  type ColumnWidth,
  type TableOverflow,
} from "./data-table-parts";
import { Button } from "./button";
import { RowMenu } from "./data-table-menu";
import type { PageActionProps } from "./page-header";
import { Select } from "./select";
import { Truncate } from "./truncate";

/*
 * The list of every list page (spec "Data table"): a real <table> in a
 * quiet frame (one hairline, the card radius, no stripes, no vertical
 * rules), the header on --subtle, rows split by --line-soft.
 *
 * - The whole row is the link: the primary cell's anchor (rowLink) draws
 *   a stretched ::after over its row, which also carries the focus ring,
 *   inset so the frame's rounded corners never clip it. The menu cell
 *   sits above it, a tab stop of its own. One action a row is for (Revoke,
 *   Unarchive) may be a visible button instead, in a column of
 *   `kind: "action"` (#1307): above the link too, before the menu.
 * - Layout by CSS alone (README "Column widths"): the frame is a
 *   container named after two widths worked out from the columns' least
 *   widths (layoutWidths). Narrower than all columns need, the low
 *   priority ones give way; narrower than the rest need (or below
 *   720 px), the rows stack: primary, status and menu, then phoneDetail
 *   and the row's line. One step rule per width flips two switches
 *   (--dt-s, --dt-d) on the table's box, which the component rules in
 *   styles.css read ("DataTable layouts"); the server's render is the
 *   final layout. A column that gives way stays a (visually hidden) cell
 *   for assistive technology, its sort button leaves the page (the
 *   "Sort by" control sorts by it then), and the row's line shows its
 *   value as "Header: value". Rows, cells and headers carry their roles
 *   explicitly, because a browser drops table semantics when `display`
 *   changes.
 * - rowDetail: a line under a row's content, across the columns, at
 *   every width (a failed run's whole error). In the row's first cell,
 *   after the row link and outside it; it describes the link
 *   (aria-describedby). The table is the container its width is
 *   measured against (100cqi).
 *
 * Cut cells (truncate) sit above the stretched link, so their title shows
 * on hover; each holds its own copy of the row link (rowLink again, out of
 * the tab order and hidden from assistive technology, which reads the
 * text from a visually hidden copy). A click there is a click on a real
 * link: Cmd/Ctrl/Shift and middle clicks open the page as anywhere else
 * on the row. The row link covers the cells, so cell text is not
 * selectable.
 */

export type { ColumnWidth, SortDirection, TableOverflow };
export {
  chipLeastWidth,
  DataTableName,
  type DataTableNameProps,
} from "./data-table-parts";
export type SortState = { columnId: string; direction: SortDirection };

/** A column of values (every column but the row action). */
export type DataTableColumn<Row> = {
  /** The default: a column of values. */
  kind?: "data";
  id: string;
  /** The column's name: its header, and the name of its cells. */
  label: string;
  /** A quieter second line under the header (a column's type). */
  description?: string;
  cell: (row: Row) => ReactNode;
  /**
   * "low": the first to give way when the table is narrow (its value
   * moves to the row's line). "normal" (default) and "always": a column
   * until the rows stack. The primary and status columns never give way.
   */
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
  /**
   * How the column takes width (README "Column widths"). "content": as
   * wide as its values up to maxWidth, never more; a status, a time, a
   * figure, a short label. "fill": shares the spare width; the name, a
   * free text. Default: "fill" for the primary column and truncate ones,
   * else "content".
   */
  width?: ColumnWidth;
  /**
   * Least width in rem, below which the column gives way. Fill: default
   * 10 (the primary column 12, or a quarter of the table if more).
   * Status and content: default what the header needs on two lines (at
   * least 6 and 4 rem); set it for values wider than the header (a mode,
   * a time, a long number).
   */
  minWidth?: number;
  /**
   * Most width in rem. Content: default 15; longer values wrap at a word
   * (or are cut, with truncate). Fill: none; with one, the column takes
   * up to it before fill columns without one share the rest.
   */
  maxWidth?: number;
  /**
   * Not repeated on the row's line when the column gives way: the page
   * shows its value another way there (its phoneDetail, the name's line).
   */
  omittable?: boolean;
  /**
   * With `priority: "always"`: in a stacked row, where no header is
   * shown, the column's `label` stands over its value (a control's name
   * over the control). Hidden from assistive technology: the value names
   * itself (a control's own label) or is read with the column's header.
   * Left out on the primary column, a `truncate` column, in
   * `overflow="scroll"` and for an empty `label`.
   */
  phoneLabel?: boolean;
};

/**
 * The row-action column (#1307): one visible small button per row, at
 * the row's end before the menu, for the one action a row is for
 * (Revoke an invitation, Unarchive a project). At most one per table;
 * never sortable, never gives way. Its width is its widest button.
 * Below 720 px the button keeps its size and gets a 44 px tap area
 * (phoneTarget "area"); in a stacked row it is a line of its own at
 * the row's end, after the row's lines, taking no width from the name.
 */
export type DataTableActionColumn<Row> = {
  kind: "action";
  id: string;
  /** The column's name: its header, visually hidden. */
  label: string;
  /**
   * The row's action, as a page action (PageActionProps: label, icon,
   * tone, onClick or a link's render, disabled with disabledReason, and
   * native attributes, which reach the button); null: an empty cell.
   * The button's accessible name is its label and the row's primary
   * cell ("Revoke ada@example.org"), unless the action brings its own
   * aria-label or aria-labelledby.
   */
  rowAction: (row: Row) => PageActionProps | null;
};

/**
 * What a page asks of a table it shows (its `ref`): the rows' keys in the
 * order shown, and the control of a row by its key. A page that moves the
 * focus after a row left the table (deleted, archived, revoked) finds the
 * row that follows and its control here, never by the table's markup.
 */
export type DataTableHandle = {
  /** The shown rows' keys (`rowKey`), in the order shown; [] while loading. */
  rowKeys(): string[];
  /**
   * The row's link ("link", the default) or its row action ("action");
   * null when the row is not shown or has no such control.
   */
  rowControl(key: string, part?: "link" | "action"): HTMLElement | null;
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
  /**
   * Exactly one with role "primary"; at most one of kind "action",
   * shown at the row's end wherever it is in the list.
   */
  columns: (DataTableColumn<Row> | DataTableActionColumn<Row>)[];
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
  /**
   * A line under the row's content, across the columns, at every width,
   * wrapping (never cut): long secondary text such as a failed run's
   * whole error. Part of the row: in its first cell, after the row link
   * and outside it, describing the link (or the row without one), so row
   * counts, sorting and paging do not change. null: none for that row.
   * Mark text in another language with `lang`. With a rowLink it is
   * plain text under the stretched link (no links, buttons or other
   * controls, which would sit under the link); without a rowLink it may
   * hold controls (a "Show more" disclosure).
   */
  rowDetail?: (row: Row) => ReactNode;
  sort?: SortState;
  defaultSort?: SortState;
  /**
   * The words of the "Sort by" control, shown while a sortable column has
   * given way (its header is not a column then): the control's name and
   * the two directions ("Last success, ascending"). Without it, such a
   * column cannot be sorted while it has given way.
   */
  sortByLabels?: { label: string; ascending: string; descending: string };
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
  /** The table's handle (DataTableHandle): its rows' keys and controls. */
  ref?: Ref<DataTableHandle>;
} & NativeAttributes;

/** The anchor of the row link: stretched over the row, ringed on focus. */
const LINK = cn(
  "flex min-w-0 items-center text-inherit no-underline outline-none",
  "after:absolute after:inset-0 after:rounded-small after:content-['']",
  "focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent focus-visible:after:outline-solid",
);

export function DataTable<Row>({
  label,
  columns: all,
  rows,
  rowKey,
  rowLink,
  rowMenu,
  rowMenuLabel,
  phoneDetail,
  rowDetail,
  sort,
  defaultSort,
  sortByLabels,
  onSortChange,
  locale,
  loading = false,
  loadingRows = 5,
  empty,
  footer,
  overflow = "cut",
  ref,
  ...native
}: DataTableProps<Row>): ReactElement {
  const tableRef = useRef<HTMLTableElement>(null);
  useImperativeHandle(ref, () => {
    // The table's own rows and their own controls: never those of a
    // table nested in a row (a row detail could hold one).
    const rows = () => [
      ...(tableRef.current?.querySelectorAll<HTMLElement>(
        ":scope > tbody > tr[data-row-key]",
      ) ?? []),
    ];
    return {
      rowKeys: () => rows().map((row) => row.dataset.rowKey ?? ""),
      rowControl: (key, part = "link") => {
        const row = rows().find(
          (candidate) => candidate.dataset.rowKey === key,
        );
        if (!row) return null;
        const selector =
          part === "link"
            ? '[data-slot="data-table-link"]:not([aria-hidden="true"])'
            : "[data-row-action]";
        return (
          [...row.querySelectorAll<HTMLElement>(selector)].find(
            (control) => control.closest("tr") === row,
          ) ?? null
        );
      },
    };
  }, []);
  const columns = all.filter(
    (column): column is DataTableColumn<Row> => column.kind !== "action",
  );
  const actionColumns = all.filter(
    (column): column is DataTableActionColumn<Row> => column.kind === "action",
  );
  if (process.env.NODE_ENV !== "production" && actionColumns.length > 1)
    throw new Error(
      `DataTable "${label}": ${actionColumns.length} columns of kind "action"; a table has at most one.`,
    );
  const actionColumn = actionColumns[0];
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

  const choose = (next: SortState) => {
    if (!controlled) setOwn(next);
    onSortChange?.(next);
  };
  const toggle = (column: Column) =>
    choose({
      columnId: column.id,
      direction:
        current?.columnId === column.id && current.direction === "asc"
          ? "desc"
          : "asc",
    });

  const menu = !!rowMenu;
  const showEmpty = !loading && rows.length === 0;
  const cut = overflow === "cut";
  // Each row's action, asked once per render (the rows' cells and the
  // column's width read it).
  const actions = useMemo(
    () =>
      actionColumn
        ? new Map(ordered.map((row) => [row, actionColumn.rowAction(row)]))
        : null,
    [actionColumn, ordered],
  );
  const widths = layoutWidths(
    columns,
    menu,
    actions ? actionLeastWidth([...actions.values()]) : 0,
  );
  const lineColumns = columns.filter(onRowLine);

  // Sortable columns that can give way: while one has, the "Sort by"
  // control offers every sortable column (README "Column widths").
  const sortable = columns.filter((column) => column.sortValue);
  // Not while loading: nothing to sort yet (a skeleton has no dead control).
  const sortGives =
    cut && sortByLabels && !loading ? sortable.filter((c) => !c.role) : [];
  // A sortable status column: its header gives way where the chips go
  // under the names (narrow), so the control offers it there too.
  const statusSorts =
    cut &&
    !!sortByLabels &&
    !loading &&
    widths.narrow !== null &&
    sortable.some((column) => column.role === "status");
  if (process.env.NODE_ENV !== "production" && cut && widths.need > 120)
    console.error(
      `DataTable "${label}": its columns need ${widths.need} rem, more than a cut table can lay out (120 rem); it stacks its rows below that. Use overflow="scroll" for a grid this wide.`,
    );

  const frame = (
    <div
      data-slot="data-table"
      data-overflow={overflow}
      // The container the layout steps query (styles.css), and the one
      // the row lines' width is measured against (100cqi).
      style={
        cut
          ? {
              containerName: [
                `dt-s-${widths.stack}`,
                `dt-d-${widths.drop}`,
                widths.narrow ? `dt-n-${widths.narrow}` : null,
              ]
                .filter(Boolean)
                .join(" "),
            }
          : undefined
      }
      className={cn(
        "rounded-card border border-line bg-surface",
        // Scroll: as wide as the columns need, at least the box; clipped
        // without being a scroll box itself, so the header can stick to
        // the box that scrolls.
        overflow === "scroll"
          ? "w-max min-w-full overflow-clip"
          : "@container min-w-0 overflow-hidden",
      )}
    >
      <div
        // The box the layout switches are set on (styles.css), around the
        // "Sort by" control and the table.
        data-dt={cut ? "" : undefined}
        data-need={cut ? widths.need : undefined}
        data-name-first={cut && nameFirst(columns) ? "" : undefined}
        // A row-action column (styles.css: its place, and the stacked
        // row's tracks); "menu" with a row menu after it.
        data-action={cut && actionColumn ? (menu ? "menu" : "") : undefined}
        className="contents"
      >
        {(sortGives.length > 0 || statusSorts) && sortByLabels ? (
          <div
            data-slot="data-table-sort-by"
            data-normal={sortGives.some((c) => !dropsFirst(c)) || undefined}
            data-low={sortGives.some(dropsFirst) || undefined}
            data-narrow-sort={statusSorts || undefined}
            className="justify-end border-b border-line-soft bg-subtle px-4 py-2 phone:px-5"
          >
            <div className="w-64 max-w-full">
              <Select
                aria-label={sortByLabels.label}
                value={
                  current ? `${current.columnId}:${current.direction}` : null
                }
                placeholder={sortByLabels.label}
                onValueChange={(value) => {
                  const [columnId, direction] = value.split(":");
                  choose({
                    columnId: columnId!,
                    direction: direction === "desc" ? "desc" : "asc",
                  });
                }}
                options={sortable.flatMap((column) => [
                  {
                    value: `${column.id}:asc`,
                    label: `${column.label}, ${sortByLabels.ascending}`,
                  },
                  {
                    value: `${column.id}:desc`,
                    label: `${column.label}, ${sortByLabels.descending}`,
                  },
                ])}
              />
            </div>
          </div>
        ) : null}
        <table
          {...native}
          ref={tableRef}
          role="table"
          aria-busy={loading || undefined}
          style={columnTemplates(columns, overflow, menu, !!actionColumn)}
          className={cn(
            "w-full text-sm text-ink",
            overflow === "scroll" &&
              "grid [grid-template-columns:var(--data-table-columns)]",
          )}
        >
          <caption className="sr-only">{label}</caption>
          <thead
            role="rowgroup"
            className={cn(
              "bg-subtle",
              groupGrid(overflow),
              // Held at the top of the box that scrolls, over the rows
              // (each row is its own stacking context).
              overflow === "scroll" && "sticky top-0 z-[2]",
            )}
          >
            <tr
              role="row"
              className={cn(
                "border-b border-line-soft",
                rowGrid(overflow, true),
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
              {actionColumn ? (
                // Named for assistive technology only. Stacked, it gives
                // way like the headers beside the name.
                <th
                  role="columnheader"
                  scope="col"
                  data-place={cut ? "action" : undefined}
                  data-give={cut ? "normal" : undefined}
                  className={cn(
                    actionCellClasses(overflow),
                    overflow === "scroll" && "py-1.5",
                  )}
                >
                  <span className="sr-only">{actionColumn.label}</span>
                </th>
              ) : null}
              {menu ? (
                // The menu column has no heading: each button is named.
                <th
                  aria-hidden="true"
                  data-place={cut ? "menu" : undefined}
                  className={menuCellClasses(overflow)}
                />
              ) : null}
            </tr>
          </thead>
          <tbody role="rowgroup" className={groupGrid(overflow)}>
            {loading
              ? Array.from({ length: loadingRows }, (_, index) => (
                  <LoadingRow
                    key={index}
                    columns={columns}
                    menu={menu}
                    action={!!actionColumn}
                    detail={!!phoneDetail && overflow === "cut"}
                    overflow={overflow}
                  />
                ))
              : ordered.map((row, index) => (
                  <DataRow
                    key={rowKey(row)}
                    rowId={rowKey(row)}
                    row={row}
                    columns={columns}
                    rowLink={rowLink}
                    rowMenu={rowMenu}
                    rowMenuLabel={rowMenuLabel}
                    action={actions ? (actions.get(row) ?? null) : undefined}
                    phoneDetail={overflow === "cut" ? phoneDetail : undefined}
                    rowDetail={rowDetail}
                    lineColumns={cut ? lineColumns : []}
                    lines={
                      cut &&
                      (!!phoneDetail || lineColumns.length > 0 || !!rowDetail)
                    }
                    corner={index === ordered.length - 1 && !footer}
                    overflow={overflow}
                  />
                ))}
          </tbody>
        </table>
      </div>
      {showEmpty ? (
        <div
          data-slot="data-table-empty"
          className={cn(
            "p-3 phone:p-5",
            // A grid wider than its box: the empty state stays in the
            // part that shows (the region is the size container, 100cqi
            // its visible width, less the frame's borders), centred there,
            // and does not scroll away with the columns.
            overflow === "scroll" && "sticky left-0 w-[calc(100cqi-2px)]",
          )}
        >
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
      className="@container max-h-full min-h-0 min-w-0 overflow-auto overscroll-contain rounded-card outline-none contain-inline-size focus-visible:focus-ring"
    >
      {children}
    </div>
  );
}

/** A line under a row's content (its width and spacing: styles.css). */
const LINE = "min-w-0 text-[13px] leading-5 break-words text-ink-muted";

function DataRow<Row>({
  rowId,
  row,
  columns,
  rowLink,
  rowMenu,
  rowMenuLabel,
  action,
  phoneDetail,
  rowDetail,
  lineColumns,
  lines,
  corner,
  overflow,
}: {
  /** The row's key, on the row for the table's handle. */
  rowId: string;
  row: Row;
  columns: DataTableColumn<Row>[];
  rowLink?: (row: Row, content: ReactNode) => ReactElement;
  rowMenu?: (row: Row) => ReactNode;
  rowMenuLabel?: (row: Row) => string;
  /** The row's action: undefined without an action column, null for none. */
  action?: PageActionProps | null;
  phoneDetail?: (row: Row) => ReactNode;
  rowDetail?: (row: Row) => ReactNode;
  /** The columns whose value the row's line shows while they give way. */
  lineColumns: DataTableColumn<Row>[];
  /** The primary cell holds lines under its content (cut tables). */
  lines: boolean;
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
  const detailId = useId();
  // The primary cell's content: the second half of the row action's name.
  const nameId = useId();
  const detailRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLTableRowElement>(null);
  const detail = rowDetail?.(row);
  const detailed = detail !== null && detail !== undefined && detail !== false;
  const phone = phoneDetail?.(row);
  const phoned =
    phone !== null && phone !== undefined && phone !== false && phone !== "";
  const linked = !!rowLink;
  const scroll = overflow === "scroll";
  // The primary cell lays its content and its lines on grid rows of its
  // own (subgrid), so the other cells stay level with its first line.
  const gridded = lines || (scroll && detailed);
  useEffect(() => {
    // README: rowDetail holds controls only in a row without rowLink;
    // under the stretched link they could not be clicked.
    if (process.env.NODE_ENV === "production") return;
    if (linked && detailRef.current?.querySelector(FOCUSABLE))
      console.error(
        "DataTable: rowDetail holds a control while the row has a rowLink; the row link covers it. Use plain text, or no rowLink.",
      );
    // A column that can give way (on the row's line or omittable): its
    // cell is then visually hidden, so a control in it would be an
    // invisible focus stop.
    if (
      [...(rowRef.current?.querySelectorAll("td[data-give]") ?? [])].some(
        (cell) => cell.querySelector(FOCUSABLE),
      )
    )
      console.error(
        "DataTable: a column that can give way (not primary, not status) holds a control; such a cell would be focusable while visually hidden. Keep it to text.",
      );
  });
  return (
    <tr
      ref={rowRef}
      role="row"
      data-slot="data-table-row"
      data-row-key={rowId}
      aria-describedby={detailed && !linked ? detailId : undefined}
      onPointerEnter={wakeNow}
      onFocus={wake}
      className={cn(
        "group/row relative isolate border-b border-line-soft last:border-b-0",
        "transition-colors duration-fast ease-standard hover:bg-subtle",
        rowLink && "cursor-pointer",
        rowGrid(overflow),
      )}
    >
      {columns.map((column) => {
        const content = column.cell(row);
        if (column.role === "primary") {
          const inner = (
            <span
              id={action ? nameId : undefined}
              className={cn(
                "relative z-[1] flex w-full min-w-0 items-center gap-3",
                gridded && !linked && scroll && "py-2",
              )}
            >
              {column.truncate ? (
                // Grows to its row's width: in a stacked row a cut text
                // takes no width of its own (--truncate-contain), so a
                // name that did not grow would be 0 px wide.
                <Truncate text={column.truncate(row)} className="flex-1">
                  {content}
                </Truncate>
              ) : (
                content
              )}
            </span>
          );
          const link = rowLink
            ? oneCallerElement<{ className?: string }>(
                rowLink(row, inner),
                "DataTable's rowLink",
              )
            : null;
          return (
            <td
              key={column.id}
              role="cell"
              {...cellLayout(column, overflow)}
              // Its content and lines on grid rows of its own (four in a
              // cut table: content, phoneDetail, the row's line,
              // rowDetail; styles.css), so the other cells stay level
              // with its first line.
              data-lines={gridded && !scroll ? "" : undefined}
              className={cn(
                cellClasses(column, overflow),
                gridded &&
                  scroll &&
                  "row-span-2 grid grid-cols-1 grid-rows-subgrid py-0",
              )}
            >
              {link
                ? cloneElement(link, {
                    "data-slot": "data-table-link",
                    "aria-describedby": detailed ? detailId : undefined,
                    className: cn(
                      LINK,
                      gridded && scroll && "py-2",
                      corner && "after:rounded-b-card",
                      link.props.className,
                    ),
                  } as { className: string })
                : inner}
              {lines && phoned ? (
                // Stacked rows only: the page's own second line.
                <div data-slot="data-table-detail" className={LINE}>
                  {phone}
                </div>
              ) : null}
              {lines && lineColumns.length > 0 ? (
                // The values of columns that gave way, "Header: value".
                // Their cells are still in the row for assistive
                // technology, so this line is hidden from it.
                <div
                  data-slot="data-table-secondary"
                  aria-hidden="true"
                  // Never a focus stop: a copy of cells that stay in the row.
                  inert
                  data-normal={
                    lineColumns.some((line) => !dropsFirst(line)) || undefined
                  }
                  data-low={lineColumns.some(dropsFirst) || undefined}
                  className={LINE}
                >
                  {lineColumns.map((line) => (
                    <span
                      key={line.id}
                      data-slot="data-table-secondary-item"
                      data-give={dropsFirst(line) ? "low" : "normal"}
                      className="min-w-0 [overflow-wrap:anywhere]"
                    >
                      <span className="font-medium">{line.label}:</span>{" "}
                      {line.cell(row)}
                    </span>
                  ))}
                </div>
              ) : null}
              {detailed ? (
                // Outside the link: never nested in it. Under the stretched
                // link of a linked row (plain text, as every cell); its own
                // controls only in a row without rowLink. As wide as the
                // table (its container; the scroll box of a table that
                // scrolls), less the frame's padding.
                <div
                  ref={detailRef}
                  id={detailId}
                  data-slot="data-table-row-detail"
                  className={cn(LINE, scroll && "w-[calc(100cqi-2.5rem)] pb-3")}
                >
                  {detail}
                </div>
              ) : null}
            </td>
          );
        }
        if (column.truncate) {
          const text = column.truncate(row);
          const cut = <Truncate text={text}>{content}</Truncate>;
          const copy = rowLink
            ? oneCallerElement<{ className?: string }>(
                rowLink(row, cut),
                "DataTable's rowLink",
              )
            : null;
          return (
            <td
              key={column.id}
              role="cell"
              {...cellLayout(column, overflow)}
              className={cellClasses(column, overflow)}
            >
              {copy ? (
                <>
                  {cloneElement(copy, {
                    "data-slot": "data-table-cell-link",
                    tabIndex: -1,
                    "aria-hidden": true,
                    className: cn(
                      "relative z-[1] block min-w-0 text-inherit no-underline outline-none",
                      copy.props.className,
                    ),
                  } as { className: string })}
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
            {...cellLayout(column, overflow)}
            className={cellClasses(column, overflow)}
          >
            {column.phoneLabel &&
            column.label &&
            column.priority === "always" &&
            !scroll ? (
              // Shown in a stacked row only (styles.css).
              <span aria-hidden="true" data-slot="data-table-cell-label">
                {column.label}
              </span>
            ) : null}
            {content}
          </td>
        );
      })}
      {action !== undefined ? (
        <td
          role="cell"
          data-slot="data-table-action"
          data-place={scroll ? undefined : "action"}
          className={actionCellClasses(overflow)}
        >
          {/* null: no button; the cell stays, so the columns line up. */}
          {action ? <RowActionButton action={action} nameId={nameId} /> : null}
        </td>
      ) : null}
      {rowMenu && rowMenuLabel ? (
        <td
          role="cell"
          data-slot="data-table-menu"
          data-place={scroll ? undefined : "menu"}
          className={
            scroll
              ? cn(
                  SCROLL_CELL,
                  "relative z-[1] w-14 cursor-default py-1 pr-3 text-end",
                )
              : "relative z-[1] cursor-default text-end align-middle"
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
    </tr>
  );
}

/**
 * A row's action (#1307): a small Button, secondary (danger for a
 * destructive one), keeping its 32 px on phones with a 44 px tap area.
 * Named by its label and the row's primary cell (aria-labelledby: its
 * own id, then the cell's content), so each row's button says which
 * row it acts on; an action's own aria-label or aria-labelledby wins.
 * Disabled with a reason it stays a tab stop, described by the reason
 * (Button). A link action (render) is a link with the button's look.
 */
function RowActionButton({
  action: {
    label,
    icon,
    tone = "default",
    onClick,
    disabled,
    disabledReason,
    render,
    ...native
  },
  nameId,
}: {
  action: PageActionProps;
  nameId: string;
}) {
  const ownId = useId();
  const id = native.id ?? ownId;
  const named =
    native["aria-label"] !== undefined ||
    native["aria-labelledby"] !== undefined;
  const shared = {
    ...native,
    id,
    "aria-labelledby": named ? native["aria-labelledby"] : `${id} ${nameId}`,
    "data-row-action": "",
    variant: tone === "danger" ? ("danger" as const) : ("secondary" as const),
    size: "small" as const,
    phoneTarget: "area" as const,
    icon,
    onClick,
    disabled,
    disabledReason,
  };
  return render ? (
    <Button {...shared} asChild>
      {cloneElement(
        oneCallerElement(render, "A row action's render"),
        undefined,
        label,
      )}
    </Button>
  ) : (
    <Button {...shared}>{label}</Button>
  );
}
