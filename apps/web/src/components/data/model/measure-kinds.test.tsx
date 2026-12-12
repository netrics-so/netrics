// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelMeasure, SemanticModelDefinition } from "@netrics/domain";
import { click, optionsOf, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";
import {
  bodyRows,
  browserStubs,
  draft,
  model,
  openEditor,
  press,
  previous,
  revenue,
  rolling,
  stubApi,
  unavailable,
  unmountEditor,
} from "./model-test-kit";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

beforeEach(browserStubs);
afterEach(unmountEditor);

const tableName = { en: "Measures of the model", de: "Kennzahlen des Modells" };
const flyout = () => byRole("dialog");
/** Opens the flyout of the measure `name`. */
async function edit(name: string, locale: "en" | "de" = "en") {
  const table = byRole("table", tableName[locale]);
  await click(allByRole("button", new RegExp("^" + name), table)[0]!);
}
async function open(
  measures: SemanticModelDefinition["measures"],
  locale: "en" | "de" = "en",
  extra: Partial<SemanticModelDefinition> = {},
) {
  stubApi();
  await openEditor(draft(model(measures, extra)), locale);
}
/** The option a Select labelled `label` in the flyout shows. */
const chosen = (label: string) =>
  allByRole("combobox", label, flyout())[0]!.textContent?.trim();
const choices = (label: string) =>
  optionsOf(allByRole("combobox", label, flyout())[0]!);

describe("rolling and comparison measures", () => {
  it.each([
    [
      "en",
      {
        base: "Based on measure",
        time: "Date dimension",
        compare: "Compare with",
        output: "Show",
        presets: [
          "Previous day",
          "Previous week",
          "Previous month",
          "Same period last year",
          "Previous period of equal length",
          "Custom shift",
        ],
        outputs: ["Earlier value", "Change", "Change in %"],
        unit: "Unit",
        weeks: "weeks",
        kind: "Measure type",
        rolling: "Rolling",
        rows: [
          "Revenue 7 days" + "Revenue over 2 weeks",
          "Revenue last week" +
            "Earlier value of Revenue 7 days, Previous week",
        ],
      },
    ],
    [
      "de",
      {
        base: "Ausgangskennzahl",
        time: "Datumsdimension",
        compare: "Vergleichen mit",
        output: "Anzeigen",
        presets: [
          "Vortag",
          "Vorwoche",
          "Vormonat",
          "Gleicher Zeitraum im Vorjahr",
          "Vorheriger Zeitraum gleicher Länge",
          "Eigene Verschiebung",
        ],
        outputs: ["Früherer Wert", "Veränderung", "Veränderung in %"],
        unit: "Einheit",
        weeks: "Wochen",
        kind: "Art der Kennzahl",
        rolling: "Gleitender Zeitraum",
        rows: [
          "Revenue 7 days" + "Revenue über 2 Wochen",
          "Revenue last week" + "Früherer Wert von Revenue 7 days, Vorwoche",
        ],
      },
    ],
  ] as const)("edits them in %s", async (locale, l) => {
    const ratio: ModelMeasure = {
      id: "ratio",
      name: "Ratio formula",
      kind: "formula",
      expression: { kind: "literal", type: "integer", value: 1 },
    };
    await open([revenue, ratio, rolling, previous], locale);
    const rows = bodyRows(tableName[locale]);
    expect(rows[2]!.textContent).toContain(l.rows[0]);
    expect(rows[3]!.textContent).toContain(l.rows[1]);
    await edit("Revenue 7 days", locale);
    expect(chosen(l.kind)).toBe(l.rolling);
    // Rolling re-aggregates rows: formulas and other windows are not offered.
    expect(await choices(l.base)).toEqual(["Revenue"]);
    // Only the date dimension on the reporting date anchors a window.
    expect(await choices(l.time)).toEqual(["Reporting day"]);
    const length = byRole(
      "spinbutton",
      undefined,
      flyout(),
    ) as HTMLInputElement;
    expect(length.value).toBe("2");
    expect(length.max).toBe("53");
    expect(chosen(l.unit)).toBe(l.weeks);
    expect(queryByRole("combobox", l.compare, flyout())).toBeNull();
    await click(
      byRole("button", locale === "de" ? "Abbrechen" : "Cancel", flyout()),
    );
    await settle(40);

    await edit("Revenue last week", locale);
    expect(await choices(l.base)).toEqual([
      "Revenue",
      "Ratio formula",
      "Revenue 7 days",
    ]);
    expect(await choices(l.compare)).toEqual(l.presets);
    expect(chosen(l.compare)).toBe(l.presets[1]);
    // A preset hides the custom length and unit inputs.
    expect(queryByRole("spinbutton", undefined, flyout())).toBeNull();
    expect(await choices(l.output)).toEqual(l.outputs);
  });

  it("shows the custom shift for offsets outside the presets", async () => {
    await open([
      revenue,
      {
        ...previous,
        baseMeasureId: "revenue",
        offset: { unit: "day", length: 3 },
      },
    ]);
    await edit("Revenue last week");
    expect(chosen("Compare with")).toBe("Custom shift");
    const shift = byRole(
      "spinbutton",
      "Shift back by",
      flyout(),
    ) as HTMLInputElement;
    expect(shift.value).toBe("3");
    expect(shift.max).toBe("366");
    expect(chosen("Unit")).toBe("days");
  });

  it("selects the preset that matches each stored offset", async () => {
    for (const [unit, label] of [
      ["day", "Previous day"],
      ["month", "Previous month"],
      ["year", "Same period last year"],
      ["range", "Previous period of equal length"],
    ] as const) {
      await open([
        revenue,
        { ...previous, baseMeasureId: "revenue", offset: { unit, length: 1 } },
      ]);
      await edit("Revenue last week");
      expect(chosen("Compare with")).toBe(label);
    }
  });

  it("keeps a rolling base an aggregate, and says why", async () => {
    await open([revenue, rolling, previous]);
    await edit("Revenue");
    const kind = byRole("combobox", "Measure type", flyout());
    expect(accessibleDescription(kind)).toBe(
      "Used as the base of Revenue 7 days. Remove or change those measures first.",
    );
    await click(kind);
    const disabled = allByRole("option")
      .filter(unavailable)
      .map((o) => o.textContent);
    expect(disabled).toEqual([
      "Calculate from measures",
      "Rolling",
      "Compared with earlier period",
    ]);
    await press("Escape");
    await click(byRole("button", "Cancel", flyout()));
    await settle(40);
    // The rolling measure is only an offset's base: any kind remains.
    await edit("Revenue 7 days");
    await click(byRole("combobox", "Measure type", flyout()));
    expect(allByRole("option").filter(unavailable)).toHaveLength(0);
  });

  it("shows the length limit and flags a length beyond it", async () => {
    await open([revenue, { ...rolling, window: { unit: "day", length: 400 } }]);
    await edit("Revenue 7 days");
    const length = byRole(
      "spinbutton",
      "Window length",
      flyout(),
    ) as HTMLInputElement;
    // The typed length is kept, not clamped, and explained at it.
    expect(length.value).toBe("400");
    expect(length.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(length)).toContain("Enter 1 to 366 days.");
    await press("Escape");
    await open([revenue, rolling]);
    await edit("Revenue 7 days");
    expect(
      accessibleDescription(byRole("spinbutton", "Window length", flyout())),
    ).toBe("Up to 53 weeks.");
  });

  it("offers the change measures in the row menu until both exist", async () => {
    const siblings = [
      { ...previous, id: "chg", name: "Change sibling", output: "change" },
      {
        ...previous,
        id: "pct",
        name: "Percent sibling",
        output: "percent_change",
      },
    ] as const;
    await open([revenue, rolling, previous]);
    const table = byRole("table", tableName.en);
    await click(byRole("button", "Actions for Revenue last week", table));
    await click(byRole("menuitem", "Add change measures"));
    expect(
      bodyRows(tableName.en).map(
        (row) => row.textContent?.split("Change")[0]?.split("Earlier")[0],
      ),
    ).toEqual([
      expect.stringMatching(/^Revenue/),
      expect.stringMatching(/^Revenue 7 days/),
      expect.stringMatching(/^Revenue last week/),
      expect.stringMatching(/^Revenue last week \(change\)/),
      expect.stringMatching(/^Revenue last week \(change in %\)/),
    ]);
    await open([revenue, rolling, previous, ...siblings]);
    await click(
      byRole(
        "button",
        "Actions for Revenue last week",
        byRole("table", tableName.en),
      ),
    );
    const add = byRole("menuitem", "Add change measures");
    expect(unavailable(add)).toBe(true);
    expect(accessibleDescription(add)).toBe(
      "Both change measures exist already.",
    );
  });

  it("explains how to anchor a window when no date dimension exists", async () => {
    await open([revenue, { ...rolling, timeDimensionId: "" }], "en", {
      dimensions: [],
    });
    await edit("Revenue 7 days");
    expect(await choices("Date dimension")).toEqual([]);
    expect(
      accessibleDescription(
        allByRole("combobox", "Date dimension", flyout())[0]!,
      ),
    ).toBe(
      "Add a dimension on a date column first. Timestamps cannot anchor a window.",
    );
  });
});

describe("formulas and filters", () => {
  const sum = (id: string, name: string) =>
    ({
      id,
      name,
      kind: "aggregate",
      datasetId: "sales",
      aggregate: { id, name, op: "sum", fieldId: "amount" },
    }) as const;
  const share: ModelMeasure = {
    id: "share",
    name: "Share formula",
    kind: "formula",
    expression: {
      kind: "call",
      fn: "divide",
      args: [
        { kind: "field", fieldId: "income" },
        { kind: "field", fieldId: "spend" },
      ],
    },
  };
  const filtered: ModelMeasure = {
    ...revenue,
    aggregate: {
      ...revenue.aggregate,
      filter: {
        kind: "call",
        fn: "eq",
        args: [
          { kind: "field", fieldId: "app" },
          { kind: "literal", type: "string", value: "x" },
        ],
      },
    },
  };

  it("shows a calculated measure as a visual division, without itself", async () => {
    await open([sum("income", "Income"), sum("spend", "Spend"), share]);
    expect(bodyRows(tableName.en)[2]!.textContent).toContain("Formula");
    await edit("Share formula");
    const operands = allByRole("combobox", /Measure/, flyout());
    expect(operands.map((o) => o.textContent)).toEqual(
      expect.arrayContaining(["Income", "Spend"]),
    );
    expect(await optionsOf(operands[0]!)).not.toContain("Share formula");
    expect(flyout().textContent).toContain("divided by");
  });

  it.each([
    [
      "en",
      "Only include rows where",
      "Remove filter",
      "Add a filter",
      "Cancel",
    ],
    [
      "de",
      "Nur Zeilen einbeziehen, bei denen",
      "Filter entfernen",
      "Filter hinzufügen",
      "Abbrechen",
    ],
  ] as const)(
    "shows a measure filter as rows, and offers one where there is none (%s)",
    async (locale, title, remove, add, cancel) => {
      await open([filtered, sum("plain", "Plain")], locale);
      await edit("Revenue", locale);
      expect(flyout().textContent).toContain(title);
      expect(
        byRole(
          "group",
          locale === "de" ? "Bedingung 1" : "Condition 1",
          flyout(),
        ),
      ).toBeTruthy();
      expect(byRole("button", remove, flyout())).toBeTruthy();
      expect(queryByRole("button", add, flyout())).toBeNull();
      await click(byRole("button", cancel, flyout()));
      await settle(40);
      await edit("Plain", locale);
      expect(byRole("button", add, flyout())).toBeTruthy();
      expect(flyout().textContent).not.toContain(title);
    },
  );

  it("keeps a formula that does not check open, marked at its field with the text kept", async () => {
    await open([sum("income", "Income"), sum("spend", "Spend"), share]);
    await edit("Share formula");
    await click(byRole("radio", "Formula", flyout()));
    const formula = byRole("combobox", "Formula", flyout()) as HTMLInputElement;
    await typeInto(formula, "[Income] +");
    await click(byRole("button", "Apply changes"));
    await settle(60);
    expect(byRole("dialog")).toBeTruthy();
    expect(formula.getAttribute("aria-invalid")).toBe("true");
    expect(formula.value).toBe("[Income] +");
    expect(document.activeElement).toBe(formula);
    // Its help is tied to it.
    expect(accessibleDescription(formula)).toContain(
      "Reference measures by name",
    );
  });

  it("removes a filter as part of the edit, kept until applied", async () => {
    await open([filtered]);
    await edit("Revenue");
    await click(byRole("button", "Remove filter", flyout()));
    await click(byRole("button", "Apply changes"));
    await settle(40);
    await edit("Revenue");
    expect(byRole("button", "Add a filter", flyout())).toBeTruthy();
    await press("Escape");
    await click(byRole("button", "Undo"));
    await edit("Revenue");
    expect(byRole("button", "Remove filter", flyout())).toBeTruthy();
  });
});
