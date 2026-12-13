// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReferenceTable } from "@/lib/data-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { choose, click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";
import { NotifyProvider, useNoticeView } from "@/lib/notify/notify-provider";
import { browserStubs, headerButton } from "../model/model-test-kit";
import { ReferenceEditor } from "./reference-editor";

const DATASET = "00000000-0000-4000-8000-000000000031";
const GENERATION = "00000000-0000-4000-8000-000000000032";

function table(rows: number, width = 3): ReferenceTable {
  const fields = [
    { id: "code", name: "Code", type: "string" as const, nullable: false },
    { id: "label", name: "Label", type: "string" as const, nullable: true },
    { id: "price", name: "Price", type: "decimal" as const, nullable: true },
    ...Array.from({ length: Math.max(0, width - 3) }, (_, index) => ({
      id: `extra_${index}`,
      name: `Extra ${index + 1}`,
      type: "string" as const,
      nullable: true,
    })),
  ].slice(0, width);
  return {
    datasetId: DATASET,
    generationId: GENERATION,
    definition: {
      key: "reference_apps",
      name: "Apps",
      version: 1,
      fields: fields.map((field) => ({
        ...field,
        classification: "internal" as const,
      })),
      keyFields: ["code"],
      grain: "one reference record",
      mode: "snapshot",
      retentionDays: null,
    },
    records: Array.from({ length: rows }, (_, index) => ({
      values: Object.fromEntries(
        fields.map((field) => [
          field.id,
          field.id === "code"
            ? `A-${index + 1}`
            : field.id === "price"
              ? `${index}.5`
              : `Value ${index + 1}`,
        ]),
      ),
    })),
  };
}

type Call = { method: string; url: string; body: unknown };
function stubApi(fail = false) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({
        method,
        url: String(url),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
      return fail
        ? new Response(JSON.stringify({ error: "version_conflict" }), {
            status: 409,
            headers: { "content-type": "application/json" },
          })
        : new Response(
            JSON.stringify({ datasetId: DATASET, generationId: GENERATION }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
    }),
  );
  return calls;
}
const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");

let mounted: { unmount(): Promise<void> } | null = null;
let saved = 0;
let dirtyStates: boolean[] = [];
async function open(initial?: ReferenceTable, locale: "en" | "de" = "en") {
  saved = 0;
  dirtyStates = [];
  mounted = await mountI18n(
    <NotifyProvider>
      <NoticeProbe />
      <ReferenceEditor
        workspaceId="workspace"
        backHref="/workspaces/workspace/data"
        initial={initial}
        onSaved={() => saved++}
        onClose={() => {}}
        onDirty={(dirty) => dirtyStates.push(dirty)}
      />
    </NotifyProvider>,
    locale,
  );
  await settle(20);
}

/** Every notice shown, as title · detail. */
let notices: string[] = [];
function NoticeProbe() {
  const current = useNoticeView().current;
  if (current) {
    const text = [current.notice.title, current.notice.detail]
      .filter(Boolean)
      .join(" · ");
    if (notices.at(-1) !== text) notices.push(text);
  }
  return null;
}

beforeEach(() => {
  notices = [];
  browserStubs();
  Element.prototype.scrollIntoView = () => {};
});
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const grid = () => allByRole("grid")[0]!;
const bodyRows = () => allByRole("row", undefined, grid()).slice(1);
/** A data cell (the checkbox cell is left out). */
const cell = (row: number, column: number) =>
  allByRole("gridcell", undefined, bodyRows()[row]!)[column + 1]!;
const headers = () =>
  allByRole("columnheader", undefined, grid()).map((th) => th.textContent);

