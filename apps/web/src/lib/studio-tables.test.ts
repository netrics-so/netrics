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
  defaultTableOp,
  optionsWithoutValue,
  proposeTableMappings,
  tableCatalogModel,
  tableValueOps,
  tableValuesForView,
  documentFilterTables,
  optionsForTable,
  tableAtVersion,
  tableFormulaRefs,
  tableGroupByForView,
  tableOffersLine,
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
    {
      id: "price",
      name: "Price",
      type: "decimal",
      nullable: true,
      currencyField: "currency",
    },
    { id: "currency", name: "Currency", type: "string", nullable: true },
  ],
  reportingFieldId: "ordered_on",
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
        fields: orders.fields.filter(
          (field) => field.type !== "number" && field.type !== "decimal",
        ),
      }),
    ).toEqual({ op: "count" });
  });

  it("reads the table as a model: values by position, fields but JSON", () => {
    const model = tableCatalogModel(orders, {
      values: [{ op: "sum", fieldId: "amount" }, { op: "count" }],
    });
    expect(model.measures).toEqual([
      { id: "v1", name: "Amount", type: "number" },
      // A row count reads as a count (#959).
      {
        id: "v2",
        name: "Orders",
        type: "integer",
        format: { kind: "count" },
      },
    ]);
    expect(model.dimensions.map((dimension) => dimension.id)).toEqual([
      "id",
      "amount",
      "ordered_on",
      "placed_at",
      "country",
      "price",
      "currency",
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

  const edit = (
    next: Partial<TableMeasureWidgetBinding>,
    touched: string[] = [],
    from: { binding?: TableMeasureWidgetBinding; period?: "this_month" } = {},
    period: "this_month" | null = from.period ?? null,
  ) =>
    withFieldTypesAfterEdit(
      {
        binding: from.binding ?? saved,
        options: from.period ? { period: from.period } : {},
      },
      {
        binding: { ...(from.binding ?? saved), ...next },
        options: period ? { period } : {},
      },
      touched,
      orders,
    ).fieldTypes;

  it("keeps the saved types of fields an edit leaves alone", () => {
    expect(edit({ groupByGrain: {} })).toEqual({
      amount: "number",
      country: "string",
    });
  });

  it("drops the type of a field chosen again or no longer read", () => {
    // Choosing Amount again records its type as the table has it now.
    expect(edit({}, ["amount"])).toEqual({ country: "string" });
    // Ungrouped, Country is no longer read: its old type cannot block.
    expect(edit({ groupBy: [] })).toEqual({ amount: "number" });
    expect(edit({ groupBy: [] }, ["amount"])).toBeUndefined();
  });

  it("keeps the type of a field still read when another slot leaves it (#947 review)", () => {
    // Amount is summed and grouped; the value moves to a row count: the
    // grouping still reads Amount, whose saved type stays.
    const both: TableMeasureWidgetBinding = {
      ...saved,
      groupBy: ["amount"],
      fieldTypes: { amount: "number" },
    };
    expect(edit({ values: [{ op: "count" }] }, [], { binding: both })).toEqual({
      amount: "number",
    });
  });

  it("drops an amount's currency with the value that read it, not otherwise (#947 review)", () => {
    const priced: TableMeasureWidgetBinding = {
      ...saved,
      values: [{ op: "sum", fieldId: "price" }],
      fieldTypes: { price: "decimal", currency: "string", country: "string" },
    };
    // An unrelated edit keeps the implied currency.
    expect(edit({ groupByGrain: {} }, [], { binding: priced })).toEqual({
      price: "decimal",
      currency: "string",
      country: "string",
    });
    // Summing Amount instead: Price and its currency are no longer read.
    expect(
      edit({ values: [{ op: "sum", fieldId: "amount" }] }, ["amount"], {
        binding: priced,
      }),
    ).toEqual({ country: "string" });
    // Choosing Price again re-records its currency as well.
    expect(edit({}, ["price"], { binding: priced })).toEqual({
      country: "string",
    });
  });

  it("drops the period's implied date with the period or date, not otherwise (#947 review)", () => {
    const dated: TableMeasureWidgetBinding = {
      ...saved,
      fieldTypes: { ...saved.fieldTypes, ordered_on: "date" },
    };
    const withPeriod = { binding: dated, period: "this_month" as const };
    // The reporting date a period reads stays on an unrelated edit.
    expect(edit({ groupByGrain: {} }, [], withPeriod)).toHaveProperty(
      "ordered_on",
    );
    // Without the period the date is no longer read.
    expect(edit({}, [], withPeriod, null)).not.toHaveProperty("ordered_on");
    // Another date for the period: the reporting date goes.
    expect(
      edit({ dateFieldId: "placed_at" }, ["placed_at"], withPeriod),
    ).not.toHaveProperty("ordered_on");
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

  it("starts a percent column with its average, by its unit too (review of #1019)", () => {
    expect(defaultTableOp({ type: "decimal", unit: "percent" })).toBe("avg");
    expect(
      defaultTableOp({
        type: "number",
        format: { kind: "percent", base: "ratio" },
      }),
    ).toBe("avg");
    expect(defaultTableOp({ type: "decimal", unit: "EUR_minor" })).toBe("sum");
  });

  it("moves a value's own format along when a value is removed (#959)", () => {
    expect(
      optionsWithoutValue(
        {
          view: "table",
          limit: 20,
          formats: {
            v1: { kind: "count" },
            v2: { kind: "percent", base: "ratio" },
            v3: { kind: "currency", currency: "EUR" },
          },
        },
        1,
        3,
      ),
    ).toEqual({
      view: "table",
      limit: 20,
      formats: {
        v1: { kind: "count" },
        v2: { kind: "currency", currency: "EUR" },
      },
    });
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

describe("review of #1014", () => {
  it("rebinding to a table clears the own period with its window and zone", () => {
    expect(
      optionsForTable({
        view: "table",
        limit: 20,
        period: "today",
        periodWindow: "previous",
        periodTimeZone: "UTC",
        labels: { revenue: "Revenue" },
        order: { measureId: "revenue", direction: "desc" },
      }),
    ).toEqual({ view: "value", limit: 20 });
  });

  it("reads a pinned version's own output fields", () => {
    const number = (id: string) => ({
      id,
      name: id,
      type: "number" as const,
      nullable: false,
    });
    const prepared = {
      id: "prepared:00000000-0000-4000-8000-0000000000dd:kept",
      fields: [number("total")],
    };
    expect(
      tableAtVersion(prepared, { outputs: { kept: [number("amount")] } })
        .fields,
    ).toEqual([number("amount")]);
    // Not loaded yet: the table as listed. An output the version lacks: none.
    expect(tableAtVersion(prepared, undefined)).toBe(prepared);
    expect(tableAtVersion(prepared, { outputs: {} }).fields).toEqual([]);
  });

  it("lets the row filter name only fields it can query", () => {
    expect(tableFormulaRefs(orders.fields).map((ref) => ref.id)).not.toContain(
      "raw",
    );
  });

  it("lists tables a saved mapping names, also ones the catalogue lacks", () => {
    const gone = "prepared:00000000-0000-4000-8000-0000000000ee:out";
    const listed = documentFilterTables([orders], new Set(), [
      filter([
        { table: DATASET.toUpperCase(), fieldId: "country" },
        { table: gone, fieldId: "team" },
      ]),
    ]);
    expect(listed.map((table) => table.id)).toEqual([DATASET, gone]);
    expect(listed[1]).toEqual({ id: gone, name: gone, fields: [] });
  });
});

describe("review 2 of #1014", () => {
  it("a line chart keeps a date it groups by, else takes the first date", () => {
    expect(
      tableGroupByForView("line", ["country", "placed_at"], orders),
    ).toEqual(["placed_at"]);
    // Grouped by text only: the table's first date or timestamp.
    expect(tableGroupByForView("line", ["country"], orders)).toEqual([
      "ordered_on",
    ]);
    const undated = {
      fields: orders.fields.filter(
        (field) => field.type !== "date" && field.type !== "timestamp",
      ),
    };
    expect(tableGroupByForView("line", ["country"], undated)).toEqual([]);
    expect(tableOffersLine(undated)).toBe(false);
    expect(tableOffersLine(orders)).toBe(true);
    // Other views as before.
    expect(tableGroupByForView("bar", ["country", "id"], orders)).toEqual([
      "country",
    ]);
    expect(tableGroupByForView("table", [], orders)).toEqual(["id"]);
  });
});
