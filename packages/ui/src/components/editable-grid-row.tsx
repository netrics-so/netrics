"use client";

import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
} from "react";

import { isClipboardBlock, parseClipboardBlock } from "#lib/clipboard-block";
import { isComposing } from "#lib/composing";
import { cn } from "#lib/cn";

import { RowMenu } from "./data-table-menu";
import { DropdownMenuItem } from "./dropdown-menu";
import type {
  EditableGridColumn,
  EditableGridLabels,
  EditableGridProps,
  EditableGridRow,
} from "./editable-grid";
import { Button } from "./button";
import { Icon } from "./icon";

/*
 * EditableGrid's rows (editable-grid.tsx): a row of cells and the text
 * box of the cell being edited.
 */

export type Place = { row: number; column: number };
export type Editing = Place & {
  text: string;
  caret: "end" | "all";
  /** Started by typing: the text already differs from the cell's. */
  changed: boolean;
};

/** The checkbox cell's column. */
export const GRID_SELECT = -1;
const SELECT = GRID_SELECT;

/** The least height of the scroll box: header and rows, at most 14 rem. */
export const floorRem = (rows: number) =>
  rows === 0 ? 14 : Math.min(14, 2.75 + 2.5 * rows + 0.125);

export type GridRowProps = {
  row: EditableGridRow;
  index: number;
  last: boolean;
  columns: readonly EditableGridColumn[];
  format: EditableGridProps["format"];
  errors: ReadonlyMap<number, string> | undefined;
  selected: boolean;
  live: boolean;
  /** The grid's active cell, when it is in this row (the tab stop). */
  activeColumn: number | null;
  editing: Editing | null;
  disabled: boolean;
  labels: { current: { labels: EditableGridLabels } };
  onToggle: (key: string) => void;
  onWake: (key: string) => void;
  onRemove: (index: number) => void;
  onCommit: (text: string, move: "down" | "next" | "previous" | null) => void;
  onCancel: () => void;
  onPasteBlock: (block: string[][]) => void;
  onPending: (pending: boolean) => void;
};

function sameErrors(
  a: ReadonlyMap<number, string> | undefined,
  b: ReadonlyMap<number, string> | undefined,
) {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const [column, message] of a)
    if (b.get(column) !== message) return false;
  return true;
}

/*
 * One row, rendered again only when its own cells, problems, selection,
 * focus or edit change: typing in a cell of a 500-row grid renders the
 * one editor, and a change renders one row.
 */
export const GridRow = memo(
  function GridRow({
    row,
    index,
    last,
    columns,
    format,
    errors,
    selected,
    live,
    activeColumn,
    editing,
    disabled,
    labels: labelsRef,
    onToggle,
    onWake,
    onRemove,
    onCommit,
    onCancel,
    onPasteBlock,
    onPending,
  }: GridRowProps) {
    const labels = labelsRef.current.labels;
    const stop = (column: number) => (activeColumn === column ? 0 : -1);
    const border = last ? "" : "border-b border-line-soft";
    const menuColumn = columns.length;
    return (
      <tr
        role="row"
        aria-rowindex={index + 2}
        aria-selected={selected}
        onPointerEnter={() => onWake(row.key)}
        onFocusCapture={() => onWake(row.key)}
        className="group/row aria-selected:bg-subtle"
      >
        <td
          role="gridcell"
          data-grid-cell=""
          data-row={index}
          data-column={SELECT}
          aria-colindex={1}
          className={cn("h-10 p-0 max-phone:h-11", border)}
        >
          {/* The whole cell toggles: a 40 px target (44 px on phones). */}
          <label className="relative flex h-full cursor-pointer items-center gap-2 pr-1 pl-3">
            <input
              type="checkbox"
              tabIndex={stop(SELECT)}
              checked={selected}
              aria-label={labels.selectRow(index)}
              onChange={() => onToggle(row.key)}
              className="peer size-5 shrink-0 cursor-pointer appearance-none rounded-small bg-surface shadow-[inset_0_0_0_1.5px_var(--ink-faint)] outline-none checked:bg-accent checked:shadow-none focus-visible:focus-ring"
            />
            <Icon
              name="check"
              size={14}
              strokeWidth={2.5}
              className="pointer-events-none absolute left-[3px] hidden text-on-accent peer-checked:block"
            />
            <span
              aria-hidden="true"
              className="truncate text-[13px] text-ink-muted tabular-nums"
            >
              {index + 1}
            </span>
          </label>
        </td>
        {columns.map((column, at) => {
          const value = row.cells[at] ?? "";
          const text = format?.(value, at, row.key) ?? value;
          const problem = errors?.get(at);
          const edited = editing?.column === at ? editing : null;
          return (
            <td
              key={column.id}
              role="gridcell"
              data-grid-cell=""
              data-row={index}
              data-column={at}
              aria-colindex={at + 2}
              aria-invalid={problem ? true : undefined}
              aria-readonly={disabled || undefined}
              tabIndex={edited ? -1 : stop(at)}
              title={
                edited
                  ? undefined
                  : [text, problem].filter(Boolean).join("\n") || undefined
              }
              className={cn(
                "relative h-10 max-w-0 cursor-cell px-3 outline-none focus:focus-ring-inset max-phone:h-11",
                border,
                column.align === "end" && "text-right tabular-nums",
                problem && "bg-bad-tint",
                edited && "focus-within:focus-ring-inset",
              )}
            >
              {edited ? (
                <CellEditor
                  initial={edited}
                  label={labels.cell(index, column.label)}
                  align={column.align}
                  problem={problem}
                  onCommit={onCommit}
                  onCancel={onCancel}
                  onPasteBlock={onPasteBlock}
                  onPending={onPending}
                />
              ) : (
                <span className="flex min-w-0 items-center gap-1">
                  <span className="min-w-0 flex-1 truncate">{text}</span>
                  {problem ? (
                    <>
                      <Icon
                        name="error"
                        size={14}
                        className="shrink-0 text-bad"
                      />
                      <span className="sr-only">{problem}</span>
                    </>
                  ) : null}
                </span>
              )}
            </td>
          );
        })}
        <td
          role="gridcell"
          data-grid-cell=""
          data-row={index}
          data-column={menuColumn}
          aria-colindex={menuColumn + 2}
          className={cn("h-10 px-1 text-right max-phone:h-11", border)}
        >
          <RowMenu
            live={live}
            onLive={() => onWake(row.key)}
            label={labels.rowMenu(index)}
            tabIndex={stop(menuColumn)}
          >
            {() => (
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                disabled={disabled}
                onClick={() => onRemove(index)}
              >
                {labels.removeRow}
              </DropdownMenuItem>
            )}
          </RowMenu>
        </td>
      </tr>
    );
  },
  (a, b) =>
    a.row === b.row &&
    a.index === b.index &&
    a.last === b.last &&
    a.columns === b.columns &&
    a.format === b.format &&
    sameErrors(a.errors, b.errors) &&
    a.selected === b.selected &&
    a.live === b.live &&
    a.activeColumn === b.activeColumn &&
    a.editing === b.editing &&
    a.disabled === b.disabled,
);

