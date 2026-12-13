// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SemanticModelDefinition } from "@netrics/domain";
import { choose, click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";
import {
  bodyRows,
  browserStubs,
  dimensions,
  draft,
  headerButton,
  orders,
  model,
  openEditor,
  press,
  previous,
  revenue,
  rolling,
  stubApi,
  unavailable,
  unmountEditor,
  writes,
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

const tableName = {
  en: "Dimensions of the model",
  de: "Dimensionen des Modells",
};
const flyout = () => byRole("dialog");
async function open(
  definition: SemanticModelDefinition,
  locale: "en" | "de" = "en",
) {
  stubApi();
  await openEditor(draft(definition), locale);
  await click(byRole("tab", locale === "de" ? /^Dimensionen/ : /^Dimensions/));
}
async function menu(name: string, item: string, within = tableName.en) {
  await click(byRole("button", `Actions for ${name}`, byRole("table", within)));
  return byRole("menuitem", item);
}

describe("the Dimensions tab", () => {
  it.each([
    ["en", ["Text", "Provider reporting date", "Exact timestamp"]],
    ["de", ["Text", "Berichtsdatum des Anbieters", "Exakter Zeitstempel"]],
  ] as const)(
    "lists each with the column it reads and its type or time grain (%s)",
    async (locale, types) => {
      await open(model([revenue]), locale);
      const rows = bodyRows(tableName[locale]).map((row) => row.textContent);
      expect(rows).toEqual([
        expect.stringMatching(/^App dimensionApp in Sales/),
        expect.stringMatching(/^Reporting dayDate in Sales/),
        expect.stringMatching(/^Order momentOrdered at in Sales/),
      ]);
      types.forEach((type, at) => expect(rows[at]).toContain(type));
    },
  );

  it("0 dimensions shows the empty state with New dimension", async () => {
    await open(model([revenue], { dimensions: [] }));
    const panel = document.querySelector<HTMLElement>(
      '[data-model-tab="dimensions"]',
    )!;
    expect(panel.textContent).toContain("No dimensions yet");
    const buttons = allByRole("button", "New dimension");
    expect(buttons).toHaveLength(1);
    await click(buttons[0]!);
    expect(accessibleName(flyout())).toBe("New dimension");
  });
});

describe("a dimension's flyout", () => {
  it.each([
    [
      "en",
      "Dimension name",
      "e.g. Country",
      "Add dimension",
      "Column",
      "Date interpretation: Provider reporting date",
    ],
    [
      "de",
      "Dimensionsname",
      "z. B. Land",
      "Dimension hinzufügen",
      "Spalte",
      "Datumsinterpretation: Berichtsdatum des Anbieters",
    ],
  ] as const)(
    "starts a new dimension empty, reads a date as the reporting date and adds it (%s)",
    async (locale, label, placeholder, add, column, grain) => {
      await open(model([revenue], { dimensions: [] }), locale);
      await click(
        allByRole(
          "button",
          locale === "de" ? "Neue Dimension" : "New dimension",
        )[0]!,
      );
      const name = byRole("textbox", label, flyout()) as HTMLInputElement;
      expect(name.value).toBe("");
      expect(name.placeholder).toBe(placeholder);
      await typeInto(name, "Day");
      await click(byRole("button", add));
      await settle(40);
      // The column is missing: said at it, and focused.
      const picker = byRole("combobox", column, flyout());
      expect(picker.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(picker);
      await choose(picker, "Date");
      expect(accessibleDescription(byRole("combobox", column, flyout()))).toBe(
        grain,
      );
      await click(byRole("button", add));
      await settle(40);
      expect(queryByRole("dialog")).toBeNull();
      expect(bodyRows(tableName[locale])[0]!.textContent).toContain(
        "DayDate in Sales",
      );
      // The preview can group by it now.
      expect(
        byRole(
          "checkbox",
          "Day",
          byRole(
            "group",
            locale === "de" ? "Ergebnisse anzeigen nach" : "Show results by",
          ),
        ),
      ).toBeTruthy();
    },
  );

  it("keeps an anchor date's table and column, and says why", async () => {
    await open(model([revenue, rolling, previous]));
    await click(
      allByRole("button", /^Reporting day/, byRole("table", tableName.en))[0]!,
    );
    const reason =
      "Used as the date of Revenue 7 days, Revenue last week. Remove or change those measures first.";
    for (const label of ["Table", "Column"]) {
      const control = byRole("combobox", label, flyout());
      expect(unavailable(control)).toBe(true);
      expect(accessibleDescription(control)).toContain(reason);
    }
  });
});

describe("an anchor date whose column is gone", () => {
  it("takes another date column in its flyout, its table kept", async () => {
    await open(
      model([revenue, rolling], {
        dimensions: [
          {
            id: "day",
            name: "Reporting day",
            datasetId: "sales",
            fieldId: "old_date",
            timeAlignment: "reporting_date",
          },
        ],
      }),
    );
    await click(
      allByRole("button", /^Reporting day/, byRole("table", tableName.en))[0]!,
    );
    expect(unavailable(byRole("combobox", "Table", flyout()))).toBe(true);
    const column = byRole("combobox", "Column", flyout());
    expect(unavailable(column)).toBe(false);
    // Only date columns: it stays a reporting date.
    await choose(column, "Date");
    await click(byRole("button", "Apply changes"));
    await settle(40);
    expect(queryByRole("dialog")).toBeNull();
    expect(bodyRows(tableName.en)[0]!.textContent).toContain("Date in Sales");
    expect(bodyRows(tableName.en)[0]!.textContent).not.toContain("Error");
  });
});

describe("removing a dimension", () => {
  it("is refused while windows are dated by it or the shared filter names it, naming them", async () => {
    await open(model([revenue, rolling, previous]));
    const remove = await menu("Reporting day", "Remove");
    expect(unavailable(remove)).toBe(true);
    expect(accessibleDescription(remove)).toBe(
      "In use by Revenue 7 days, Revenue last week: remove or change those first.",
    );
    await press("Escape");
    await typeInto(byRole("textbox", "Shared filter"), '[App dimension] = "x"');
    const filtered = await menu("App dimension", "Remove");
    expect(accessibleDescription(filtered)).toBe(
      "In use by the shared filter: remove or change those first.",
    );
  });

  it("is refused while measures keep it separate, naming them", async () => {
    await open(model([{ ...revenue, requiredDimensions: ["app"] }, orders]));
    const remove = await menu("App dimension", "Remove");
    expect(unavailable(remove)).toBe(true);
    expect(accessibleDescription(remove)).toBe(
      "In use by Revenue: remove or change those first.",
    );
  });

  it("goes, and leaves the grouping, when nothing reads it", async () => {
    const calls = stubApi();
    await openEditor(draft(model([revenue])));
    await click(byRole("tab", /^Dimensions/));
    await click(
      byRole("checkbox", "App dimension", byRole("group", "Show results by")),
    );
    await click(await menu("App dimension", "Remove"));
    expect(bodyRows(tableName.en)).toHaveLength(2);
    expect(
      queryByRole(
        "checkbox",
        "App dimension",
        byRole("group", "Show results by"),
      ),
    ).toBeNull();
    await click(headerButton(/^Save draft$/));
    await settle(60);
    const sent = writes(calls)[0]!.body as {
      definition: SemanticModelDefinition;
    };
    expect(sent.definition.dimensions.map((d) => d.id)).toEqual([
      "day",
      "moment",
    ]);
  });

  it("keeps a shared filter that blocks it in view, even without measures", async () => {
    await open(model([revenue]));
    await typeInto(byRole("textbox", "Shared filter"), '[App dimension] = "x"');
    await click(byRole("tab", /^Measures/));
    await click(
      byRole(
        "button",
        "Actions for Revenue",
        byRole("table", "Measures of the model"),
      ),
    );
    await click(byRole("menuitem", "Remove"));
    await settle(40);
    // No measure left: the filter that blocks the removal can still be
    // seen, and cleared.
    expect(bodyRows("Measures of the model")).toHaveLength(0);
    const filter = byRole("textbox", "Shared filter") as HTMLTextAreaElement;
    expect(filter.value).toBe('[App dimension] = "x"');
    await click(byRole("tab", /^Dimensions/));
    expect(accessibleDescription(await menu("App dimension", "Remove"))).toBe(
      "In use by the shared filter: remove or change those first.",
    );
    await press("Escape");
    await typeInto(filter, "");
    expect(queryByRole("textbox", "Shared filter")).toBeNull();
    expect(unavailable(await menu("App dimension", "Remove"))).toBe(false);
  });
});

describe("a measure and a dimension of one id (Task 29, bug 4)", () => {
  it("each names its own users, with ids that cannot collide", async () => {
    // Stored definitions choose their own ids: "shared" is both.
    const definition = model(
      [
        {
          ...revenue,
          id: "shared",
          aggregate: { ...revenue.aggregate, id: "shared" },
        },
        {
          ...rolling,
          id: "window",
          name: "Shared window",
          baseMeasureId: "shared",
          timeDimensionId: "shared",
        },
      ],
      {
        dimensions: [
          {
            id: "shared",
            name: "Day",
            datasetId: "sales",
            fieldId: "date",
            timeAlignment: "reporting_date",
          },
        ],
      },
    );
    stubApi();
    await openEditor(draft(definition));
    const measureRemove = await menu(
      "Revenue",
      "Remove",
      "Measures of the model",
    );
    expect(accessibleDescription(measureRemove)).toBe(
      "In use by Shared window: remove or change those first.",
    );
    await press("Escape");
    await click(
      allByRole(
        "button",
        /^Revenue/,
        byRole("table", "Measures of the model"),
      )[0]!,
    );
    const kindDescription = accessibleDescription(
      byRole("combobox", "Measure type", flyout()),
    );
    await press("Escape");
    await settle(40);
    await click(byRole("tab", /^Dimensions/));
    await click(allByRole("button", /^Day/, byRole("table", tableName.en))[0]!);
    const columnDescription = accessibleDescription(
      byRole("combobox", "Column", flyout()),
    );
    // Each explanation is its own: neither borrows the other's text.
    expect(kindDescription).toBe(
      "Used as the base of Shared window. Remove or change those measures first.",
    );
    expect(columnDescription).toContain(
      "Used as the date of Shared window. Remove or change those measures first.",
    );
    // No id is used twice in the page.
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    expect(ids.filter((id, at) => ids.indexOf(id) !== at)).toEqual([]);
  });
});

describe("Save stops at a dimension without its column", () => {
  it("opens it with the column marked and focused, and sends nothing", async () => {
    const calls = stubApi();
    await openEditor(
      draft(
        model([revenue], {
          dimensions: [
            ...dimensions,
            { id: "loose", name: "Loose", datasetId: "sales", fieldId: "" },
          ],
        }),
      ),
    );
    // A problem's tab first.
    expect(byRole("tab", /^Dimensions/).getAttribute("aria-selected")).toBe(
      "true",
    );
    await click(byRole("tab", /^Tables/));
    await typeInto(byRole("textbox", "Model name"), "Renamed");
    await click(headerButton(/^Save draft$/));
    await settle(60);
    expect(writes(calls)).toHaveLength(0);
    expect(accessibleName(flyout())).toBe("Loose");
    const column = byRole("combobox", "Column", flyout());
    expect(column.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(column)).toBe("Choose a column.");
    expect(document.activeElement).toBe(column);
  });
});
