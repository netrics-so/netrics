// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DataField, PreparationNode } from "@netrics/domain";
import type { DataSource } from "@/lib/data-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";
import { DatasetOriginsContext } from "../fields/dataset-select";
import { StepForm } from "./step-form";
import type { StepKind } from "./step-kinds";

const fields: DataField[] = [
  { id: "country", name: "Country", type: "string", nullable: true },
  { id: "revenue", name: "Revenue", type: "decimal", nullable: true },
  { id: "units", name: "Units", type: "integer", nullable: true },
  { id: "share", name: "Share", type: "number", nullable: true },
];

/** 500 columns, more than any list can show at once. */
const wide: DataField[] = Array.from({ length: 500 }, (_, index) => ({
  id: `c${index}`,
  name: `Column ${index}`,
  type: "decimal",
  nullable: true,
}));

/**
 * Two datasets of one name from two connections, a reference table, two
 * reference tables of one name (told apart by their rows and columns),
 * and two prepared outputs of one name (told apart by their preparation).
 */
const sources = [
  {
    id: "web",
    name: "Visitors by country",
    kind: "source",
    connectionId: "a",
    rowCount: 10,
    fields: [],
  },
  {
    id: "shop",
    name: "Visitors by country",
    kind: "source",
    connectionId: "b",
    rowCount: 10,
    fields: [],
  },
  {
    id: "targets",
    name: "Targets",
    kind: "manual",
    connectionId: null,
    rowCount: 4,
    fields: [],
  },
  {
    id: "m1",
    name: "Regions",
    kind: "manual",
    connectionId: null,
    rowCount: 12,
    fields: [fields[0]],
  },
  {
    id: "m2",
    name: "Regions",
    kind: "manual",
    connectionId: null,
    rowCount: 3,
    fields: [fields[0], fields[1]],
  },
  {
    id: "c1",
    name: "Copy",
    kind: "manual",
    connectionId: null,
    rowCount: 1,
    fields: [fields[0]],
  },
  {
    id: "c2",
    name: "Copy",
    kind: "manual",
    connectionId: null,
    rowCount: 2,
    fields: [fields[0]],
  },
  {
    id: "prepared:p1:output",
    name: "Clean sales",
    kind: "prepared",
    connectionId: null,
    rowCount: 5,
    fields: [],
  },
  {
    id: "prepared:p2:output",
    name: "Clean sales",
    kind: "prepared",
    connectionId: null,
    rowCount: 5,
    fields: [],
  },
] as unknown as DataSource[];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

async function render({
  initial,
  kind,
  locale = "en",
  columns = fields,
  onApply = async () => undefined,
}: {
  initial?: PreparationNode;
  kind?: StepKind;
  locale?: "en" | "de";
  columns?: DataField[];
  onApply?: (nodes: PreparationNode[]) => Promise<void>;
} = {}) {
  mounted = await mountI18n(
    <DatasetOriginsContext.Provider
      value={{
        connections: { a: "Website analytics", b: "Online shop" },
        preparations: { p1: "EU sales", p2: "US sales" },
      }}
    >
      <StepForm
        workspaceId="w"
        input="src"
        fields={columns}
        sources={sources}
        busy={false}
        initial={initial}
        kind={kind}
        onApply={onApply}
        onCancel={() => undefined}
      />
    </DatasetOriginsContext.Provider>,
    locale,
  );
}

const apply = () =>
  click(
    byRole(
      "button",
      /^(Apply step|Preview and apply|Schritt anwenden|Änderungen prüfen)/,
    ),
  );
const options = () => allByRole("option");
/** An option's first line (its label) and its second line. */
const labelOf = (option: HTMLElement) =>
  option.querySelector('[data-slot="combobox-item-label"]')?.textContent ??
  option.textContent;
const sourceOf = (option: HTMLElement) =>
  option.querySelector('[data-slot="combobox-item-description"]')?.textContent;
const search = () =>
  document.querySelector<HTMLInputElement>('[data-slot="combobox-search"]')!;

