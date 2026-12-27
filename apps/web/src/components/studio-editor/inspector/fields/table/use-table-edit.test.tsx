// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { PublishedModelCatalog } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import type { StudioAction } from "@/lib/studio-document";
import type { BindableTable } from "@/lib/studio-tables";

import type { StudioContextValue } from "../../../context/studio-context";
import { renderHook } from "../../../test-hook";
import type { FamilyContext, WidgetOf } from "../../families/types";
import { useTableEdit } from "./use-table-edit";

/*
 * Binding a measure to a table (#947, ADR 0032 §4): the table and the
 * filter mappings proposed for it, as one edit, so one Undo takes both
 * back (#1016), whether the measure read a model or another table.
 */

const ORDERS = "00000000-0000-4000-8000-0000000000aa";
const MODEL = "00000000-0000-4000-8000-000000000010";
const orders: BindableTable = {
  id: ORDERS,
  name: "Orders",
  kind: "source",
  fields: [
    { id: "amount", name: "Amount", type: "number", nullable: false },
    { id: "country", name: "Country", type: "string", nullable: true },
  ],
  generationId: null,
  rowCount: 1,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
};
// The model's Country is the Orders table's field: a filter mapped to it
// is proposed for the table too.
const models: PublishedModelCatalog["models"] = [
  {
    modelId: MODEL,
    modelName: "Sales",
    measures: [{ id: "revenue", name: "Revenue" }],
    dimensions: [
      {
        id: "country",
        name: "Country",
        type: "string",
        datasetId: ORDERS,
        fieldId: "country",
      },
    ],
  },
];
const country: DashboardDataFilter = {
  id: "country",
  name: "Country",
  type: "string",
  mode: "values",
  mappings: [{ modelId: MODEL, dimensionId: "country" }],
  defaultValue: null,
};
const base = {
  type: "measure" as const,
  id: "00000000-0000-4000-8000-000000000020",
  x: 0,
  y: 0,
  w: 6,
  h: 3,
  title: null,
};
const modelBound: WidgetOf<"measure"> = {
  ...base,
  binding: {
    modelId: MODEL,
    measureIds: ["revenue"],
    groupBy: [],
    exclusions: [],
  },
  options: { view: "value", limit: 20, period: "last_7_days" },
} as WidgetOf<"measure">;
const tableBound: WidgetOf<"measure"> = {
  ...base,
  binding: {
    table: { ref: `prepared:${ORDERS}:kept` },
    values: [{ op: "count" }],
    groupBy: [],
    exclusions: [],
  },
  options: { view: "value", limit: 20 },
};

const actions: StudioAction[] = [];
type Ctx = Pick<FamilyContext<"measure">, "widget" | "dispatch" | "studio">;
const ctx = (
  widget: WidgetOf<"measure">,
  filters: DashboardDataFilter[],
): Ctx => ({
  widget,
  dispatch: (action) => actions.push(action),
  // The two lists the edit reads; the rest of the Studio is not needed.
  studio: {
    draft: { settings: { dataFilters: filters } },
    catalog: { models },
  } as unknown as StudioContextValue,
});

let hook: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await hook?.unmount();
  hook = null;
  actions.length = 0;
});

describe("useTableEdit", () => {
  it.each([
    ["a model", modelBound],
    ["another table", tableBound],
  ])(
    "binding a table with its proposed mappings is one dispatch (from %s)",
    async (_from, widget) => {
      const view = await renderHook(useTableEdit, ctx(widget, [country]));
      hook = view;
      await view.run(() => view.current()(orders));
      expect(actions).toHaveLength(1);
      expect(actions[0]).toMatchObject({
        type: "updateWidget",
        widgetId: widget.id,
        patch: { binding: { table: { ref: ORDERS } } },
        dataFilters: [
          {
            ...country,
            mappings: [
              ...country.mappings,
              { table: ORDERS, fieldId: "country" },
            ],
          },
        ],
      });
      // No own period on a table-bound measure.
      expect(
        (actions[0] as { patch: { options: object } }).patch.options,
      ).not.toHaveProperty("period");
    },
  );

  it("leaves the filters alone when nothing is proposed", async () => {
    const view = await renderHook(useTableEdit, ctx(modelBound, []));
    hook = view;
    await view.run(() => view.current()(orders));
    expect(actions).toHaveLength(1);
    expect(actions[0]).not.toHaveProperty("dataFilters");
  });
});
