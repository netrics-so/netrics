// @vitest-environment jsdom
import { act, createRef, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import {
  EditableGrid,
  type EditableGridHandle,
  type EditableGridProps,
  type EditableGridRow,
} from "./editable-grid";

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const LABELS: EditableGridProps["labels"] = {
  addRow: "Add row",
  cell: (row, column) => `${column}, row ${row + 1}`,
  selectRow: (row) => `Select row ${row + 1}`,
  rowMenu: (row) => `Actions for row ${row + 1}`,
  removeRow: "Remove row",
  removeSelected: (count) => `Remove ${count} rows`,
  clearSelection: "Clear selection",
  selected: (count) => `${count} selected`,
};
const COLUMNS = [
  { id: "code", label: "Code" },
  { id: "name", label: "Name" },
  {
    id: "price",
    label: "Price",
    description: "Decimal",
    align: "end" as const,
  },
];

let nextKey = 0;
const rowOf = (cells: string[]): EditableGridRow => ({
  key: `r${nextKey++}`,
  cells,
});

/** A grid that keeps its rows, as a page does; calls are recorded. */
function Harness({
  initial,
  calls,
  gridRef,
  errors,
  format,
  onEditingChange,
}: {
  initial: string[][];
  calls: { paste: unknown[]; remove: number[][] };
  gridRef?: React.Ref<EditableGridHandle>;
  errors?: EditableGridProps["errors"];
  format?: EditableGridProps["format"];
  onEditingChange?: (pending: boolean) => void;
}) {
  const [rows, setRows] = useState(() => initial.map(rowOf));
  return (
    <EditableGrid
      ref={gridRef}
      label="Rows"
      description="Arrow keys move."
      data-testid="grid"
      aria-describedby="outside"
      columns={COLUMNS}
      rows={rows}
      errors={errors}
      format={format}
      onEditingChange={onEditingChange}
      labels={LABELS}
      empty={<p>No rows yet.</p>}
      onCellChange={(row, column, text) =>
        setRows((list) =>
          list.map((item, index) =>
            index === row
              ? {
                  ...item,
                  cells: item.cells.map((cell, at) =>
                    at === column ? text : cell,
                  ),
                }
              : item,
          ),
        )
      }
      onPaste={(row, column, block) => {
        calls.paste.push({ row, column, block });
        setRows((list) => {
          const next = [...list];
          block.forEach((values, offset) => {
            const at = row + offset;
            const base = next[at] ?? rowOf(COLUMNS.map(() => ""));
            const cells = [...base.cells];
            values.forEach((value, j) => {
              if (column + j < cells.length) cells[column + j] = value;
            });
            next[at] = { ...base, cells };
          });
          return next;
        });
      }}
      onAddRow={() => setRows((list) => [...list, rowOf(["", "", ""])])}
      onRemoveRows={(indexes) => {
        calls.remove.push(indexes);
        setRows((list) => list.filter((_, index) => !indexes.includes(index)));
      }}
    />
  );
}

const grid = () => document.querySelector<HTMLElement>('[role="grid"]')!;
const cell = (row: number, column: number) =>
  document.querySelector<HTMLElement>(
    `[data-grid-cell][data-row="${row}"][data-column="${column}"]`,
  )!;
const texts = () =>
  [...document.querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll('[data-column]:not([data-column="-1"])')]
      .slice(0, COLUMNS.length)
      .map((td) => td.textContent),
  );
const editor = () =>
  document.querySelector<HTMLInputElement>("[data-grid-editor]");