describe("step form: kind and actions", () => {
  it("offers every kind, detecting column types among them", async () => {
    await render();
    await click(byLabel("What should this step do?"));
    expect(options().map((o) => o.textContent)).toContain(
      "Detect column types",
    );
  });

  it("an existing step shows its kind read-only", async () => {
    await render({
      initial: {
        id: "d",
        type: "deduplicate",
        input: "src",
        keys: [],
        keep: "last",
      },
    });
    const kind = byLabel("What should this step do?");
    expect(kind.getAttribute("aria-readonly")).toBe("true");
    expect(kind.textContent).toBe("Remove duplicates");
  });

  it("has one primary action and a quiet Cancel", async () => {
    await render({ kind: "deduplicate" });
    const buttons = [
      ...document.querySelectorAll<HTMLElement>("form [data-slot=button]"),
    ];
    expect(
      buttons
        .filter((b) => b.dataset.variant === "primary")
        .map(accessibleName),
    ).toEqual(["Apply step"]);
    expect(byRole("button", "Cancel").dataset.variant).toBe("ghost");
  });
});

describe("step form: plain fields", () => {
  it("keeps a cast's reading of text and shows it", async () => {
    await render({
      locale: "de",
      initial: {
        id: "c",
        type: "cast",
        input: "src",
        fieldId: "country",
        to: "decimal",
        onError: "reject",
        read: { decimalSeparator: ",", dateOrder: "dmy" },
      },
    });
    const read = byRole("checkbox", "Werte lesen, wie Menschen sie schreiben");
    expect(read.getAttribute("aria-checked")).toBe("true");
    expect(byLabel("Dezimaltrennzeichen").textContent).toBe("Komma (1.234,5)");
  });

  it("an invalid value marks its field (aria-invalid) and keeps the typed text", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({ kind: "replace", onApply });
    // A whole-number column: "abc" is no number.
    await click(byLabel("Column"));
    await click(byRole("option", "Units"));
    const find = byRole("textbox", "Find value");
    await typeInto(find, "abc");
    await typeInto(byRole("textbox", "Replace with"), "0");
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    expect(find.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(find)).toBe(
      "Enter a whole number, such as 12.",
    );
    expect((find as HTMLInputElement).value).toBe("abc");
    expect(document.activeElement).toBe(find);
    // An edit clears the mark; a number applies.
    await typeInto(find, "12");
    expect(find.getAttribute("aria-invalid")).toBeNull();
    await apply();
    expect(onApply).toHaveBeenCalledOnce();
  });

  it("an empty new name marks its rename row and keeps the others' text", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({ kind: "rename", onApply });
    const row = byRole("group", "Rename 1");
    await apply();
    const name = byRole("textbox", "New name", row);
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(name)).toBe("Enter a value.");
    expect(onApply).not.toHaveBeenCalled();
  });

  it("a merge without the other dataset marks its picker", async () => {
    await render({ kind: "join" });
    await apply();
    const other = byLabel("Other dataset");
    expect(other.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(other)).toBe("Choose a step or a dataset.");
  });

  it("the source's dataset picker searches names and sources, each with its source", async () => {
    await render({
      initial: { id: "s", type: "source", datasetId: "targets" },
    });
    // A source's form is about its dataset only: no kind to choose.
    expect(queryByRole("combobox", "What should this step do?")).toBeNull();
    const dataset = byLabel("Dataset");
    expect(dataset.textContent).toBe("Targets");
    await click(dataset);
    const describe = (option: HTMLElement) =>
      labelOf(option) + " · " + sourceOf(option);
    expect(options().map(describe)).toEqual([
      "Visitors by country · Website analytics",
      "Visitors by country · Online shop",
      "Targets · Reference table",
      "Regions · Reference table · Country",
      "Regions · Reference table · Country, Revenue",
      // Alike even in their columns: they say so.
      "Copy · Reference table · Country · same name and columns as another dataset",
      "Copy · Reference table · Country · same name and columns as another dataset",
      "Clean sales · Prepared · EU sales",
      "Clean sales · Prepared · US sales",
    ]);

    await typeInto(search(), "visitors shop");
    expect(options().map(describe)).toEqual([
      "Visitors by country · Online shop",
    ]);
  });

  it("an append's inputs offer earlier steps and datasets, searchable", async () => {
    await render({ kind: "append" });
    await click(byLabel("Input 2"));
    expect(options().map(sourceOf).slice(0, 3)).toEqual([
      "Dataset · Website analytics",
      "Dataset · Online shop",
      "Dataset · Reference table",
    ]);
    await typeInto(search(), "targets");
    expect(options().map(labelOf)).toEqual(["Targets"]);
  });

  it("a field list of 500 columns opens and filters in its Select", async () => {
    await render({ kind: "select", columns: wide });
    // One control, not 500 checkboxes.
    expect(allByRole("checkbox")).toHaveLength(0);
    const columns = byLabel("Columns");
    expect(columns.textContent).toBe("500 of 500 columns chosen");
    await click(columns);
    expect(options()).toHaveLength(500);
    await typeInto(search(), "column 499");
    await settle();
    expect(options().map(labelOf)).toEqual(["Column 499"]);
    await click(byRole("button", "Clear shown"));
    expect(columns.textContent).toBe("499 of 500 columns chosen");
    await typeInto(search(), "");
    await click(byRole("button", "Clear shown"));
    expect(columns.textContent).toBe("None of 500 columns chosen");
  });

  it("a number reads in the UI language: what the hint offers is taken", async () => {
    for (const [locale, typed, wrong, message] of [
      ["en", "3.5", "3,5", "Enter a number, such as 12 or 3.5."],
      ["de", "3,5", "3.5", "Gib eine Zahl ein, etwa 12 oder 3,5."],
    ] as const) {
      const applied: PreparationNode[][] = [];
      await render({
        kind: "replace",
        locale,
        onApply: async (nodes) => void applied.push(nodes),
      });
      await click(byLabel(locale === "de" ? "Spalte" : "Column"));
      await click(byRole("option", "Share"));
      const find = byRole(
        "textbox",
        locale === "de" ? "Wert suchen" : "Find value",
      );
      await typeInto(find, wrong);
      await typeInto(
        byRole("textbox", locale === "de" ? "Ersetzen durch" : "Replace with"),
        "0",
      );
      await apply();
      expect(applied).toHaveLength(0);
      expect(accessibleDescription(find)).toBe(message);
      expect((find as HTMLInputElement).value).toBe(wrong);
      await typeInto(find, typed);
      await apply();
      expect(applied[0]).toEqual([
        expect.objectContaining({ type: "replace", from: 3.5, to: 0 }),
      ]);
      await mounted!.unmount();
      mounted = null;
    }
  });

  it("a whole-number column says so and gives a whole-number example", async () => {
    await render({ kind: "replace", locale: "de" });
    await click(byLabel("Spalte"));
    await click(byRole("option", "Units"));
    const find = byRole("textbox", "Wert suchen");
    await typeInto(find, "3,5");
    await apply();
    expect(accessibleDescription(find)).toBe(
      "Gib eine ganze Zahl ein, etwa 12.",
    );
  });

  it("a dataset that is gone is said, and the form asks for another", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({
      initial: { id: "s", type: "source", datasetId: "deleted" },
      onApply,
    });
    const dataset = byLabel("Dataset");
    expect(dataset.textContent).toBe("Not available any more");
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    expect(dataset.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(dataset)).toBe(
      "This dataset is not available any more. Choose another one.",
    );
  });

  it("a column gone from the data is shown as missing and refused, in a Select", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({
      onApply,
      initial: {
        id: "c",
        type: "cast",
        input: "src",
        fieldId: "gone",
        to: "decimal",
        onError: "reject",
      },
    });
    const column = byLabel("Column");
    expect(column.textContent).toBe("Not in this data any more");
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    expect(column.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(column)).toBe(
      "This column is not in this data any more. Choose another one.",
    );
  });

  it("a column gone from the data is shown as missing and refused, in a Combobox", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({
      onApply,
      columns: wide,
      initial: {
        id: "c",
        type: "cast",
        input: "src",
        fieldId: "gone",
        to: "decimal",
        onError: "reject",
      },
    });
    const column = byLabel("Column");
    expect(column.getAttribute("data-slot")).toBe("combobox-trigger");
    expect(column.textContent).toBe("Not in this data any more");
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    expect(column.getAttribute("aria-invalid")).toBe("true");
  });

  it("chosen key columns gone from the data are said, refused, and can be removed", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({
      onApply,
      initial: {
        id: "d",
        type: "deduplicate",
        input: "src",
        keys: ["country", "gone1", "gone2"],
        keep: "first",
      },
    });
    const keys = byRole("group", "Key columns");
    expect(accessibleDescription(keys)).toBe(
      "2 chosen columns are not in this data any more.",
    );
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    expect(keys.getAttribute("aria-invalid")).toBe("true");
    await click(byRole("button", "Remove the 2 missing columns"));
    await apply();
    expect(onApply).toHaveBeenCalledWith([
      expect.objectContaining({ type: "deduplicate", keys: ["country"] }),
    ]);
  });

  it("removing a rename keeps the focus in the list", async () => {
    await render({ kind: "rename" });
    await click(byRole("button", "Rename another column"));
    await click(byRole("button", "Rename another column"));
    await click(byRole("button", "Remove Rename 2"));
    await settle();
    // The Remove now in its place (the former third row's).
    expect(document.activeElement).toBe(byRole("button", "Remove Rename 2"));
    expect(allByRole("group", /^Rename \d$/)).toHaveLength(2);
    await click(byRole("button", "Remove Rename 2"));
    await settle();
    // The last one left has no Remove: the focus goes to Add.
    expect(document.activeElement).toBe(
      byRole("button", "Rename another column"),
    );
  });

  it("a single column among 500 is searchable too", async () => {
    await render({ kind: "cast", columns: wide });
    await click(byLabel("Column"));
    await typeInto(search(), "column 250");
    expect(options().map(labelOf)).toEqual(["Column 250"]);
  });
});

