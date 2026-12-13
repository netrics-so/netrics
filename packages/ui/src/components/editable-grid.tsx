"use client";

import {
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";

import { parseClipboardBlock } from "#lib/clipboard-block";
import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Button } from "./button";
import {
  GRID_SELECT,
  GridRow,
  type Editing,
  type Place,
  floorRem,
  useEmptyStop,
} from "./editable-grid-row";

/*
 * A small table edited in place, like a spreadsheet (a reference table's
 * rows): one tab stop, the arrow keys move between cells, Enter edits,
 * a pasted block fills cells from the focused one. README "Editable
 * grid" has the whole contract; the rows are editable-grid-row.tsx.
 */

export type EditableGridColumn = {
  id: string;
  /** The header. */
  label: string;
  /** A quieter second line under it (the type). */
  description?: string;
  /** end: figures (tabular numerals). */
  align?: "start" | "end";
};

export type EditableGridRow = {
  /** Stable across edits, inserts and removals. */
  key: string;
  cells: readonly string[];
};

export type EditableGridHandle = {
  /** Focuses a cell (a problem to show), scrolled into view. */
  focusCell: (row: number, column: number) => void;
};

export type EditableGridLabels = {
  addRow: string;
  /** The text box's name while a cell is edited ("Price, row 3"). */
  cell: (row: number, column: string) => string;
  /** A row's checkbox ("Select row 3"). */
  selectRow: (row: number) => string;
  /** A row's menu button ("Actions for row 3"). */
  rowMenu: (row: number) => string;
  removeRow: string;
  /** "Remove 3 rows". */
  removeSelected: (count: number) => string;
  clearSelection: string;
  /** "3 rows selected": a polite live region. */
  selected: (count: number) => string;
};

export type EditableGridProps = {
  /** The grid's name (its caption). */
  label: string;
  /** How to use it (the keys), under the grid; describes it. */
  description?: string;
  columns: readonly EditableGridColumn[];
  rows: readonly EditableGridRow[];
  /** The text shown and edited for a stored value; by default itself. */
  format?: (value: string, column: number) => string;
  /** Per row key, the cells that hold a problem and what it is. */
  errors?: ReadonlyMap<string, ReadonlyMap<number, string>>;
  /** A cell's new text, as typed (cleared: ""). */
  onCellChange: (row: number, column: number, text: string) => void;
  /** A pasted block from a cell on; rows past the last are the caller's. */
  onPaste: (row: number, column: number, block: string[][]) => void;
  onAddRow: () => void;
  /** Indexes, ascending. */
  onRemoveRows: (rows: number[]) => void;
  /** With no rows: an EmptyState, centred in the part that shows. */
  empty: ReactNode;
  labels: EditableGridLabels;
  /** While the caller saves: nothing can be changed. */
  disabled?: boolean;
  /**
   * Whether a cell's edit holds text not yet kept (Enter, Tab, a click
   * elsewhere keep it): unsaved input for the page's leave guard.
   */
  onEditingChange?: (pending: boolean) => void;
  ref?: Ref<EditableGridHandle>;
} & NativeAttributes;

const SELECT = GRID_SELECT;
const PAGE = 10;
const same = (a: Place | null, b: Place | null) =>
  a?.row === b?.row && a?.column === b?.column;

