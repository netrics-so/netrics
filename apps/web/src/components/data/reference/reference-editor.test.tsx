// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { choose, click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";
import {
  bodyRows,
  cell,
  editCell,
  grid,
  headers,
  key,
  kit,
  open,
  paste,
  referenceEditorHooks,
  save,
  stubApi,
  table,
  writes,
} from "./reference-test-kit";

referenceEditorHooks();

describe("ReferenceEditor", () => {
  it("adding a field adds its column to the rows grid", async () => {
    await open(table(2));
    expect(headers()).toEqual(["CodeText", "LabelText", "PriceExact decimal"]);
    await click(byRole("button", "Add field"));
    const flyout = byRole("dialog", "New field");
    await typeInto(byLabel("Name", flyout), "Region");
    await choose(byRole("combobox", "Type", flyout), "Whole number");
    await click(byRole("button", "Add field", flyout));
    expect(queryByRole("dialog", "New field")).toBeNull();
    expect(headers()).toEqual([
      "CodeText",
      "LabelText",
      "PriceExact decimal",
      "RegionWhole number",
    ]);
    // Each row has an empty cell for it, and the fields table lists it.
    expect(cell(1, 3).textContent).toBe("");
    expect(byRole("combobox", "Type of Region").textContent).toContain(
      "Whole number",
    );
  });

  it("a duplicate key value marks the cells and blocks Save", async () => {
    const calls = stubApi();
    await open(table(3));
    await editCell(2, 0, "A-1");
    expect(cell(0, 0).getAttribute("aria-invalid")).toBe("true");
    expect(cell(2, 0).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 0).textContent).toContain("“A-1” is also in row 3.");
    expect(cell(2, 0).textContent).toContain("“A-1” is also in row 1.");
    expect(cell(1, 0).hasAttribute("aria-invalid")).toBe(false);
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(byRole("alert").textContent).toBe(
      "Row 1, Code: “A-1” is also in row 3.",
    );
    expect(document.activeElement).toBe(cell(0, 0));
    expect(kit.saved).toBe(0);
    // An empty key is refused the same way.
    await editCell(2, 0, "A-3");
    await act(async () => cell(1, 0).focus());
    await key("Delete");
    expect(cell(1, 0).textContent).toContain("Enter a key.");
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(document.activeElement).toBe(cell(1, 0));
  });

  it("0 rows, 1 row and 500 rows render", async () => {
    await open(table(0));
    expect(bodyRows()).toHaveLength(0);
    expect(hasText("No rows yet", grid().parentElement!.parentElement!)).toBe(
      true,
    );
    expect(hasText("0 rows")).toBe(true);
    await kit.mounted?.unmount();
    await open(table(1));
    expect(bodyRows()).toHaveLength(1);
    expect(hasText("1 row")).toBe(true);
    expect(hasText("No rows yet")).toBe(false);
    await kit.mounted?.unmount();
    await open(table(500, 8));
    expect(bodyRows()).toHaveLength(500);
    expect(hasText("500 rows")).toBe(true);
    expect(cell(499, 0).textContent).toBe("A-500");
    // One tab stop for the whole grid.
    expect(grid().querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });

  it("a pasted cell of 200 characters without spaces does not widen the pane", async () => {
    await open(table(1));
    const long = "x".repeat(200);
    act(() => cell(0, 1).focus());
    await paste(cell(0, 1), long);
    const shown = cell(0, 1);
    // The whole value is kept and readable as the cell's title, cut on
    // one line in a column of fixed width; the grid's box contains its
    // own width, so nothing reaches the pane.
    expect(shown.textContent).toBe(long);
    expect(shown.getAttribute("title")).toBe(long);
    expect(grid().className).toContain("table-fixed");
    expect(shown.firstElementChild?.firstElementChild?.className).toContain(
      "truncate",
    );
    expect(
      grid().closest('[data-slot="editable-grid-scroll"]')?.className,
    ).toContain("contain-inline-size");
  });

  it("a save conflict keeps rows and fields and offers the choice; Save mine anyway names the generation there now (#1207)", async () => {
    const calls = stubApi(true);
    await open(table(2));
    await editCell(1, 1, "Changed label");
    await click(save());
    await settle(50);
    expect(writes(calls)).toHaveLength(1);
    expect(kit.saved).toBe(0);
    // One banner, and everything as it was typed.
    expect(allByRole("alert")).toHaveLength(1);
    const banner = byRole("alert", /Someone else saved this meanwhile/);
    expect(cell(1, 1).textContent).toBe("Changed label");
    expect(headers()).toHaveLength(3);
    expect(kit.dirtyStates.at(-1)).toBe(true);
    // The server has a newer generation now; the save naming it succeeds.
    const theirs = "00000000-0000-4000-8000-000000000099";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ method: init?.method ?? "GET", url: String(url), body });
        const answer = String(url).endsWith("/read")
          ? {
              definition: table(0).definition,
              generationId: theirs,
              records: [],
              offset: 0,
              total: 2,
            }
          : { datasetId: table(0).datasetId, generationId: theirs };
        return new Response(JSON.stringify(answer), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    await click(byRole("button", "Save mine anyway", banner));
    await settle(50);
    const last = writes(calls).at(-1)!;
    expect(last.url).toMatch(/\/manual\/pages$/);
    expect(last.body).toMatchObject({ generationId: theirs });
    expect(kit.saved).toBe(1);
  });

  it("sends one save for a double click on Save", async () => {
    const calls = stubApi();
    await open(table(2));
    await editCell(0, 1, "New");
    const button = save();
    await act(async () => {
      button.click();
      button.click();
    });
    await settle(50);
    expect(writes(calls)).toHaveLength(1);
    expect(kit.saved).toBe(1);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values).toEqual({
      code: "A-1",
      label: "New",
      price: "0.5",
    });
  });

  it("stops at an empty name with the field marked and focused", async () => {
    const calls = stubApi();
    await open();
    // Untouched, a new table has nothing to save, and says so.
    expect(save().getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(save())).toBe("No unsaved changes.");
    await editCell(0, 0, "A-1");
    await click(save());
    await settle(30);
    const name = byRole("textbox", "Reference table name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(name)).toContain("Enter a name.");
    expect(document.activeElement).toBe(name);
    expect(writes(calls)).toEqual([]);
  });

  it("below 1020 px, Save at a marked cell brings the rows forward, the cell focused", async () => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    stubApi();
    await open(table(2));
    await editCell(1, 2, "abc");
    await click(byRole("tab", "Fields"));
    expect(byRole("tab", "Rows").getAttribute("aria-selected")).toBe("false");
    await click(save());
    await settle(30);
    expect(byRole("tab", "Rows").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(cell(1, 2));
    expect(byRole("alert").textContent).toBe(
      "Row 2, Price: Enter a number, such as 1234.5.",
    );
  });

  it("a block pasted from a spreadsheet fills cells and adds rows", async () => {
    await open(table(1));
    act(() => cell(0, 1).focus());
    await paste(cell(0, 1), "One\t1.5\nTwo\t2\nThree\t3\textra\n");
    expect(bodyRows()).toHaveLength(3);
    expect(cell(2, 1).textContent).toBe("Three");
    expect(cell(2, 2).textContent).toBe("3");
    // The column past the last field is left out.
    expect(hasText("extra", grid())).toBe(false);
  });

  it("asks before a type change leaves values that do not read, naming how many", async () => {
    await open(table(3));
    await choose(byRole("combobox", "Type of Label"), "Whole number");
    const question = byRole("dialog", "Change Label to Whole number?");
    expect(question.textContent).toContain("3 values do not read");
    await click(byRole("button", "Keep Text", question));
    expect(byRole("combobox", "Type of Label").textContent).toContain("Text");
    // A text field whose values all read changes without a question.
    await editCell(0, 1, "1");
    await editCell(1, 1, "2");
    await editCell(2, 1, "3");
    await choose(byRole("combobox", "Type of Label"), "Whole number");
    expect(queryByRole("dialog")).toBeNull();
    expect(byRole("combobox", "Type of Label").textContent).toContain(
      "Whole number",
    );
  });

  it("asks before removing a field whose rows hold values", async () => {
    await open(table(2));
    await click(byRole("button", "Actions for Label"));
    await click(byRole("menuitem", "Remove field"));
    const question = byRole("alertdialog");
    expect(question.textContent).toContain("2 rows hold a value");
    await click(byRole("button", "Remove field", question));
    expect(headers()).toEqual(["CodeText", "PriceExact decimal"]);
  });

  it("reports a cell being edited and an open flyout as unsaved", async () => {
    await open(table(1));
    act(() => cell(0, 1).focus());
    await key("Enter");
    await typeInto(document.activeElement as HTMLInputElement, "typing");
    expect(kit.dirtyStates.at(-1)).toBe(true);
    await key("Escape");
    expect(kit.dirtyStates.at(-1)).toBe(false);
    await click(byRole("button", "Add field"));
    await typeInto(byLabel("Name", byRole("dialog", "New field")), "Region");
    await settle(20);
    expect(kit.dirtyStates.at(-1)).toBe(true);
  });

  it("offers no structured data for a key field, and stops Save at an old key of it", async () => {
    await open(table(1));
    await click(byRole("combobox", "Type of Code"));
    const json = byRole("option", "Structured data (not for a key)");
    expect(
      json.getAttribute("aria-disabled") ?? json.getAttribute("data-disabled"),
    ).not.toBeNull();
    await kit.mounted?.unmount();
    document.body.innerHTML = "";
    const calls = stubApi();
    const old = table(1);
    old.definition.fields[0]!.type = "json";
    old.records[0]!.values.code = { id: 1 };
    await open(old);
    await editCell(0, 1, "Changed");
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(byRole("alert").textContent).toBe(
      "Code: Structured data cannot be a key.",
    );
    expect(document.activeElement).toBe(byRole("combobox", "Type of Code"));
  });

  it("says why the only key field cannot leave the key", async () => {
    await open(table(1));
    await click(byRole("button", "Actions for Code"));
    const item = byRole("menuitem", "Remove from key");
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(item)).toBe(
      "Make another field the key first.",
    );
  });

  it("says when empty rows were left out of a save", async () => {
    stubApi();
    await open(table(1));
    await click(byRole("button", "Add row"));
    await editCell(0, 1, "Changed");
    await click(save());
    await settle(60);
    expect(kit.saved).toBe(1);
    expect(kit.notices).toContain(
      "Reference table saved · 1 empty row was not saved.",
    );
  });
});