describe("step form: builders", () => {
  it("opens a filter step visually", async () => {
    await render({
      initial: {
        id: "f",
        type: "filter",
        input: "src",
        expression: {
          kind: "call",
          fn: "gt",
          args: [
            { kind: "field", fieldId: "revenue" },
            { kind: "literal", type: "integer", value: 0 },
          ],
        },
      },
    });
    expect(byRole("group", "Condition 1")).toBeTruthy();
    expect(document.querySelector("textarea")).toBeNull();
    expect(
      [...document.querySelectorAll<HTMLInputElement>("input")].some(
        (input) => input.value === "0" && input.inputMode === "decimal",
      ),
    ).toBe(true);
  });

  it("opens a calculate step with an if as rows", async () => {
    await render({
      locale: "de",
      initial: {
        id: "c",
        type: "calculate",
        input: "src",
        fieldId: "x",
        name: "German",
        expression: {
          kind: "call",
          fn: "if",
          args: [
            {
              kind: "call",
              fn: "eq",
              args: [
                { kind: "field", fieldId: "country" },
                { kind: "literal", type: "string", value: "DE" },
              ],
            },
            { kind: "field", fieldId: "revenue" },
            { kind: "literal", type: "decimal", value: "0" },
          ],
        },
      },
    });
    expect(byRole("group", "Bedingung 1")).toBeTruthy();
    expect(queryByRole("group", "Dann")).not.toBeNull();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("a new calculate step starts visually, without a formula", async () => {
    await render({ kind: "calculate" });
    expect(document.querySelector("textarea")).toBeNull();
    expect(hasText("Value")).toBe(true);
  });

  it("opens an out-of-subset formula in formula view with the note", async () => {
    await render({
      initial: {
        id: "f",
        type: "filter",
        input: "src",
        expression: {
          kind: "call",
          fn: "eq",
          args: [
            {
              kind: "call",
              fn: "lower",
              args: [{ kind: "field", fieldId: "country" }],
            },
            { kind: "literal", type: "string", value: "de" },
          ],
        },
      },
    });
    expect(document.querySelector("textarea")).not.toBeNull();
    expect(hasText("Edit it as a formula.")).toBe(true);
  });

  it("an invalid value marks its field (aria-invalid) and keeps the typed text", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({
      onApply,
      initial: {
        id: "c",
        type: "calculate",
        input: "src",
        fieldId: "x",
        name: "Lower",
        // Not in the builder's subset: it opens as a formula.
        expression: {
          kind: "call",
          fn: "lower",
          args: [{ kind: "field", fieldId: "country" }],
        },
      },
    });
    // An empty name.
    const name = byRole("textbox", "New name");
    await typeInto(name, "");
    await apply();
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(name)).toBe("Name the new column.");
    expect(document.activeElement).toBe(name);
    // A formula that does not read: marked, its text kept, focused.
    await typeInto(name, "Share");
    const formula = document.querySelector("textarea")!;
    await typeInto(formula, "[Revenue] *");
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    expect(formula.getAttribute("aria-invalid")).toBe("true");
    expect(formula.value).toBe("[Revenue] *");
    expect(byRole("alert").textContent).toContain("Check the formula");
    expect(document.activeElement).toBe(formula);
  });

  it("a field list of 500 columns opens and filters in its Select: a filter's column", async () => {
    await render({ kind: "filter", columns: wide });
    const column = byLabel("Column", byRole("group", "Condition 1"));
    await click(column);
    expect(options()).toHaveLength(500);
    await typeInto(search(), "column 321");
    expect(options().map(labelOf)).toEqual(["Column 321"]);
    await click(options()[0]!);
    expect(column.textContent).toBe("Column 321");
  });

  it("a field list of 500 columns opens and filters in its Select: a calculation's column", async () => {
    await render({ kind: "calculate", columns: wide });
    const column = byLabel("Column");
    await click(column);
    expect(options()).toHaveLength(500);
    await typeInto(search(), "column 77");
    expect(options().map(labelOf)).toEqual([
      "Column 77",
      "Column 177",
      "Column 277",
      "Column 377",
      "Column 477",
    ]);
    await click(options()[0]!);
    expect(column.textContent).toBe("Column 77");
  });

  it("a field list of 500 columns opens and filters in its Select: a format's column", async () => {
    await render({ kind: "format", columns: wide });
    const column = byLabel("Column");
    await click(column);
    expect(options()).toHaveLength(500);
    await typeInto(search(), "column 42");
    expect(options().map(labelOf)).toEqual([
      "Column 42",
      "Column 142",
      "Column 242",
      "Column 342",
      "Column 420",
      "Column 421",
      "Column 422",
      "Column 423",
      "Column 424",
      "Column 425",
      "Column 426",
      "Column 427",
      "Column 428",
      "Column 429",
      "Column 442",
    ]);
  });

  it("a filter applied without its column marks and focuses the column, no banner", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({ kind: "filter", onApply });
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    const column = byLabel("Column", byRole("group", "Condition 1"));
    expect(column.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(column)).toBe("Choose a column.");
    expect(document.activeElement).toBe(column);
    // Said at the field, not again in a banner or under the rows.
    expect(hasText("Complete every condition")).toBe(false);
    // Fixed, the mark goes at once, before another apply.
    await click(column);
    await click(byRole("option", "Country"));
    expect(column.getAttribute("aria-invalid")).toBeNull();
  });

  it("a value that is no number says so plainly, in the UI language, without a banner", async () => {
    for (const [locale, wrong, good, message] of [
      ["en", "abc", "3.5", "Enter a number, such as 12 or 3.5."],
      ["de", "abc", "3,5", "Gib eine Zahl ein, etwa 12 oder 3,5."],
    ] as const) {
      const onApply = vi.fn(async () => undefined);
      await render({ kind: "filter", locale, onApply });
      const group = byRole(
        "group",
        locale === "de" ? "Bedingung 1" : "Condition 1",
      );
      await click(byLabel(locale === "de" ? "Spalte" : "Column", group));
      await click(byRole("option", "Share"));
      const value = byRole(
        "textbox",
        locale === "de" ? "Vergleichswert" : "Value to compare",
        group,
      );
      await typeInto(value, wrong);
      await apply();
      expect(onApply).not.toHaveBeenCalled();
      expect(value.getAttribute("aria-invalid")).toBe("true");
      expect(accessibleDescription(value)).toBe(message);
      expect(document.activeElement).toBe(value);
      expect(queryByRole("alert", /Complete every|Vervollständige/)).toBeNull();
      await typeInto(value, good);
      expect(value.getAttribute("aria-invalid")).toBeNull();
      await apply();
      expect(onApply).toHaveBeenCalledOnce();
      await mounted!.unmount();
      mounted = null;
    }
  });

  it("the view toggle sits beside the title, named Edit as", async () => {
    await render({ kind: "filter" });
    const toggle = byRole("radiogroup", "Edit as");
    expect(toggle).toBeTruthy();
  });

  it("a group's aggregate filter that is no formula marks it and keeps it", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({ kind: "group", onApply });
    const filter = byRole("textbox", "Filter before aggregation (optional)");
    await typeInto(filter, "[Revenue] >");
    await apply();
    expect(onApply).not.toHaveBeenCalled();
    expect(filter.getAttribute("aria-invalid")).toBe("true");
    expect((filter as HTMLTextAreaElement).value).toBe("[Revenue] >");
  });

  it("a format step without a number column marks the column", async () => {
    const onApply = vi.fn(async () => undefined);
    await render({ kind: "format", columns: [fields[0]!], onApply });
    await apply();
    const column = byLabel("Column");
    expect(column.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(column)).toBe("Choose a column.");
    expect(onApply).not.toHaveBeenCalled();
  });
});
