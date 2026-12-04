import { describe, expect, it } from "vitest";
import type { PublishedModelCatalog } from "@netrics/contracts";
import type {
  DashboardDataFilter,
  TableMeasureWidgetBinding,
} from "@netrics/domain";
import { newWidget } from "./studio-new-widget";
import {
  bindableTables,
  defaultTableValue,
  optionsWithoutValue,
  proposeTableMappings,
  tableCatalogModel,
  tableValueOps,
  tableValuesForView,
  tableWidgetPatch,
  withFieldTypesAfterEdit,
  type BindableTable,
} from "./studio-tables";

const DATASET = "00000000-0000-4000-8000-0000000000aa";
const orders: BindableTable = {
  id: DATASET,
  name: "Orders",
  kind: "manual",
  fields: [
    { id: "id", name: "ID", type: "string", nullable: false },
    { id: "amount", name: "Amount", type: "number", nullable: false },
    { id: "ordered_on", name: "Ordered on", type: "date", nullable: false },
    { id: "placed_at", name: "Placed", type: "timestamp", nullable: true },
    { id: "country", name: "Country", type: "string", nullable: true },
    { id: "raw", name: "Raw", type: "json", nullable: true },
  ],
  generationId: null,
  rowCount: 4,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
};
const models: PublishedModelCatalog["models"] = [
  {
    modelId: "00000000-0000-4000-8000-000000000010",
    modelName: "Sales",
    measures: [{ id: "revenue", name: "Revenue" }],
    dimensions: [
      {
        id: "land",
        name: "Land",
        type: "string",
        datasetId: DATASET.toUpperCase(),
        fieldId: "country",
      },
      // Same dataset, another type than the filter's: never proposed.
      {
        id: "day",
        name: "Day",
        type: "date",
        datasetId: DATASET,
        fieldId: "ordered_on",
      },
      // Another dataset with the same field id: no exact match.
      {
        id: "other",
        name: "Other",
        type: "string",
        datasetId: "00000000-0000-4000-8000-0000000000bb",
        fieldId: "country",
      },
    ],
  },
];
const filter = (
  mappings: DashboardDataFilter["mappings"],
  type: DashboardDataFilter["type"] = "string",
): DashboardDataFilter => ({
  id: "country",
  name: "Country",
  type,
  mode: "values",
  mappings,
  defaultValue: null,
});

describe("tables a widget binds (#947)", () => {
  it("lists datasets, manual tables and preparation outputs only", () => {
    const of = (kind: BindableTable["kind"] | "observations" | "resources") =>
      ({ ...orders, id: kind, kind }) as never;
    expect(
      bindableTables([
        of("source"),
        of("manual"),
        of("prepared"),
        of("observations"),
        of("resources"),
      ]).map((table) => table.kind),
    ).toEqual(["source", "manual", "prepared"]);
  });

  it("offers the aggregations a field's type allows", () => {
    expect(tableValueOps(undefined)).toEqual(["count"]);
    expect(tableValueOps("number")).toEqual([
      "sum",
      "avg",
      "min",
      "max",
      "count",
      "distinct_count",
    ]);
    // Dates and text have a smallest and largest value, but no sum.
    expect(tableValueOps("date")).toEqual([
      "min",
      "max",
      "count",
      "distinct_count",
    ]);
    expect(tableValueOps("string")).toEqual([
      "min",
      "max",
      "count",
      "distinct_count",
    ]);
    expect(tableValueOps("json")).toEqual(["count"]);
  });

  it("starts with the sum of the first number, else a row count", () => {
    expect(defaultTableValue(orders)).toEqual({ op: "sum", fieldId: "amount" });
    expect(
      defaultTableValue({
        fields: orders.fields.filter((field) => field.type !== "number"),
      }),
    ).toEqual({ op: "count" });
  });

  it("reads the table as a model: values by position, fields but JSON", () => {
    const model = tableCatalogModel(orders, {
      values: [{ op: "sum", fieldId: "amount" }, { op: "count" }],
    });
    expect(model.measures).toEqual([
      { id: "v1", name: "Amount" },
      { id: "v2", name: "Orders" },
    ]);
    expect(model.dimensions.map((dimension) => dimension.id)).toEqual([
      "id",
      "amount",
      "ordered_on",
      "placed_at",
      "country",
    ]);
  });
});