export function EditableGrid({
  label,
  description,
  columns,
  rows,
  format,
  errors,
  onCellChange,
  onPaste,
  onAddRow,
  onRemoveRows,
  empty,
  labels,
  disabled = false,
  onEditingChange,
  ref,
  ...native
}: EditableGridProps) {
  const table = useRef<HTMLTableElement>(null);
  const descriptionId = `${useId()}description`;
  const [active, setActive] = useState<Place>({ row: 0, column: 0 });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [live, setLive] = useState<ReadonlySet<string>>(new Set());
  // Where the focus goes after the next render (a new row, an edit done).
  const pending = useRef<Place | null>(null);
  const lastColumn = columns.length - 1;
  const menuColumn = columns.length;

  // The latest props and state for the handlers the rows share, so the
  // rows' memo holds while the caller re-renders.
  const latest = useRef({
    rows,
    format,
    onCellChange,
    onPaste,
    onRemoveRows,
    labels,
    disabled,
    editing,
    active,
    onEditingChange,
  });
  latest.current = {
    rows,
    format,
    onCellChange,
    onPaste,
    onRemoveRows,
    labels,
    disabled,
    editing,
    active,
    onEditingChange,
  };
  const report = useCallback(
    (pending: boolean) => latest.current.onEditingChange?.(pending),
    [],
  );
  // An edit that ends (kept, cancelled, the grid gone) holds nothing.
  const editingNow = editing !== null;
  useLayoutEffect(() => {
    if (!editingNow) report(false);
  }, [editingNow, report]);
  useLayoutEffect(() => () => report(false), [report]);
  const shown = useCallback((row: number, column: number) => {
    const value = latest.current.rows[row]?.cells[column] ?? "";
    return latest.current.format?.(value, column) ?? value;
  }, []);

  // Rows gone: the active cell stays inside; their selections drop.
  const rowCount = rows.length;
  const place: Place = {
    row: Math.max(0, Math.min(active.row, rowCount - 1)),
    column: Math.max(SELECT, Math.min(active.column, menuColumn)),
  };
  const keys = new Set(rows.map((row) => row.key));
  const chosen = [...selected].filter((key) => keys.has(key));

  const target = (at: Place): HTMLElement | null => {
    const cell = table.current?.querySelector<HTMLElement>(
      `[data-grid-cell][data-row="${at.row}"][data-column="${at.column}"]`,
    );
    if (!cell) return null;
    return at.column === SELECT || at.column === menuColumn
      ? cell.querySelector<HTMLElement>("input,button")
      : cell;
  };
  const focusAt = useCallback(
    (at: Place) => {
      setActive(at);
      const element = target(at);
      if (element) {
        element.focus({ preventScroll: true });
        element.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      } else pending.current = at;
    },
    // target reads the table and menuColumn only.
    [menuColumn],
  );
  useLayoutEffect(() => {
    const at = pending.current;
    if (!at || at.row >= rowCount) return;
    pending.current = null;
    focusAt(at);
  });
  useImperativeHandle(
    ref,
    () => ({
      focusCell: (row, column) => {
        setEditing(null);
        focusAt({ row, column });
      },
    }),
    [focusAt],
  );

  const startEditing = (at: Place, text: string, caret: Editing["caret"]) => {
    if (disabled || at.column < 0 || at.column > lastColumn) return;
    setActive(at);
    setEditing({ ...at, text, caret });
  };
  const commit = useCallback(
    (text: string, move: "down" | "next" | "previous" | null) => {
      const current = latest.current.editing;
      if (!current) return;
      const { row, column } = current;
      setEditing(null);
      if (text !== shown(row, column))
        latest.current.onCellChange(row, column, text);
      if (!move) return;
      const last = latest.current.rows.length - 1;
      const next =
        move === "down"
          ? { row: Math.min(row + 1, last), column }
          : move === "next"
            ? column < lastColumn
              ? { row, column: column + 1 }
              : row < last
                ? { row: row + 1, column: 0 }
                : { row, column }
            : column > 0
              ? { row, column: column - 1 }
              : row > 0
                ? { row: row - 1, column: lastColumn }
                : { row, column };
      pending.current = next;
      setActive(next);
    },
    [lastColumn, shown],
  );
  const cancel = useCallback(() => {
    const current = latest.current.editing;
    if (!current) return;
    setEditing(null);
    pending.current = { row: current.row, column: current.column };
  }, []);
  const pasteBlock = useCallback((block: string[][]) => {
    const current = latest.current.editing ?? latest.current.active;
    setEditing(null);
    latest.current.onPaste(current.row, current.column, block);
    pending.current = { row: current.row, column: current.column };
  }, []);

  const placeOf = (element: EventTarget | null): Place | null => {
    const cell = (element as Element | null)?.closest?.<HTMLElement>(
      "[data-grid-cell]",
    );
    if (!cell || !table.current?.contains(cell)) return null;
    return {
      row: Number(cell.dataset.row),
      column: Number(cell.dataset.column),
    };
  };
  const isEditor = (element: EventTarget | null) =>
    !!(element as Element | null)?.closest?.("[data-grid-editor]");

  function onKeyDownCapture(event: KeyboardEvent<HTMLTableElement>) {
    if (isEditor(event.target)) return;
    const at = placeOf(event.target);
    if (!at) return;
    const data = at.column >= 0 && at.column <= lastColumn;
    const command = event.ctrlKey || event.metaKey;
    const move = (to: Place) => {
      event.preventDefault();
      event.stopPropagation();
      focusAt({
        row: Math.max(0, Math.min(to.row, rowCount - 1)),
        column: Math.max(SELECT, Math.min(to.column, menuColumn)),
      });
    };
    switch (event.key) {
      case "ArrowUp":
        return move({ ...at, row: at.row - 1 });
      case "ArrowDown":
        return move({ ...at, row: at.row + 1 });
      case "ArrowLeft":
        return move({ ...at, column: at.column - 1 });
      case "ArrowRight":
        return move({ ...at, column: at.column + 1 });
      case "PageUp":
        return move({ ...at, row: at.row - PAGE });
      case "PageDown":
        return move({ ...at, row: at.row + PAGE });
      case "Home":
        return move({ row: command ? 0 : at.row, column: 0 });
      case "End":
        return move({
          row: command ? rowCount - 1 : at.row,
          column: lastColumn,
        });
    }
    if (!data) return;
    if (event.key === "Tab") {
      // On to the next cell of the row; after its last, out of the grid.
      const to = at.column + (event.shiftKey ? -1 : 1);
      if (to < 0 || to > lastColumn) return;
      return move({ ...at, column: to });
    }
    if (event.key === " " && event.shiftKey) {
      event.preventDefault();
      toggleRow(rows[at.row]!.key);
      return;
    }
    if (disabled || command || event.altKey) return;
    if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      startEditing(at, shown(at.row, at.column), "end");
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      if (shown(at.row, at.column) !== "") onCellChange(at.row, at.column, "");
    } else if (event.key.length === 1) {
      // Typing replaces the text, as in a spreadsheet.
      event.preventDefault();
      startEditing(at, event.key, "end");
    }
  }

  const wake = useCallback(
    (key: string) =>
      setLive((current) =>
        current.has(key) ? current : new Set(current).add(key),
      ),
    [],
  );
  const removeOne = useCallback(
    (index: number) => {
      latest.current.onRemoveRows([index]);
      const remaining = latest.current.rows.length - 1;
      if (remaining > 0)
        pending.current = {
          row: Math.min(index, remaining - 1),
          column: menuColumn,
        };
    },
    [menuColumn],
  );
  const toggleRow = useCallback(
    (key: string) =>
      setSelected((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      }),
    [],
  );

  // A click on the active cell edits it (a tap on a touch screen too).
  const wasActive = useRef(false);
  function onMouseDown(event: MouseEvent<HTMLTableElement>) {
    const at = placeOf(event.target);
    wasActive.current =
      !!at &&
      same(at, place) &&
      document.activeElement === target(at) &&
      !isEditor(event.target);
  }
  function onClick(event: MouseEvent<HTMLTableElement>) {
    const at = placeOf(event.target);
    if (!at || isEditor(event.target)) return;
    if (wasActive.current && at.column >= 0 && at.column <= lastColumn)
      startEditing(at, shown(at.row, at.column), "end");
    wasActive.current = false;
  }
  function onDoubleClick(event: MouseEvent<HTMLTableElement>) {
    const at = placeOf(event.target);
    if (!at || isEditor(event.target)) return;
    startEditing(at, shown(at.row, at.column), "end");
  }
  function onPasteEvent(event: ClipboardEvent<HTMLTableElement>) {
    if (isEditor(event.target) || disabled) return;
    const at = placeOf(event.target);
    if (!at || at.column < 0 || at.column > lastColumn) return;
    event.preventDefault();
    setActive(at);
    onPaste(
      at.row,
      at.column,
      parseClipboardBlock(event.clipboardData.getData("text/plain")),
    );
  }
  function onCopyEvent(event: ClipboardEvent<HTMLTableElement>) {
    if (isEditor(event.target)) return;
    const at = placeOf(event.target);
    if (!at || at.column < 0 || at.column > lastColumn) return;
    // Text selected on the page is the browser's to copy.
    if (window.getSelection()?.toString()) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", shown(at.row, at.column));
  }

  const [scroller, stop] = useEmptyStop(rowCount);

  const editingHere = editing && editing.row < rowCount ? editing : null;
  return (
    <div
      data-slot="editable-grid"
      className="flex min-h-0 min-w-0 flex-col gap-3"
    >
      {chosen.length > 0 ? (
        <div
          data-slot="editable-grid-selection"
          className="flex flex-wrap items-center gap-2"
        >
          <span role="status" className="text-sm text-ink-muted">
            {labels.selected(chosen.length)}
          </span>
          <Button
            variant="secondary"
            size="small"
            icon="trash"
            disabled={disabled}
            onClick={() => {
              const indexes = rows.flatMap((row, index) =>
                selected.has(row.key) ? [index] : [],
              );
              setSelected(new Set());
              onRemoveRows(indexes);
              const remaining = rowCount - indexes.length;
              if (remaining > 0)
                pending.current = {
                  row: Math.min(indexes[0]!, remaining - 1),
                  column: SELECT,
                };
            }}
          >
            {labels.removeSelected(chosen.length)}
          </Button>
          <Button
            variant="ghost"
            size="small"
            onClick={() => setSelected(new Set())}
          >
            {labels.clearSelection}
          </Button>
        </div>
      ) : null}
      <div
        ref={scroller}
        data-slot="editable-grid-scroll"
        {...(stop ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
        // In a short pane: not below about five rows; the pane scrolls.
        style={{ minHeight: `${floorRem(rowCount)}rem` }}
        className="@container min-w-0 scroll-pt-14 overflow-auto overscroll-contain rounded-card outline-none contain-inline-size focus-visible:focus-ring"
      >
        <div className="w-max min-w-full overflow-clip rounded-card border border-line bg-surface">
          <table
            {...native}
            ref={table}
            role="grid"
            aria-rowcount={rowCount + 1}
            aria-colcount={columns.length + 2}
            aria-describedby={
              [native["aria-describedby"], description ? descriptionId : null]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onKeyDownCapture={onKeyDownCapture}
            onMouseDown={onMouseDown}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            onPaste={onPasteEvent}
            onCopy={onCopyEvent}
            onFocus={(event) => {
              const at = placeOf(event.target);
              if (at && !same(at, active)) setActive(at);
            }}
            className="w-max min-w-full table-fixed border-separate border-spacing-0 text-sm text-ink"
          >
            <caption className="sr-only">{label}</caption>
            <colgroup>
              <col className="w-16" />
              {columns.map((column) => (
                <col key={column.id} className="w-48" />
              ))}
              <col className="w-14" />
            </colgroup>
            <thead role="rowgroup">
              <tr role="row" aria-rowindex={1}>
                <th aria-hidden="true" className={HEADER} />
                {columns.map((column, index) => (
                  <th
                    key={column.id}
                    role="columnheader"
                    scope="col"
                    aria-colindex={index + 2}
                    className={cn(
                      HEADER,
                      "px-3 text-left font-[560]",
                      column.align === "end" && "text-right",
                    )}
                  >
                    <span className="block truncate" title={column.label}>
                      {column.label}
                    </span>
                    {column.description ? (
                      <span className="block truncate text-[13px] font-normal text-ink-muted">
                        {column.description}
                      </span>
                    ) : null}
                  </th>
                ))}
                <th aria-hidden="true" className={HEADER} />
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map((row, index) => (
                <GridRow
                  key={row.key}
                  row={row}
                  index={index}
                  last={index === rowCount - 1}
                  columns={columns}
                  format={format}
                  errors={errors?.get(row.key)}
                  selected={selected.has(row.key)}
                  live={live.has(row.key)}
                  activeColumn={place.row === index ? place.column : null}
                  editing={editingHere?.row === index ? editingHere : null}
                  disabled={disabled}
                  labels={latest}
                  onToggle={toggleRow}
                  onWake={wake}
                  onRemove={removeOne}
                  onCommit={commit}
                  onCancel={cancel}
                  onPasteBlock={pasteBlock}
                  onPending={report}
                />
              ))}
            </tbody>
          </table>
          {rowCount === 0 ? (
            <div
              data-slot="editable-grid-empty"
              // The empty state stays in the part of the box that shows
              // (100cqi of the scroll box, less the frame's borders).
              className="sticky left-0 w-[calc(100cqi-2px)] p-3 phone:p-5"
            >
              {empty}
            </div>
          ) : null}
        </div>
      </div>
      <div>
        <Button
          variant="secondary"
          size="small"
          icon="plus"
          disabled={disabled}
          onClick={() => {
            onAddRow();
            pending.current = { row: rowCount, column: 0 };
          }}
        >
          {labels.addRow}
        </Button>
      </div>
      {description ? (
        <p id={descriptionId} className="m-0 text-[13px] text-ink-muted">
          {description}
        </p>
      ) : null}
    </div>
  );
}

const HEADER =
  "sticky top-0 z-[2] h-11 border-b border-line-soft bg-subtle py-1.5 align-middle text-[13px] text-ink";