/** The text box of the cell being edited; its typing renders itself only. */
function CellEditor({
  initial,
  label,
  align,
  problem,
  onCommit,
  onCancel,
  onPasteBlock,
  onPending,
}: {
  initial: Editing;
  label: string;
  align: EditableGridColumn["align"];
  problem: string | undefined;
  onCommit: GridRowProps["onCommit"];
  onCancel: () => void;
  onPasteBlock: (block: string[][]) => void;
  onPending: (pending: boolean) => void;
}) {
  const [text, setText] = useState(initial.text);
  const done = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const box = input.current;
    if (!box) return;
    box.focus({ preventScroll: true });
    if (initial.caret === "all") box.select();
    else box.setSelectionRange(box.value.length, box.value.length);
    // An edit started by typing holds unsaved text from its first key.
    if (initial.changed) onPending(true);
  }, [initial, onPending]);
  const finish = (move: Parameters<GridRowProps["onCommit"]>[1]) => {
    if (done.current) return;
    done.current = true;
    onCommit(text, move);
  };
  return (
    <input
      ref={input}
      data-grid-editor=""
      aria-label={label}
      aria-invalid={problem ? true : undefined}
      value={text}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => {
        setText(event.target.value);
        onPending(true);
      }}
      onBlur={() => finish(null)}
      onKeyDown={(event) => {
        // An input method's Enter or Escape confirms or drops its
        // candidate: not the cell's.
        if (isComposing(event.nativeEvent)) return;
        if (event.key === "Enter") {
          event.preventDefault();
          finish("down");
        } else if (event.key === "Tab") {
          event.preventDefault();
          finish(event.shiftKey ? "previous" : "next");
        } else if (event.key === "Escape") {
          // The cell's own Escape: not a layer's.
          event.preventDefault();
          event.stopPropagation();
          done.current = true;
          onCancel();
        }
      }}
      onPaste={(event) => {
        const pasted = event.clipboardData.getData("text/plain");
        if (!isClipboardBlock(pasted)) return;
        event.preventDefault();
        done.current = true;
        onPasteBlock(parseClipboardBlock(pasted));
      }}
      className={cn(
        "absolute inset-0 size-full min-w-0 bg-surface px-3 text-sm text-ink outline-none",
        align === "end" && "text-right tabular-nums",
      )}
    />
  );
}

/** While rows are selected: their count (polite) and Remove, Clear. */
export function SelectionBar({
  count,
  labels,
  disabled,
  onRemove,
  onClear,
}: {
  count: number;
  labels: EditableGridLabels;
  disabled: boolean;
  onRemove: () => void;
  onClear: () => void;
}) {
  return (
    <div
      data-slot="editable-grid-selection"
      className="flex flex-wrap items-center gap-2"
    >
      <span role="status" className="text-sm text-ink-muted">
        {labels.selected(count)}
      </span>
      <Button
        variant="secondary"
        size="small"
        icon="trash"
        disabled={disabled}
        onClick={onRemove}
      >
        {labels.removeSelected(count)}
      </Button>
      <Button variant="ghost" size="small" onClick={onClear}>
        {labels.clearSelection}
      </Button>
    </div>
  );
}

/**
 * The scroll box's props with no rows, when nothing in it takes the
 * focus: a named region and tab stop, so the keyboard can scroll it and a
 * block can be pasted into it (from the first cell on).
 */
export function emptyBox(label: string, onPaste: (block: string[][]) => void) {
  return {
    role: "region",
    "aria-label": label,
    tabIndex: 0,
    onPaste: (event: ClipboardEvent<HTMLDivElement>) => {
      event.preventDefault();
      onPaste(parseClipboardBlock(event.clipboardData.getData("text/plain")));
    },
  };
}