async function type(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(async () => {
    setter.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function paste(target: Element, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, {
    clipboardData: { getData: () => text, setData: vi.fn() },
  });
  await act(async () => {
    target.dispatchEvent(event);
  });
  await settle();
}

function calls() {
  return { paste: [] as unknown[], remove: [] as number[][] };
}

describe("EditableGrid", () => {
  it("is a named grid with one tab stop; native attributes reach the table", async () => {
    await mount(
      <Harness
        initial={[
          ["a", "Alpha", "1"],
          ["b", "Beta", "2"],
        ]}
        calls={calls()}
      />,
    );
    expect(grid().dataset.testid).toBe("grid");
    expect(grid().querySelector("caption")?.textContent).toBe("Rows");
    // The caller's description first, then the grid's own.
    expect(grid().getAttribute("aria-describedby")).toMatch(/^outside \S+/);
    const stops = [...grid().querySelectorAll("[tabindex]")].filter(
      (element) => element.getAttribute("tabindex") === "0",
    );
    expect(stops).toEqual([cell(0, 0)]);
  });

  it("moves the focus with the arrow keys, Home and End", async () => {
    await mount(
      <Harness
        initial={[
          ["a", "Alpha", "1"],
          ["b", "Beta", "2"],
        ]}
        calls={calls()}
      />,
    );
    cell(0, 0).focus();
    await press("ArrowRight");
    expect(document.activeElement).toBe(cell(0, 1));
    await press("ArrowDown");
    expect(document.activeElement).toBe(cell(1, 1));
    await press("End");
    expect(document.activeElement).toBe(cell(1, 2));
    await press("ArrowRight");
    // The row's menu button.
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Actions for row 2",
    );
    await press("Home");
    expect(document.activeElement).toBe(cell(1, 0));
    await press("ArrowLeft");
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Select row 2",
    );
    // The focused cell is the tab stop now.
    expect(cell(1, 0).tabIndex).toBe(-1);
  });

  it("edits with Enter, keeps it with Enter and moves down", async () => {
    await mount(
      <Harness
        initial={[
          ["a", "Alpha", "1"],
          ["b", "Beta", "2"],
        ]}
        calls={calls()}
      />,
    );
    cell(0, 1).focus();
    await press("Enter");
    expect(editor()?.value).toBe("Alpha");
    expect(editor()?.getAttribute("aria-label")).toBe("Name, row 1");
    await type(editor()!, "Alpha one");
    await press("Enter", {}, editor());
    expect(editor()).toBeNull();
    expect(texts()[0]).toEqual(["a", "Alpha one", "1"]);
    expect(document.activeElement).toBe(cell(1, 1));
  });

  it("cancels an edit with Escape, keeping the text", async () => {
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={calls()} />);
    cell(0, 1).focus();
    await press("F2");
    await type(editor()!, "Changed");
    await press("Escape", {}, editor());
    expect(editor()).toBeNull();
    expect(texts()[0]).toEqual(["a", "Alpha", "1"]);
    expect(document.activeElement).toBe(cell(0, 1));
  });

  it("typing replaces the text; Tab keeps it and goes on to the next row", async () => {
    await mount(
      <Harness
        initial={[
          ["a", "Alpha", "1"],
          ["b", "Beta", "2"],
        ]}
        calls={calls()}
      />,
    );
    cell(0, 2).focus();
    await press("7");
    expect(editor()?.value).toBe("7");
    await press("Tab", {}, editor());
    expect(texts()[0]).toEqual(["a", "Alpha", "7"]);
    expect(document.activeElement).toBe(cell(1, 0));
    // Not editing: Tab moves within the row.
    await press("Tab");
    expect(document.activeElement).toBe(cell(1, 1));
  });

  it("clears a cell with Delete", async () => {
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={calls()} />);
    cell(0, 1).focus();
    await press("Delete");
    expect(texts()[0]).toEqual(["a", "", "1"]);
  });

  it("pastes a block from the focused cell on, rows added by the caller", async () => {
    const recorded = calls();
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={recorded} />);
    cell(0, 1).focus();
    await paste(cell(0, 1), "Beta\t2,5\r\nGamma\t3\r\n");
    expect(recorded.paste).toEqual([
      {
        row: 0,
        column: 1,
        block: [
          ["Beta", "2,5"],
          ["Gamma", "3"],
        ],
      },
    ]);
    expect(texts()).toEqual([
      ["a", "Beta", "2,5"],
      ["", "Gamma", "3"],
    ]);
  });

  it("a block pasted while editing fills the cells too", async () => {
    const recorded = calls();
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={recorded} />);
    cell(0, 0).focus();
    await press("Enter");
    await paste(editor()!, "x\ty");
    expect(editor()).toBeNull();
    expect(texts()[0]).toEqual(["x", "y", "1"]);
  });

  it("marks a cell with a problem and says what it is", async () => {
    const rows = [["a", "Alpha", "1"]];
    nextKey = 100;
    await mount(
      <Harness
        initial={rows}
        calls={calls()}
        errors={new Map([["r100", new Map([[0, "Also in row 3."]])]])}
      />,
    );
    expect(cell(0, 0).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 0).textContent).toContain("Also in row 3.");
    expect(cell(0, 1).hasAttribute("aria-invalid")).toBe(false);
  });

  it("shows stored values through format", async () => {
    await mount(
      <Harness
        initial={[["a", "Alpha", "1.5"]]}
        calls={calls()}
        format={(value, column) =>
          column === 2 ? value.replace(".", ",") : value
        }
      />,
    );
    expect(texts()[0]).toEqual(["a", "Alpha", "1,5"]);
    cell(0, 2).focus();
    await press("Enter");
    expect(editor()?.value).toBe("1,5");
  });

  it("a row's menu button keeps its 40 px box and grows its tap area on phones", async () => {
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={calls()} />);
    const button = document.querySelector<HTMLButtonElement>(
      '[role="row"] [data-slot="icon-button"]',
    )!;
    expect(button.dataset.phoneTarget).toBe("area");
    expect(button.className.split(/\s+/)).not.toContain("max-phone:size-11");
  });

  it("removes selected rows together, and a row from its menu", async () => {
    const recorded = calls();
    await mount(
      <Harness
        initial={[
          ["a", "Alpha", "1"],
          ["b", "Beta", "2"],
          ["c", "Gamma", "3"],
        ]}
        calls={recorded}
      />,
    );
    await click(document.querySelector('[aria-label="Select row 1"]')!);
    await click(document.querySelector('[aria-label="Select row 3"]')!);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      "2 selected",
    );
    const remove = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Remove 2 rows",
    )!;
    await click(remove);
    expect(recorded.remove).toEqual([[0, 2]]);
    expect(texts()).toEqual([["b", "Beta", "2"]]);

    // The menu mounts on first use.
    const menu = document.querySelector<HTMLElement>(
      '[aria-label="Actions for row 1"]',
    )!;
    await click(menu);
    await settle(50);
    const item = [...document.querySelectorAll('[role="menuitem"]')].find(
      (element) => element.textContent?.includes("Remove row"),
    ) as HTMLElement;
    await click(item);
    expect(recorded.remove).toEqual([[0, 2], [0]]);
    expect(document.body.textContent).toContain("No rows yet.");
  });

  it("adds a row at the end and focuses its first cell", async () => {
    await mount(<Harness initial={[]} calls={calls()} />);
    expect(document.body.textContent).toContain("No rows yet.");
    const add = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Add row",
    )!;
    await click(add);
    expect(texts()).toEqual([["", "", ""]]);
    expect(document.activeElement).toBe(cell(0, 0));
  });

  it("focuses a cell on request (a problem to show)", async () => {
    const handle = createRef<EditableGridHandle>();
    await mount(
      <Harness
        initial={[
          ["a", "Alpha", "1"],
          ["b", "Beta", "2"],
        ]}
        calls={calls()}
        gridRef={handle}
      />,
    );
    await act(async () => handle.current!.focusCell(1, 2));
    expect(document.activeElement).toBe(cell(1, 2));
    expect(cell(1, 2).tabIndex).toBe(0);
  });
  it("leaves an input method's Enter and Escape to it (IME)", async () => {
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={calls()} />);
    cell(0, 1).focus();
    await press("Enter");
    await type(editor()!, "かな");
    // Confirming a candidate, and Safari's late Enter (keyCode 229).
    await press("Enter", { isComposing: true }, editor());
    expect(editor()?.value).toBe("かな");
    const late = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(late, "keyCode", { value: 229 });
    await act(async () => {
      editor()!.dispatchEvent(late);
    });
    await settle();
    expect(editor()?.value).toBe("かな");
    await press("Escape", { isComposing: true }, editor());
    expect(editor()?.value).toBe("かな");
    // Composition done: Enter keeps the text.
    await press("Enter", {}, editor());
    expect(texts()[0]).toEqual(["a", "かな", "1"]);
  });

  it("not editing, Tab after a row's last cell leaves the grid", async () => {
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={calls()} />);
    cell(0, 2).focus();
    const event = await press("Tab");
    // Not taken: the browser moves the focus on, out of the grid.
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(cell(0, 2));
  });

  it("reports an edit started by typing as unsaved from its first key", async () => {
    const pending: boolean[] = [];
    await mount(
      <Harness
        initial={[["a", "Alpha", "1"]]}
        calls={calls()}
        onEditingChange={(value) => pending.push(value)}
      />,
    );
    cell(0, 1).focus();
    await press("C");
    expect(editor()?.value).toBe("C");
    expect(pending.at(-1)).toBe(true);
    await press("Escape", {}, editor());
    expect(pending.at(-1)).toBe(false);
  });

  it("takes a block pasted into an empty grid from the first cell on", async () => {
    const recorded = calls();
    await mount(<Harness initial={[]} calls={recorded} />);
    const box = document.querySelector<HTMLElement>(
      '[data-slot="editable-grid-scroll"]',
    )!;
    expect(box.getAttribute("role")).toBe("region");
    expect(box.tabIndex).toBe(0);
    await paste(box, "x\ty\n");
    expect(recorded.paste).toEqual([
      { row: 0, column: 0, block: [["x", "y"]] },
    ]);
    expect(texts()).toEqual([["x", "y", ""]]);
  });
  it("an input method's first key opens the cell, its text selected; the composition replaces it", async () => {
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={calls()} />);
    cell(0, 1).focus();
    const first = await press("Process", { keyCode: 229 } as KeyboardEventInit);
    // Not taken: the composition goes on, in the text box opened at once.
    expect(first.defaultPrevented).toBe(false);
    const box = editor()!;
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("Alpha");
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, 5]);
    await act(async () => {
      box.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true }),
      );
    });
    await type(box, "か");
    await press("Enter", { isComposing: true }, box);
    expect(editor()?.value).toBe("か");
    await act(async () => {
      box.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "か" }),
      );
    });
    await press("Enter", {}, box);
    expect(texts()[0]).toEqual(["a", "か", "1"]);
  });

  it("an input method's first key with nothing composed changes nothing on a click away", async () => {
    await mount(<Harness initial={[["a", "Alpha", "1"]]} calls={calls()} />);
    cell(0, 1).focus();
    await press("Process", { keyCode: 229 } as KeyboardEventInit);
    expect(editor()).not.toBeNull();
    await act(async () => cell(0, 0).focus());
    await settle();
    expect(editor()).toBeNull();
    expect(texts()[0]).toEqual(["a", "Alpha", "1"]);
  });
});
