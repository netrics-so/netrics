// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type {
  DashboardDataFilter,
  TableMeasureWidgetBinding,
} from "@netrics/domain";

import type {
  Dashboard,
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";

import {
  createStudioReducer,
  initialStudioState,
  type StudioAction,
} from "@/lib/studio-document";
import type { BindableTable, TableMeasureWidget } from "@/lib/studio-tables";

import { renderHook } from "../../test-hook";
import { useTablePick, type TablePickInput } from "./use-table-pick";

// A table-bound measure widget's table (#947, web UI redesign, stage 5,
// Task 3): its pinned version, the saved field types an edit keeps or
// drops, and another table with the filter mappings proposed for it.

const ORDERS = "00000000-0000-4000-8000-0000000000aa";
const TEAMS = "prepared:00000000-0000-4000-8000-0000000000dd:kept";
const MODEL = "00000000-0000-4000-8000-000000000010";
const table = (
  overrides: Partial<BindableTable> & Pick<BindableTable, "id" | "name">,
): BindableTable => ({
  kind: "manual",
  fields: [],
  generationId: null,
  rowCount: 1,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
  ...overrides,
});
const tables: BindableTable[] = [
  table({
    id: ORDERS,
    name: "Orders",
    kind: "source",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "amount", name: "Amount", type: "number", nullable: false },
      { id: "country", name: "Country", type: "string", nullable: true },
    ],
  }),
  table({
    id: TEAMS,
    name: "Teams",
    kind: "prepared",
    schemaVersion: 3,
    fields: [{ id: "team", name: "Team", type: "string", nullable: false }],
  }),
];
// A published model whose Country dimension is the Orders table's field:
// a filter mapped to it is proposed for the table too.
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
const countryFilter: DashboardDataFilter = {
  id: "country",
  name: "Country",
  type: "string",
  mode: "values",
  mappings: [{ modelId: MODEL, dimensionId: "country" }],
  defaultValue: null,
};
const versions = [
  { version: 3, createdAt: "2026-12-02T10:00:00.000Z", active: true },
  {
    version: 1,
    createdAt: "2026-11-20T10:00:00.000Z",
    active: false,
    // Version 1's output had an amount the latest one lacks.
    outputs: {
      kept: [
        { id: "team", name: "Team", type: "string" as const, nullable: false },
        {
          id: "amount",
          name: "Amount",
          type: "number" as const,
          nullable: false,
        },
      ],
    },
  },
];
const widget = (
  binding: Partial<TableMeasureWidgetBinding> = {},
): TableMeasureWidget => ({
  type: "measure",
  id: "00000000-0000-4000-8000-000000000020",
  x: 0,
  y: 0,
  w: 6,
  h: 3,
  title: null,
  binding: {
    table: { ref: ORDERS },
    values: [{ op: "sum", fieldId: "amount" }],
    groupBy: [],
    exclusions: [],
    ...binding,
  },
  options: { view: "value", limit: 20 },
});

const actions: StudioAction[] = [];
const input = (
  entry: TableMeasureWidget,
  filters: DashboardDataFilter[] = [],
): TablePickInput => ({
  widget: entry,
  models,
  tables,
  filters,
  dispatch: (action) => actions.push(action),
  workspaceId: "workspace",
  versions,
});

