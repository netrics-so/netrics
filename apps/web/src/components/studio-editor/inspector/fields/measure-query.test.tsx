// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { PublishedModelCatalog } from "@netrics/contracts";
import { measureFixedGrainDimensions, parseDataFormula } from "@netrics/domain";

import type { StudioAction } from "@/lib/studio-document";
import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";

import {
  choicesOf,
  measureWidget as widget,
  models,
  photos,
  windowed,
  type View,
} from "./measure-fixtures";
import { act } from "react";

import { choose } from "@/test/interact";

import {
  ID,
  click as press,
  testDashboard,
  type as typeInto,
  mountDraft,
} from "../test-studio";
import { MeasureFormats } from "./measure-formats";
import { dimensionFields } from "./widget-filter";
import { GroupByField, MeasuresField } from "./measure-query";
import { ModelMeasureDataFields } from "./measure-source";
import {
  patchForView,
  ViewField,
  type ModelMeasureWidget,
} from "./measure-view";

// Moved from measure-fields.test.tsx (web UI redesign, stage 5):
// what the old markup showed, read by role on the package's controls.

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

/** The model-bound Data tab's fields for `measure` (after Type and Source). */
async function fields(
  measure: ModelMeasureWidget,
  catalog: PublishedModelCatalog["models"] = models,
  locale: "en" | "de" = "en",
  dispatch: (action: StudioAction) => void = () => {},
) {
  mounted = await mountI18n(
    <ModelMeasureDataFields
      widget={measure}
      models={catalog}
      tables={[]}
      filters={[]}
      dispatch={dispatch}
      workspaceId="workspace"
      slideId={null}
    />,
    locale,
  );
}

/** The grouping (a group of checkboxes, or a radiogroup for a chart). */
function grouping(name: string): HTMLElement {
  return queryByRole("group", name) ?? byRole("radiogroup", name);
}

describe("measure binding fields", () => {
  it("explains measures shown per date in the single-value view", async () => {
    mounted = await mountI18n(
      <MeasuresField
        model={models[0]}
        view="value"
        chosen={["revenue"]}
        onChange={() => {}}
      />,
    );
    const choices = await choicesOf(byRole("combobox", "Measures"));
    const of = (name: string) => choices.find((entry) => entry.name === name)!;
    expect(of("Revenue, 7 days").disabled).toBe(true);
    expect(of("Revenue, 7 days").description).toBe(
      "Revenue, 7 days has one value per date. Show it as a table or chart grouped by Day.",
    );
    // A scope on another dimension can still be fixed by a filter.
    expect(of("Revenue per app").disabled).toBe(false);
    expect(of("Daily revenue").disabled).toBe(false);
    expect(of("Daily revenue").description).toBe("");
    expect(of("Revenue").disabled).toBe(false);
    expect(of("Revenue").selected).toBe(true);
    await mounted.unmount();
    mounted = await mountI18n(
      <MeasuresField
        model={models[0]}
        view="value"
        chosen={["revenue"]}
        onChange={() => {}}
      />,
      "de",
    );
    const german = await choicesOf(byRole("combobox", "Kennzahlen"));
    expect(
      german.find((entry) => entry.name === "Revenue, 7 days")!.description,
    ).toBe(
      "Revenue, 7 days hat einen Wert pro Datum. Zeige die Kennzahl als Tabelle oder Diagramm nach Day.",
    );
  });

  it("offers several measures in a table, in the model's order, and those per date too", async () => {
    const chosen: string[][] = [];
    mounted = await mountI18n(
      <MeasuresField
        model={models[0]}
        view="table"
        chosen={["byApp"]}
        onChange={(ids) => chosen.push(ids)}
      />,
    );
    const measures = byRole("combobox", "Measures");
    const choices = await choicesOf(measures);
    expect(choices.every((entry) => !entry.disabled)).toBe(true);
    await click(measures);
    await click(byRole("option", "Revenue"));
    expect(chosen.at(-1)).toEqual(["revenue", "byApp"]);
  });
});