describe("shared filter proposals (ADR 0032 §4)", () => {
  it("maps a filter where its model dimension reads the same field", () => {
    const [proposed] = proposeTableMappings(
      [filter([{ modelId: models[0]!.modelId, dimensionId: "land" }])],
      orders,
      models,
    );
    expect(proposed!.mappings).toEqual([
      { modelId: models[0]!.modelId, dimensionId: "land" },
      { table: DATASET, fieldId: "country" },
    ]);
  });

  it("proposes nothing without an exact dataset, field and type match", () => {
    const unmatched = [
      filter([{ modelId: models[0]!.modelId, dimensionId: "other" }]),
      // The date dimension is no string.
      filter([{ modelId: models[0]!.modelId, dimensionId: "day" }]),
      filter([]),
    ];
    const proposed = proposeTableMappings(unmatched, orders, models);
    proposed.forEach((entry, index) => expect(entry).toBe(unmatched[index]));
  });

  it("keeps a filter that maps the table already", () => {
    const mapped = filter([
      { modelId: models[0]!.modelId, dimensionId: "land" },
      { table: DATASET.toUpperCase(), fieldId: "id" },
    ]);
    expect(proposeTableMappings([mapped], orders, models)[0]).toBe(mapped);
  });

  it("a new widget without models binds a table with the proposals", () => {
    const filters = [
      filter([{ modelId: models[0]!.modelId, dimensionId: "land" }]),
    ];
    const made = newWidget("measure", {
      models: models.map((model) => ({ ...model, measures: [] })),
      tables: [
        { ...orders, id: "prepared:big:out", rowLimitExceeded: true },
        orders,
      ],
      filters,
      metrics: [],
      imageIds: [],
      locale: "en",
    });
    expect(made).toMatchObject({
      widget: {
        type: "measure",
        binding: {
          table: { ref: DATASET },
          values: [{ op: "sum", fieldId: "amount" }],
          groupBy: [],
          exclusions: [],
        },
        options: { view: "value" },
      },
      filters: [
        {
          mappings: [
            { modelId: models[0]!.modelId, dimensionId: "land" },
            { table: DATASET, fieldId: "country" },
          ],
        },
      ],
    });
    // Nothing to bind: the reason names both.
    expect(
      newWidget("measure", {
        models: [],
        tables: [{ ...orders, rowLimitExceeded: true }],
        metrics: [],
        imageIds: [],
        locale: "de",
      }),
    ).toEqual({
      reason:
        "Veröffentliche zuerst ein Modell oder lege eine Tabelle unter Daten & Kennzahlen an.",
    });
  });
});

describe("re-authoring a table binding (ADR 0032 §3)", () => {
  const saved: TableMeasureWidgetBinding = {
    table: { ref: DATASET },
    values: [{ op: "sum", fieldId: "amount" }],
    groupBy: ["country"],
    exclusions: [],
    fieldTypes: { amount: "number", country: "string" },
  };

  it("keeps the saved types of fields an edit leaves alone", () => {
    expect(
      withFieldTypesAfterEdit(saved, { ...saved, groupByGrain: {} }).fieldTypes,
    ).toEqual({ amount: "number", country: "string" });
  });

  it("drops the type of a field chosen again or no longer read", () => {
    // Choosing Amount again records its type as the table has it now.
    expect(
      withFieldTypesAfterEdit(saved, saved, ["amount"]).fieldTypes,
    ).toEqual({ country: "string" });
    // Ungrouped, Country is no longer read: its old type cannot block.
    expect(
      withFieldTypesAfterEdit(saved, { ...saved, groupBy: [] }).fieldTypes,
    ).toEqual({ amount: "number" });
    expect(
      withFieldTypesAfterEdit(saved, { ...saved, groupBy: [] }, ["amount"]),
    ).not.toHaveProperty("fieldTypes");
  });

  it("an edit through the fields keeps grains and options consistent", () => {
    const patch = tableWidgetPatch(
      {
        binding: saved,
        options: {
          view: "table",
          limit: 20,
          labels: { v1: "Total", country: "Land" },
        },
      },
      { ...saved, groupBy: ["placed_at"] },
      orders,
      [],
      ["placed_at"],
    );
    // A newly grouped timestamp starts per day (#853).
    expect(patch.binding.groupByGrain).toEqual({ placed_at: "day" });
    expect(patch.binding.fieldTypes).toEqual({ amount: "number" });
    // The label of the field no longer shown goes with it.
    expect(patch.options.labels).toEqual({ v1: "Total" });
  });

  it("moves labels and order along when a value is removed", () => {
    expect(
      optionsWithoutValue(
        {
          view: "table",
          limit: 20,
          labels: { v1: "A", v2: "B", v3: "C", country: "Land" },
          order: { measureId: "v3", direction: "desc" },
        },
        1,
        3,
      ),
    ).toEqual({
      view: "table",
      limit: 20,
      labels: { v1: "A", v2: "C", country: "Land" },
      order: { measureId: "v2", direction: "desc" },
    });
    expect(
      optionsWithoutValue(
        {
          view: "table",
          limit: 20,
          order: { measureId: "v2", direction: "asc" },
        },
        1,
        2,
      ),
    ).toEqual({ view: "table", limit: 20 });
  });

  it("shows every value in a table, the first elsewhere", () => {
    const values = [
      { op: "count" as const },
      { op: "sum" as const, fieldId: "amount" },
    ];
    expect(tableValuesForView("table", values)).toEqual(values);
    expect(tableValuesForView("bar", values)).toEqual([values[0]]);
    expect(tableValuesForView("value", values)).toEqual([values[0]]);
  });
});
