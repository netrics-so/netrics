import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { WIDGET_TYPES, dataWidgetCost, type WidgetType } from "@netrics/domain";

import type { ComponentProps } from "react";

import { MetricStyleFields } from "../fields/metric-fields";
import { WIDGET_TABS, familyOf } from "../widget-tabs";
import { exclusionsGroup } from "./filter-exclusions";
import { FAMILIES } from "./index";
import type { Family, FamilyContext, Group, SharedGroup } from "./types";

/*
 * The widget families' registry: one family per widget type, and the tab
 * table the inspector shows read from it, as the tab table was before
 * the families were typed.
 */

/**
 * `widget-tabs.ts`'s table before the families (at d2cb4f1e), less the
 * Type field (the inspector's own now, first in the Data or Content tab);
 * the position and the fit check were never in it (the Layout tab).
 */
const BEFORE: Record<
  WidgetType,
  { first: "data" | "content"; data: string[]; style: string[] }
> = {
  metric: { first: "data", data: ["binding", "exclusions"], style: ["style"] },
  line: { first: "data", data: ["binding", "exclusions"], style: ["style"] },
  bar: {
    first: "data",
    data: ["binding", "grouping", "exclusions"],
    style: [],
  },
  table: {
    first: "data",
    data: ["binding", "grouping", "exclusions"],
    style: ["style"],
  },
  compare: {
    first: "data",
    data: ["compare", "compareFormat", "exclusions", "saveMeasure"],
    style: ["compareChange"],
  },
  gauge: { first: "data", data: ["goal", "exclusions"], style: ["style"] },
  review: {
    first: "data",
    data: ["review", "reviewFilters", "hideReview", "exclusions"],
    style: ["reviewStyle"],
  },
  status: { first: "data", data: ["sources"], style: ["showAge"] },
  measure: { first: "data", data: ["measure"], style: ["view", "formats"] },
  items: { first: "data", data: ["items"], style: ["itemsStyle"] },
  rows: { first: "data", data: ["rows"], style: ["rowsStyle"] },
  state: { first: "data", data: ["state"], style: ["stateStyle"] },
  text: { first: "content", data: ["text"], style: ["textStyle"] },
  clock: { first: "content", data: ["clock"], style: ["clockStyle"] },
  countdown: {
    first: "content",
    data: ["countdown"],
    style: ["countdownStyle"],
  },
  image: { first: "content", data: ["image"], style: ["imageStyle"] },
};

/**
 * The data families whose binding keeps its exclusions draw them inside
 * their binding's fields, not as the shared group.
 */
const EXCLUSIONS_IN_BINDING: readonly WidgetType[] = [
  "measure",
  "items",
  "state",
  "rows",
];

describe("the widget families", () => {
  it("every WidgetType has a family", () => {
    expect(WIDGET_TYPES).toHaveLength(16);
    for (const type of WIDGET_TYPES) {
      const family = FAMILIES[type];
      expect(family, type).toBeDefined();
      expect(["data", "content"], type).toContain(family.first);
      expect(family.data.length, type).toBeGreaterThan(0);
    }
    expect(Object.keys(FAMILIES).sort()).toEqual([...WIDGET_TYPES].sort());
  });

  it("WIDGET_TABS equals today's table", () => {
    expect(WIDGET_TABS).toEqual(BEFORE);
  });

  it("the exclusions group is in every data family's data list", () => {
    const data = WIDGET_TYPES.filter(
      (type) =>
        dataWidgetCost(type) > 0 && !EXCLUSIONS_IN_BINDING.includes(type),
    );
    // The metric family, compare, gauge and review.
    expect(data).toEqual([
      "metric",
      "line",
      "bar",
      "table",
      "compare",
      "gauge",
      "review",
    ]);
    for (const type of data) {
      const groups: readonly object[] = FAMILIES[type].data;
      expect(
        groups.filter((group) => group === exclusionsGroup),
        type,
      ).toHaveLength(1);
    }
    // And no other family draws it.
    for (const type of WIDGET_TYPES.filter((type) => !data.includes(type)))
      expect(
        [...FAMILIES[type].data, ...FAMILIES[type].style].map(
          (group) => group.id,
        ),
        type,
      ).not.toContain("exclusions");
  });

  it("a group appears once in its family", () => {
    for (const type of WIDGET_TYPES) {
      const ids = [...FAMILIES[type].data, ...FAMILIES[type].style].map(
        (group) => group.id,
      );
      expect(new Set(ids).size, type).toBe(ids.length);
    }
  });
});

/** The web app's source files, tests left out. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("a widget's options change", () => {
  it("is dispatched in one place: its family's updateOptions", () => {
    const root = new URL("../../../..", import.meta.url).pathname;
    const files = sources(root);
    // The reader sees the web app (a glob matching nothing passes nothing).
    expect(files.length).toBeGreaterThan(500);
    // Any mention of the action outside the reducer's module, which
    // defines it.
    const dispatching = files
      .map((file) => relative(root, file))
      .filter((file) => file !== "lib/studio-document.ts")
      .filter((file) =>
        readFileSync(join(root, file), "utf8").includes(
          '"updateWidgetOptions"',
        ),
      );
    expect(dispatching).toEqual([
      "components/studio-editor/inspector/families/context.ts",
    ]);
  });
});

describe("the tab kept across widgets", () => {
  it("is kept within a family: metric, line, bar and table are one", () => {
    expect(familyOf("line")).toBe(familyOf("bar"));
    expect(familyOf("metric")).toBe(familyOf("table"));
    expect(familyOf("metric")).not.toBe(familyOf("text"));
    expect(familyOf("compare")).not.toBe(familyOf("metric"));
  });
});

// Compile-time checks (`pnpm typecheck`): a registry missing one type, a
// group whose id is not a GroupId, and an options change with a key the
// widget's type does not have (in its context and in the metric family's
// Style) do not compile.
const { image: _image, ...withoutImage } = FAMILIES;
// @ts-expect-error a registry must hold every widget type
const missing: { [T in WidgetType]: Family<T> } = withoutImage;
const misspelt: Group<"text"> = {
  // @ts-expect-error a group's id is one of GroupId
  id: "textStyel",
  render: () => null,
};
void missing;
void misspelt;
function onlyItsOwnOptions(
  metric: FamilyContext<"metric">,
  style: ComponentProps<typeof MetricStyleFields>,
): void {
  // @ts-expect-error a metric has no axis labels (a line chart's option)
  metric.updateOptions({ showAxis: true });
  // @ts-expect-error the metric's switches set only a metric's options
  style.updateOptions({ showAxis: true });
}
void onlyItsOwnOptions;
// A shared group's context is checked strictly (`render` and
// `updateOptions` are properties, not methods, which TypeScript would
// check both ways): a group whose options change takes a line chart's
// options too is no metric's group, and a metric's context is not one
// whose change may set a line chart's options.
const widened: SharedGroup<
  Pick<FamilyContext<"metric" | "line">, "updateOptions">
> = { id: "style", render: () => null };
// @ts-expect-error a group that may set a line chart's options
const asMetric: Group<"metric"> = widened;
void asMetric;
function strictOptions(metric: FamilyContext<"metric">): void {
  type Wider = Pick<FamilyContext<"metric" | "line">, "updateOptions">;
  // @ts-expect-error a metric's change cannot take a line chart's options
  const wider: Wider = metric;
  void wider;
}
void strictOptions;