describe("a value view's grouping (#788)", () => {
  it("shows what a value view is split by, and offers every dimension", async () => {
    await fields(widget("value", ["revenue"], ["app"]));
    const split = grouping("Split by");
    expect(byRole("checkbox", "App", split).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(byRole("checkbox", "Day", split).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(split.textContent).toContain(
      "Shows a line for each group, under their total where the measure adds up. Choose none for a single value.",
    );
    // Its lines are limited as a table's rows are.
    expect(queryByRole("spinbutton", "Maximum rows")).not.toBeNull();
    await mounted!.unmount();
    await fields(widget("value", ["revenue"], ["app"]), models, "de");
    expect(grouping("Aufteilen nach").textContent).toContain(
      "Zeigt eine Zeile pro Gruppe, darüber die Summe, wenn sich die Kennzahl addieren lässt. Ohne Auswahl bleibt es ein einzelner Wert.",
    );
  });

  it("offers the split for a plain value, which has no rows to limit", async () => {
    await fields(widget("value", ["revenue"]));
    expect(
      byRole("checkbox", "App", grouping("Split by")).getAttribute(
        "aria-checked",
      ),
    ).toBe("false");
    expect(queryByRole("spinbutton", "Maximum rows")).toBeNull();
  });

  it("keeps tables and charts as they were", async () => {
    await fields(widget("table", ["revenue"]));
    const table = grouping("Group by");
    expect(allByRole("checkbox", "Day", table)).toHaveLength(1);
    expect(table.textContent).not.toContain("Shows a line for each group");
    await mounted!.unmount();
    await fields(widget("line", ["revenue"], ["day"]));
    const line = grouping("Group by");
    expect(allByRole("radio", undefined, line).map(accessibleName)).toEqual([
      // A line chart runs over dates only.
      "Day",
    ]);
  });
});

describe("a time grain next to a grouped time dimension (#838)", () => {
  const grouped = (
    view: View,
    groupBy: string[],
    groupByGrain?: Record<string, "day" | "week" | "month">,
  ) => widget(view, ["photos"], groupBy, photos[0], groupByGrain);
  const sales = (
    measureIds: string[],
    groupBy: string[],
    groupByGrain?: Record<string, "day" | "week" | "month">,
  ) => widget("table", measureIds, groupBy, windowed[0], groupByGrain);
  const grains = (label: string) => choicesOf(byRole("combobox", label));
  const names = (choices: { name: string }[]) =>
    choices.map((choice) => choice.name);

  it("offers day, week and month for a grouped timestamp", async () => {
    await fields(grouped("table", ["taken", "album"]), photos);
    const taken = byRole("combobox", "Taken: one group per");
    expect(taken.textContent).toContain("Each time");
    expect(names(await grains("Taken: one group per"))).toEqual([
      "Each time",
      "Day",
      "Week",
      "Month",
    ]);
    // Only time dimensions the widget groups by have one.
    expect(
      allByRole("combobox", /: one group per$/).map(accessibleName),
    ).toEqual(["Taken: one group per"]);
    await mounted!.unmount();
    await fields(grouped("line", ["taken"], { taken: "day" }), photos);
    expect(byRole("combobox", "Taken: one group per").textContent).toContain(
      "Day",
    );
  });

  it("offers week and month for a date, which is its own day", async () => {
    await fields(grouped("table", ["day"], { day: "week" }), photos);
    expect(byRole("combobox", "Day: one group per").textContent).toContain(
      "Week",
    );
    expect(names(await grains("Day: one group per"))).toEqual([
      "Day",
      "Week",
      "Month",
    ]);
  });

  it("words the choice in German", async () => {
    await fields(grouped("value", ["taken"], { taken: "month" }), photos, "de");
    expect(byRole("combobox", "Taken: eine Gruppe pro").textContent).toContain(
      "Monat",
    );
    expect(names(await grains("Taken: eine Gruppe pro"))).toEqual([
      "Zeitpunkt",
      "Tag",
      "Woche",
      "Monat",
    ]);
  });

  it("offers only the grains the chosen measures can be grouped by", async () => {
    // Without a windowed measure: every grain.
    await fields(sales(["revenue"], ["day"]), windowed);
    expect(
      (await grains("Day: one group per")).filter((entry) => entry.disabled),
    ).toEqual([]);
    for (const measureId of ["revenue7", "previous"]) {
      await mounted!.unmount();
      await fields(sales(["revenue", measureId], ["day"]), windowed);
      const day = byRole("combobox", "Day: one group per");
      expect(day.textContent, measureId).toContain("Day");
      expect(
        (await grains("Day: one group per"))
          .filter((entry) => entry.disabled)
          .map((entry) => entry.name),
        measureId,
      ).toEqual(["Week", "Month"]);
      expect(accessibleDescription(day), measureId).toContain(
        "The chosen measures are calculated for each value of Day, so it cannot be grouped into larger periods.",
      );
    }
    // A timestamp a measure is read per value of takes no grain at all.
    await mounted!.unmount();
    await fields(sales(["perSale"], ["sold"]), windowed);
    expect(
      (await grains("Sold at: one group per"))
        .filter((entry) => entry.disabled)
        .map((entry) => entry.name),
    ).toEqual(["Day", "Week", "Month"]);
    await mounted!.unmount();
    await fields(sales(["revenue", "revenue7"], ["day"]), windowed, "de");
    expect(
      accessibleDescription(byRole("combobox", "Day: eine Gruppe pro")),
    ).toContain(
      "Die gewählten Kennzahlen werden für jeden Wert von Day berechnet; größere Zeiträume sind deshalb nicht möglich.",
    );
  });

  it("ticking a timestamp dispatches it grouped per day (#853)", async () => {
    const actions: StudioAction[] = [];
    await fields(grouped("table", ["album"]), photos, "en", (action) =>
      actions.push(action),
    );
    await click(byRole("checkbox", "Taken", grouping("Group by")));
    const last = actions.at(-1) as Extract<
      StudioAction,
      { type: "updateWidget" }
    >;
    expect((last.patch as { binding?: unknown }).binding).toMatchObject({
      groupBy: ["album", "taken"],
      groupByGrain: { taken: "day" },
    });
  });

  it("names a grouped field the source lost, to be removed", async () => {
    const removed: string[][] = [];
    mounted = await mountI18n(
      <GroupByField
        view="table"
        dimensions={photos[0]!.dimensions}
        groupBy={["album", "gone"]}
        grains={{}}
        fixed={measureFixedGrainDimensions([], [])}
        unavailable={["gone"]}
        onChange={(groupBy) => removed.push(groupBy)}
        onGrainChange={() => {}}
      />,
    );
    const lost = byRole("checkbox", "gone (not in the table)");
    expect(lost.getAttribute("aria-checked")).toBe("true");
    await click(lost);
    expect(removed).toEqual([["album"]]);
  });
});

describe("one Undo per action in the measure editor (#1466)", () => {
  const MODEL = "00000000-0000-4000-8000-000000000031";
  const catalog: PublishedModelCatalog["models"] = [
    {
      modelId: MODEL,
      modelName: "Shop",
      measures: [
        { id: "orders", name: "Orders", type: "integer" },
        { id: "revenue", name: "Revenue", type: "decimal" },
        { id: "refunds", name: "Refunds", type: "decimal" },
      ],
      dimensions: [
        { id: "app", name: "App", type: "string" },
        { id: "taken", name: "Taken", type: "timestamp" },
        { id: "region", name: "Region", type: "string" },
      ],
    },
  ];
  const filter = (id: string, name: string, dimensionId: string) => ({
    id,
    name,
    type: "string" as const,
    mode: "values" as const,
    mappings: [{ modelId: MODEL, dimensionId }],
    defaultValue: null,
  });
  const dataFilters = [
    filter("app", "App filter", "app"),
    filter("region", "Region filter", "region"),
  ];
  const base = widget("table", ["orders"], ["app"], catalog[0]);
  const start = {
    ...base,
    id: ID(20),
    binding: {
      ...base.binding,
      // A filter applied: the field offers its formula.
      filter: parseDataFormula('[App] = "a"', dimensionFields(catalog[0])),
    },
  } as ModelMeasureWidget;

  /** The measure's Data and Style fields over the real reducer. */
  async function editor() {
    const draft = await mountDraft(
      testDashboard([{ id: ID(2), widgets: [start] }], {
        settings: { ...testDashboard([]).settings, dataFilters },
      }),
      (state, dispatch) => {
        const measure = state.draft.slides[0]!.widgets[0] as ModelMeasureWidget;
        const model = catalog[0]!;
        return (
          <>
            <ModelMeasureDataFields
              widget={measure}
              models={catalog}
              tables={[]}
              filters={state.draft.settings.dataFilters ?? []}
              dispatch={dispatch}
              workspaceId="workspace"
              slideId={null}
            />
            <ViewField
              view={measure.options.view}
              onView={(view) =>
                dispatch({
                  type: "updateWidget",
                  widgetId: measure.id,
                  patch: patchForView(measure, view, model, dataFilters),
                })
              }
            />
            <MeasureFormats
              widgetId={measure.id}
              slideId={null}
              options={measure.options}
              measures={model.measures.filter((entry) =>
                measure.binding.measureIds.includes(entry.id),
              )}
              dispatch={dispatch}
            />
          </>
        );
      },
    );
    mounted = draft;
    return draft;
  }

  it("ten discrete actions need ten Undos", async () => {
    const draft = await editor();
    // Two measures picked, one removed.
    await click(byRole("combobox", "Measures"));
    await click(byRole("option", "Revenue"));
    await click(byRole("option", "Refunds"));
    await click(byRole("option", "Revenue"));
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    // One group-by tick, and its time grain.
    await click(byRole("checkbox", "Taken", grouping("Group by")));
    await choose(byRole("combobox", "Taken: one group per"), "Week");
    // One filter applied.
    await press(byRole("radio", "Formula"));
    await typeInto(document.querySelector("textarea")!, '[App] = "x"');
    await click(byRole("button", "Apply filter"));
    // One exclusion, the click target, one format, the View switch.
    await click(byRole("checkbox", "Region filter"));
    await choose(byRole("combobox", "Clicking a value sets"), "App filter");
    await choose(byRole("combobox", "Refunds"), "Number");
    await click(byRole("radio", "Bars"));
    expect(draft.steps()).toBe(10);
  });

  it("typing a number of rows joins one step", async () => {
    const draft = await editor();
    const limit = byRole("spinbutton", "Maximum rows");
    await act(async () => limit.focus());
    await typeInto(limit, "1");
    await typeInto(limit, "12");
    expect(draft.steps()).toBe(1);
  });
});
