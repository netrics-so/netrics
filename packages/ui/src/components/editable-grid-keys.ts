import type { KeyboardEvent } from "react";

import type { Editing, Place } from "./editable-grid-row";
import { GRID_SELECT } from "./editable-grid-row";

/*
 * EditableGrid's keyboard in navigation mode (editable-grid.tsx): the
 * arrow keys, Home, End and the page keys move between cells; Tab moves
 * on within a row; Enter or F2 edits; typing replaces; Delete clears;
 * Shift+Space selects the row; an input method's first key (Process)
 * opens the cell with its text selected, so the composition replaces it.
 * The cell editor's own keys are its own.
 */

const PAGE = 10;

/** The cell an element is in (its row and column), in this table. */
export function cellPlace(
  table: HTMLTableElement | null,
  element: EventTarget | null,
): Place | null {
  const cell = (element as Element | null)?.closest?.<HTMLElement>(
    "[data-grid-cell]",
  );
  if (!cell || !table?.contains(cell)) return null;
  return { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
}

/** Whether an element is (in) the cell editor. */
export const isEditor = (element: EventTarget | null) =>
  !!(element as Element | null)?.closest?.("[data-grid-editor]");

export function gridKeyDown(
  event: KeyboardEvent<HTMLTableElement>,
  grid: {
    table: HTMLTableElement | null;
    rowCount: number;
    lastColumn: number;
    menuColumn: number;
    disabled: boolean;
    focusAt: (at: Place) => void;
    shown: (row: number, column: number) => string;
    onClear: (at: Place) => void;
    onToggle: (row: number) => void;
    onEdit: (
      at: Place,
      text: string,
      caret: Editing["caret"],
      composing: boolean,
    ) => void;
  },
) {
  if (isEditor(event.target)) return;
  const at = cellPlace(grid.table, event.target);
  if (!at) return;
  const data = at.column >= 0 && at.column <= grid.lastColumn;
  const command = event.ctrlKey || event.metaKey;
  const move = (to: Place) => {
    event.preventDefault();
    event.stopPropagation();
    grid.focusAt({
      row: Math.max(0, Math.min(to.row, grid.rowCount - 1)),
      column: Math.max(GRID_SELECT, Math.min(to.column, grid.menuColumn)),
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
        row: command ? grid.rowCount - 1 : at.row,
        column: grid.lastColumn,
      });
  }
  if (!data) return;
  if (event.key === "Tab") {
    // On to the next cell of the row; after its last, out of the grid.
    const to = at.column + (event.shiftKey ? -1 : 1);
    if (to < 0 || to > grid.lastColumn) return;
    return move({ ...at, column: to });
  }
  if (event.key === " " && event.shiftKey) {
    event.preventDefault();
    grid.onToggle(at.row);
    return;
  }
  if (grid.disabled || command || event.altKey) return;
  const text = grid.shown(at.row, at.column);
  if (event.key === "Enter" || event.key === "F2") {
    event.preventDefault();
    grid.onEdit(at, text, "end", false);
  } else if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    if (text !== "") grid.onClear(at);
  } else if (event.key === "Process" || event.nativeEvent.isComposing) {
    // An input method starts composing: the cell's text box opens with
    // the text selected (not prevented: the composition goes on there,
    // replacing it; nothing composed, nothing changes).
    grid.onEdit(at, text, "all", true);
  } else if (event.key.length === 1) {
    // Typing replaces the text, as in a spreadsheet.
    event.preventDefault();
    grid.onEdit(at, event.key, "end", false);
  }
}
