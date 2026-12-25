// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import {
  measureBindingGrains,
  measureFixedGrainDimensions,
} from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { accessibleName, allByRole, byRole } from "@/test/roles";

import {
  measureWidget as widget,
  models,
  photos,
  windowed,
  type View,
} from "./measure-fixtures";
import { optionsForModel } from "./measure-source";
import {
  bindingWithStartingGrains,
  groupByForView,
  LINE_VIEW_LIMIT,
  limitForView,
  patchForView,
  valueViewMeasureId,
  ViewField,
} from "./measure-view";

// Moved from measure-fields.test.tsx (web UI redesign, stage 5, Task 15):
// the view switch's rules, cases unchanged; the View control is new.

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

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

describe("measure binding fields", () => {
  it("keeps a measure with a date grain when switching to a single value", () => {
    expect(valueViewMeasureId(models[0], ["daily", "revenue"])).toBe("daily");
    expect(valueViewMeasureId(models[0], ["revenue7", "byApp"])).toBe("byApp");
    expect(valueViewMeasureId(models[0], ["revenue7"])).toBe("revenue");
  });
});

describe("a value view's grouping (#788)", () => {
  it("keeps the grouping across view switches where the view can show it", () => {
    expect(groupByForView("value", ["app", "day"], models[0])).toEqual([
      "app",
      "day",
    ]);
    expect(groupByForView("table", ["app"], models[0])).toEqual(["app"]);
    expect(groupByForView("bar", ["app", "day"], models[0])).toEqual(["app"]);
    expect(groupByForView("table", ["a", "b", "c", "d"], models[0])).toEqual([
      "a",
      "b",
      "c",
    ]);
    // A plain value stays plain; a table or chart needs a grouping.
    expect(groupByForView("value", [], models[0])).toEqual([]);
    expect(groupByForView("table", [], models[0])).toEqual(["day"]);
    expect(groupByForView("bar", [], models[0])).toEqual(["day"]);
    expect(
      groupByForView("line", [], {
        ...models[0]!,
        dimensions: [...models[0]!.dimensions].reverse(),
      }),
    ).toEqual(["day"]);
  });

  it("gives a template's split tile back after a switch to another view", () => {
    // The total with a line per store (#784): two lines, its own period.
    const split = widget("value", ["revenue"], ["app"]);
    split.options = {
      view: "value",
      limit: 2,
      period: "last_30_days",
      labels: { app: "Store" },
    };
    for (const view of ["table", "bar", "line"] as const) {
      const other = { ...split, ...patchForView(split, view, models[0]) };
      expect(other.options.view).toBe(view);
      expect(other.binding.groupBy).toEqual(["app"]);
      const back = { ...other, ...patchForView(other, "value", models[0]) };
      expect(back.binding).toEqual(split.binding);
      expect(back.options).toEqual(split.options);
    }
  });
});

describe("switching the model (#784)", () => {
  it("drops the old model's period, order and labels", () => {
    expect(
      optionsForModel(
        {
          view: "value",
          limit: 2,
          period: "last_30_days",
          order: { measureId: "downloads", direction: "desc" },
          labels: { downloads: "Downloads" },
        },
        models[0]!,
      ),
    ).toEqual({ view: "value", limit: 2 });
    // A measure that needs a grouping opens as a table.
    expect(
      optionsForModel(
        { view: "value", limit: 20 },
        {
          measures: [{ id: "byApp", requiredDimensions: ["app"] }],
        },
      ).view,
    ).toBe("table");
  });
});

describe("a line chart's maximum rows (#835)", () => {
  it("shows a year of points when switched to with the default untouched", () => {
    expect(limitForView("line", 20)).toBe(LINE_VIEW_LIMIT);
    expect(LINE_VIEW_LIMIT).toBeGreaterThanOrEqual(365);
    // A chosen limit stays.
    expect(limitForView("line", 31)).toBe(31);
    // Leaving the line chart restores the default it set.
    expect(limitForView("bar", LINE_VIEW_LIMIT)).toBe(20);
    expect(limitForView("table", 50)).toBe(50);
  });
});