async function key(name: string, target = document.activeElement) {
  await act(async () => {
    (target ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true }),
    );
  });
  await settle(20);
}
async function editCell(row: number, column: number, text: string) {
  act(() => cell(row, column).focus());
  await key("Enter");
  const box = document.activeElement as HTMLInputElement;
  await typeInto(box, text);
  await key("Enter", box);
}
async function paste(target: HTMLElement, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { getData: () => text } });
  await act(async () => {
    target.dispatchEvent(event);
  });
  await settle(20);
}
const save = () => headerButton(/^Save reference table$/);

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
    expect(saved).toBe(0);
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
    await mounted?.unmount();
    await open(table(1));
    expect(bodyRows()).toHaveLength(1);
    expect(hasText("1 row")).toBe(true);
    expect(hasText("No rows yet")).toBe(false);
    await mounted?.unmount();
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

  it("Save failure keeps rows and fields", async () => {
    const calls = stubApi(true);
    await open(table(2));
    await editCell(1, 1, "Changed label");
    await click(save());
    await settle(50);
    expect(writes(calls)).toHaveLength(1);
    expect(saved).toBe(0);
    // One banner, and everything as it was typed.
    expect(allByRole("alert")).toHaveLength(1);
    expect(byRole("alert").textContent).toContain("changed");
    expect(cell(1, 1).textContent).toBe("Changed label");
    expect(headers()).toHaveLength(3);
    expect(dirtyStates.at(-1)).toBe(true);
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
    expect(saved).toBe(1);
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

  it("shows and reads numbers with a decimal comma in German", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    expect(cell(0, 2).textContent).toBe("0,5");
    await editCell(0, 2, "1234,75");
    expect(cell(0, 2).textContent).toBe("1234,75");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("1234.75");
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
    expect(dirtyStates.at(-1)).toBe(true);
    await key("Escape");
    expect(dirtyStates.at(-1)).toBe(false);
    await click(byRole("button", "Add field"));
    await typeInto(byLabel("Name", byRole("dialog", "New field")), "Region");
    await settle(20);
    expect(dirtyStates.at(-1)).toBe(true);
  });
  it("reads cell numbers in the page's notation: a German 1.234 is marked and kept, never saved as 1.234", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    await editCell(0, 2, "1.234");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 2).textContent).toContain("1.234");
    expect(cell(0, 2).textContent).toContain(
      "Gib eine Zahl wie 1234,5 ein, ohne Tausendertrennzeichen.",
    );
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(document.activeElement).toBe(cell(0, 2));
    await editCell(0, 2, "1234,5");
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("1234.5");
  });

  it("in English reads 1234.5 and marks 1,5", async () => {
    await open(table(1));
    await editCell(0, 2, "1234.5");
    expect(cell(0, 2).textContent).toBe("1234.5");
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    await editCell(0, 2, "1,5");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
  });

  it("marks every pasted value that does not read, and says how many", async () => {
    await open(table(1), "de");
    act(() => cell(0, 2).focus());
    await paste(cell(0, 2), "1.234\n2,5\nabc\n");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(1, 2).hasAttribute("aria-invalid")).toBe(false);
    expect(cell(1, 2).textContent).toBe("2,5");
    expect(cell(2, 2).getAttribute("aria-invalid")).toBe("true");
    await settle(30);
    expect(notices.join("\n")).toContain(
      "2 eingefügte Werte lassen sich nicht als Typ ihrer Felder lesen",
    );
  });

  it("offers no structured data for a key field, and stops Save at an old key of it", async () => {
    await open(table(1));
    await click(byRole("combobox", "Type of Code"));
    const json = byRole("option", "Structured data (not for a key)");
    expect(
      json.getAttribute("aria-disabled") ?? json.getAttribute("data-disabled"),
    ).not.toBeNull();
    await mounted?.unmount();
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
    expect(saved).toBe(1);
    expect(notices).toContain(
      "Reference table saved · 1 empty row was not saved.",
    );
  });
  it("a type change re-reads every cell: a German 1.234 typed into a pasted column stays marked and unsaved", async () => {
    const calls = stubApi();
    await open(undefined, "de");
    await typeInto(byRole("textbox", "Name der Referenztabelle"), "Mengen");
    await click(headerButton(/^Tabelle einfügen$/));
    await typeInto(byLabel(/CSV/), "Code;Menge\nA;12\nB;3");
    await click(byRole("button", "Eingefügte Tabelle verwenden"));
    expect(byRole("combobox", "Typ von Menge").textContent).toContain(
      "Ganze Zahl",
    );
    await editCell(0, 1, "1.234");
    expect(cell(0, 1).getAttribute("aria-invalid")).toBe("true");
    await choose(byRole("combobox", "Typ von Menge"), "Exakte Dezimalzahl");
    // It does not read as a decimal either: asked, and still marked.
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect(cell(0, 1).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 1).textContent).toContain("1.234");
    expect(cell(1, 1).hasAttribute("aria-invalid")).toBe(false);
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(30);
    expect(writes(calls)).toEqual([]);
  });

  it("marks a decimal with more places than its scale, naming the places", async () => {
    const calls = stubApi();
    const scaled = table(1);
    scaled.definition.fields[2]!.scale = 2;
    await open(scaled);
    await editCell(0, 2, "1.234");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 2).textContent).toContain("Use at most 2 decimal places.");
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(byRole("alert").textContent).toBe(
      "Row 1, Price: Use at most 2 decimal places.",
    );
    expect(document.activeElement).toBe(cell(0, 2));
  });

  it("marks an amount's currency that is not three capitals", async () => {
    const money = table(1);
    money.definition.fields[2]!.currencyField = "label";
    money.definition.fields[2]!.unit = "currency";
    money.definition.fields[1]!.nullable = false;
    money.records[0]!.values.label = "EUR";
    await open(money);
    expect(cell(0, 1).hasAttribute("aria-invalid")).toBe(false);
    await editCell(0, 1, "eur");
    expect(cell(0, 1).textContent).toContain(
      "Enter a currency code of three capitals, such as EUR.",
    );
  });

  it("reads booleans from a spreadsheet: TRUE, false, WAHR, FALSCH, with spaces", async () => {
    const flags = table(4);
    flags.definition.fields[1]!.type = "boolean";
    for (const record of flags.records) record.values.label = true;
    await open(flags);
    act(() => cell(0, 1).focus());
    await paste(cell(0, 1), "TRUE\n false \nWAHR\nFALSCH\n");
    expect([0, 1, 2, 3].map((row) => cell(row, 1).textContent)).toEqual([
      "true",
      "false",
      "true",
      "false",
    ]);
    expect(cell(0, 1).hasAttribute("aria-invalid")).toBe(false);
  });

  it("a number turned into text keeps the stored form in every language", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    expect(cell(0, 2).textContent).toBe("0,5");
    await choose(byRole("combobox", "Typ von Price"), "Text");
    expect(cell(0, 2).textContent).toBe("0.5");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("0.5");
  });
  it("Decimal → Text → Decimal in German asks nothing, marks nothing and saves 0.5", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    await editCell(0, 1, "Geändert");
    await choose(byRole("combobox", "Typ von Price"), "Text");
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).textContent).toBe("0.5");
    await choose(byRole("combobox", "Typ von Price"), "Exakte Dezimalzahl");
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    expect(cell(0, 2).textContent).toBe("0,5");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("0.5");
  });

  it("a German 1.234 typed and marked stays marked through Text and back", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    await editCell(0, 2, "1.234");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    await choose(byRole("combobox", "Typ von Price"), "Text");
    // Any text is text: not a problem there, and no question.
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    await choose(byRole("combobox", "Typ von Price"), "Exakte Dezimalzahl");
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 2).textContent).toContain("1.234");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(30);
    expect(writes(calls)).toEqual([]);
  });

  it("a decimal past 18 places or 38 digits gets the places or digits message", async () => {
    await open(table(1));
    await editCell(0, 2, "0." + "1".repeat(19));
    expect(cell(0, 2).textContent).toContain("Use at most 18 decimal places.");
    await editCell(0, 2, "1".repeat(39));
    expect(cell(0, 2).textContent).toContain("Use at most 38 digits.");
  });

  it("measures a row as the server does: quotes escaped and field ids count", async () => {
    await open(table(1));
    // 33,000 bytes of text, about 66,000 as JSON (each quote escaped).
    act(() => cell(0, 1).focus());
    await paste(cell(0, 1), "x" + '"'.repeat(33_000));
    expect(cell(0, 1).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 1).textContent).toContain(
      "This row is too long to save (at most 64 KB).",
    );
  });

  it("says how many values a lower scale marks, and asks nothing", async () => {
    const values = table(2);
    values.records[0]!.values.price = "1.25";
    await open(values);
    await click(byRole("button", "Actions for Price"));
    await click(byRole("menuitem", "Edit field"));
    const flyout = byRole("dialog", "Price");
    await typeInto(byLabel("Decimal places (optional)", flyout), "1");
    await click(byRole("button", "Apply changes", flyout));
    await settle(30);
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(1, 2).hasAttribute("aria-invalid")).toBe(false);
    expect(notices.join("\n")).toContain(
      "1 value has more decimal places than Price allows now: marked in the grid.",
    );
  });
});