let hook: { unmount(): Promise<void> } | null = null;
async function mount(initial: TablePickInput) {
  const view = await renderHook(useTablePick, initial);
  hook = view;
  return view;
}
beforeEach(() => {
  actions.length = 0;
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

/** The binding of the last widget edit. */
const lastBinding = () => {
  const edit = actions.findLast((action) => action.type === "updateWidget");
  return (edit as { patch: { binding: TableMeasureWidgetBinding } }).patch
    .binding;
};

describe("useTablePick", () => {
  it("a pinned version stays pinned and offers that version's fields (#947)", async () => {
    const view = await mount(
      input(
        widget({
          table: { ref: TEAMS, version: 1 },
          values: [{ op: "count" }],
        }),
      ),
    );
    const pick = view.current();
    expect(pick.pin).toBe("ready");
    expect(pick.unresolved).toBe(false);
    expect(pick.table?.fields.map((field) => field.id)).toEqual([
      "team",
      "amount",
    ]);
    // An edit keeps the pin.
    await view.run(() =>
      pick.update({ values: [{ op: "sum", fieldId: "amount" }] }, ["amount"]),
    );
    expect(lastBinding().table).toEqual({ ref: TEAMS, version: 1 });
  });

  it("a pin that is not listed yet is unresolved: no fields fall back to the latest (#947)", async () => {
    const view = await mount(
      input(
        widget({
          table: { ref: TEAMS, version: 2 },
          values: [{ op: "count" }],
        }),
      ),
    );
    expect(view.current().pin).not.toBe("ready");
    expect(view.current().table).toBeUndefined();
  });

  it("proposed mappings are dispatched with the table (#947)", async () => {
    const view = await mount(
      input(widget({ table: { ref: TEAMS }, values: [{ op: "count" }] }), [
        countryFilter,
      ]),
    );
    await view.run(() => view.current().pickTable(tables[0]!));
    // One action carries both, so one Undo takes both back (#1016).
    expect(actions.map((action) => action.type)).toEqual(["updateWidget"]);
    expect(lastBinding().table).toEqual({ ref: ORDERS });
    expect(actions[0]).toMatchObject({
      type: "updateWidget",
      dataFilters: [
        {
          ...countryFilter,
          mappings: [
            ...countryFilter.mappings,
            { table: ORDERS, fieldId: "country" },
          ],
        },
      ],
    });
  });

  it("a table nothing is proposed for leaves the filters alone", async () => {
    const view = await mount(input(widget(), [countryFilter]));
    await view.run(() => view.current().pickTable(tables[1]!));
    expect(actions.map((action) => action.type)).toEqual(["updateWidget"]);
    expect(actions[0]).not.toHaveProperty("dataFilters");
  });

  it("field types from the answer are recorded: the server's copy carries them and an unrelated edit keeps them (#947)", async () => {
    // The draft as sent, without types; the server's copy after the save,
    // with the type of every field the binding reads.
    const sent = widget();
    const dashboard = (entry: TableMeasureWidget): Dashboard => ({
      id: "00000000-0000-4000-8000-000000000001",
      name: "Overview",
      projectId: null,
      version: 1,
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      archivedAt: null,
      settings: {
        showHeader: true,
        autoAdvance: true,
        defaultSlideSeconds: 20,
        transition: "fade",
        themeBuiltin: "netrics_dark",
        themeId: null,
        accentColor: null,
        logoImageId: null,
      },
      primaryFormat: "16x9",
      slides: [
        {
          id: "00000000-0000-4000-8000-000000000002",
          name: null,
          durationSeconds: null,
          enabled: true,
          background: null,
          logoImageId: null,
          scope: {},
          widgets: [entry as DashboardWidget],
          position: 0,
          layouts: [],
          formatWarnings: [],
        },
      ],
      tiles: [],
    });
    let n = 100;
    const reducer = createStudioReducer(
      () => `00000000-0000-4000-8000-${String(n++).padStart(12, "0")}`,
    );
    const saved = reducer(initialStudioState(dashboard(sent), "en"), {
      type: "saved",
      dashboard: {
        ...dashboard(
          widget({ fieldTypes: { amount: "number", country: "string" } }),
        ),
        version: 2,
      },
    });
    const recorded = saved.draft.slides[0]!.widgets[0] as TableMeasureWidget;
    expect(recorded.binding.fieldTypes).toEqual({
      amount: "number",
      country: "string",
    });
    // The editor on the recorded widget: an unrelated edit keeps them.
    const view = await mount(input(recorded));
    await view.run(() =>
      view.current().update({ groupBy: ["country"] }, [], {
        view: "bar",
        limit: 20,
      }),
    );
    expect(lastBinding().fieldTypes).toEqual({
      amount: "number",
      country: "string",
    });
  });

  it("a retyped field keeps its saved type through unrelated edits, so the server's table_field_changed refusal stays, and loses it only when chosen again (#947)", async () => {
    // Amount changed type on the server: the server refuses the binding
    // with `table_field_changed` for as long as its saved type stays (the
    // editor does not name the field: today it shows the generic message).
    const view = await mount(
      input(widget({ fieldTypes: { amount: "integer", country: "string" } })),
    );
    await view.run(() => view.current().update({ exclusions: [] }));
    expect(lastBinding().fieldTypes).toEqual({
      amount: "integer",
      country: "string",
    });
    // Chosen again: its type goes, the next save records today's.
    await view.run(() =>
      view
        .current()
        .update({ values: [{ op: "avg", fieldId: "amount" }] }, ["amount"]),
    );
    expect(lastBinding().fieldTypes).toEqual({ country: "string" });
  });
});