describe("a time grain next to a grouped time dimension (#838)", () => {
  it("keeps the grain across view switches, with its dimension", () => {
    const table = grouped("table", ["taken", "album"], { taken: "day" });
    for (const view of ["value", "bar", "line"] as const) {
      const other = { ...table, ...patchForView(table, view, photos[0]) };
      expect(other.binding.groupBy[0]).toBe("taken");
      expect(other.binding.groupByGrain).toEqual({ taken: "day" });
      const back = { ...other, ...patchForView(other, "table", photos[0]) };
      expect(back.binding.groupByGrain).toEqual({ taken: "day" });
    }
    // A chart shows the first dimension only: the second's grain goes with it.
    const two = grouped("table", ["album", "taken"], { taken: "week" });
    const bar = patchForView(two, "bar", photos[0]);
    expect(bar.binding.groupBy).toEqual(["album"]);
    expect("groupByGrain" in bar.binding).toBe(false);
  });

  it("drops a grain the measures no longer allow when one is added", () => {
    // What ticking "Revenue, 7 days" dispatches.
    const next = measureBindingGrains(
      {
        ...sales(["revenue"], ["day"], { day: "week" }).binding,
        measureIds: ["revenue", "revenue7"],
      },
      {
        dimensions: windowed[0]!.dimensions,
        reset: measureFixedGrainDimensions(windowed[0]!.measures, [
          "revenue",
          "revenue7",
        ]),
      },
    );
    expect("groupByGrain" in next).toBe(false);
    // A view switch that keeps a windowed measure does the same.
    const switched = patchForView(
      sales(["revenue7"], ["day"], { day: "month" }),
      "line",
      windowed[0],
    );
    expect("groupByGrain" in switched.binding).toBe(false);
    // A date stored per day reads as the date it is.
    const perDay = patchForView(
      sales(["revenue"], ["day"], { day: "day" }),
      "bar",
      windowed[0],
    );
    expect("groupByGrain" in perDay.binding).toBe(false);
  });

  describe("a newly grouped timestamp starts per day (#853)", () => {
    it("starts a ticked timestamp per day", () => {
      // What ticking "Taken" dispatches for a table grouped by "Album".
      const before = grouped("table", ["album"]);
      const binding = bindingWithStartingGrains(
        { ...before.binding, groupBy: ["album", "taken"] },
        before.binding.groupBy,
        photos[0],
      );
      expect(binding.groupByGrain).toEqual({ taken: "day" });
    });

    it("leaves a timestamp the widget already groups by as it is", () => {
      // A saved or API-made widget per instant: ticking another dimension,
      // or choosing "Each time", is no new grouping of the timestamp.
      const saved = grouped("table", ["taken"]);
      const more = bindingWithStartingGrains(
        { ...saved.binding, groupBy: ["taken", "album"] },
        saved.binding.groupBy,
        photos[0],
      );
      expect("groupByGrain" in more).toBe(false);
      const weekly = grouped("table", ["taken"], { taken: "week" });
      expect(
        bindingWithStartingGrains(
          { ...weekly.binding, groupBy: ["taken", "album"] },
          weekly.binding.groupBy,
          photos[0],
        ).groupByGrain,
      ).toEqual({ taken: "week" });
      // Each view keeps it too.
      for (const view of ["value", "bar", "line"] as const)
        expect(
          "groupByGrain" in patchForView(saved, view, photos[0]).binding,
          view,
        ).toBe(false);
    });

    it("has no grain to start a date or another dimension with", () => {
      const before = grouped("table", []);
      const binding = bindingWithStartingGrains(
        { ...before.binding, groupBy: ["day", "album"] },
        [],
        photos[0],
      );
      expect("groupByGrain" in binding).toBe(false);
    });

    it("starts per day again once unticked and ticked again", () => {
      const unticked = grouped("table", ["album"]);
      expect(
        bindingWithStartingGrains(
          { ...unticked.binding, groupBy: ["album", "taken"] },
          unticked.binding.groupBy,
          photos[0],
        ).groupByGrain,
      ).toEqual({ taken: "day" });
      // A chart's choice replaces the one before it.
      const bar = grouped("bar", ["album"]);
      expect(
        bindingWithStartingGrains(
          { ...bar.binding, groupBy: ["taken"] },
          bar.binding.groupBy,
          photos[0],
        ).groupByGrain,
      ).toEqual({ taken: "day" });
    });

    it("groups the timestamp a view starts with per day", () => {
      // A line chart of a plain value takes the model's first time
      // dimension; a table or bar chart its first dimension.
      const value = grouped("value", []);
      for (const view of ["table", "bar", "line"] as const) {
        const next = patchForView(value, view, photos[0]);
        expect(next.binding.groupBy, view).toEqual(["taken"]);
        expect(next.binding.groupByGrain, view).toEqual({ taken: "day" });
      }
    });

    it("follows what the chosen measures accept", () => {
      // "Revenue per sale" is read per value of "Sold at": no grain.
      const perSale = sales(["perSale"], []);
      const fixed = bindingWithStartingGrains(
        { ...perSale.binding, groupBy: ["sold"] },
        [],
        windowed[0],
      );
      expect("groupByGrain" in fixed).toBe(false);
      // With a measure that leaves it free, it starts per day.
      const free = sales(["revenue"], []);
      expect(
        bindingWithStartingGrains(
          { ...free.binding, groupBy: ["sold"] },
          [],
          windowed[0],
        ).groupByGrain,
      ).toEqual({ sold: "day" });
      // Adding the measure afterwards takes the day back (#838).
      const added = patchForView(
        sales(["perSale"], ["sold"], { sold: "day" }),
        "table",
        windowed[0],
      );
      expect("groupByGrain" in added.binding).toBe(false);
    });

    it("leaves the dimension a click filters by ungrouped into days", () => {
      // A declared click-to-filter reads the dimension's own values; a
      // bucketed one is refused, so the default stays out of its way.
      const filters = [
        {
          id: "when",
          name: "When",
          mappings: [{ modelId: photos[0]!.modelId, dimensionId: "taken" }],
        },
      ] as unknown as Parameters<typeof bindingWithStartingGrains>[3];
      const before = grouped("table", ["album"]);
      const binding = bindingWithStartingGrains(
        {
          ...before.binding,
          groupBy: ["album", "taken"],
          interaction: { filterId: "when" },
        },
        before.binding.groupBy,
        photos[0],
        filters,
      );
      expect("groupByGrain" in binding).toBe(false);
    });

    it("changes nothing without the widget's model", () => {
      const before = grouped("table", []);
      const binding = { ...before.binding, groupBy: ["taken"] };
      expect(bindingWithStartingGrains(binding, [], undefined)).toBe(binding);
    });
  });
});

describe("the View control (spec: Value, Line, Bars, Table with icons)", () => {
  it("offers the four views in order and reports the one chosen", async () => {
    const chosen: string[] = [];
    mounted = await mountI18n(
      <ViewField view="value" onView={(view) => chosen.push(view)} />,
    );
    const group = byRole("radiogroup", "View");
    expect(
      allByRole("radio", undefined, group).map((radio) =>
        accessibleName(radio),
      ),
    ).toEqual(["Value", "Line", "Bars", "Table"]);
    // Icon segments (304 px): named, no text of their own.
    for (const radio of allByRole("radio", undefined, group))
      expect(radio.textContent?.trim()).toBe("");
    await click(byRole("radio", "Table", group));
    expect(chosen).toEqual(["table"]);
  });

  it("keeps the line off without a date, and says why", async () => {
    mounted = await mountI18n(
      <ViewField view="bar" lineOff onView={() => {}} />,
      "de",
    );
    const line = byRole("radio", "Linie");
    expect(
      line.getAttribute("aria-disabled") === "true" ||
        line.hasAttribute("disabled") ||
        line.hasAttribute("data-disabled"),
    ).toBe(true);
    expect(document.body.textContent).toContain(
      "Eine Linie braucht ein Datums- oder Zeitstempelfeld.",
    );
  });
});
