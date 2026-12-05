import { describe, expect, it } from "vitest";
import type { DataExpression, DataField } from "./data-expression.js";
import {
  dashboardModelQuery,
  filterMappingDimensions,
  filterMappingSource,
  measurePeriodBinding,
  measureQueryBinding,
  tableMeasureIds,
  tableRefKey,
  TABLE_BINDING_FIELDS_MAX,
  type DashboardDataFilter,
  type TableMeasureWidgetBinding,
} from "./dashboard-data.js";
import { querySemanticModel } from "./data-model.js";
import { aggregateAcceptsField } from "./data-preparation.js";
import {
  tableBindingFieldIds,
  tableBindingFieldTypes,
  tableBindingRefKind,
  tableModelDefinition,
  type BindableTable,
} from "./table-binding.js";

const DATASET = "00000000-0000-4000-8000-0000000000a1";
const PREPARATION = "00000000-0000-4000-8000-0000000000b2";
const field = (
  id: string,
  type: DataField["type"],
  extra: Partial<DataField> = {},
): DataField => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  type,
  nullable: true,
  ...extra,
});
const orders: BindableTable = {
  id: DATASET,
  name: "Orders",
  fields: [
    field("day", "date"),
    field("shipped", "date"),
    field("placed_at", "timestamp"),
    field("country", "string"),
    field("amount", "decimal", {
      unit: "currency",
      currencyField: "currency",
      scale: 2,
    }),
    field("currency", "string"),
    field("items", "integer"),
    field("paid", "boolean"),
    field("raw", "json"),
  ],
  reportingFieldId: "day",
};
const binding = (
  patch: Partial<TableMeasureWidgetBinding> = {},
): TableMeasureWidgetBinding => ({
  table: { ref: DATASET },
  values: [{ op: "sum", fieldId: "items" }],
  groupBy: [],
  exclusions: [],
  ...patch,
});
const rows = [
  {
    day: "2026-12-01",
    shipped: "2026-12-02",
    placed_at: "2026-12-01T10:00:00Z",
    country: "DE",
    amount: "10.50",
    currency: "EUR",
    items: 2,
    paid: true,
    raw: null,
  },
  {
    day: "2026-12-01",
    shipped: null,
    placed_at: "2026-12-01T11:00:00Z",
    country: "FR",
    amount: "4.00",
    currency: "EUR",
    items: 1,
    paid: false,
    raw: null,
  },
  {
    day: "2026-12-02",
    shipped: null,
    placed_at: "2026-12-02T09:00:00Z",
    country: "DE",
    amount: "7.25",
    currency: "EUR",
    items: 3,
    paid: true,
    raw: null,
  },
];
const tables = new Map([
  [DATASET, { fields: orders.fields as DataField[], rows }],
]);

describe("table bindings (#947)", () => {
  it("names table kinds a widget can bind, and refuses the others", () => {
    expect(tableBindingRefKind(DATASET)).toBe("dataset");
    expect(tableBindingRefKind(`prepared:${PREPARATION}:orders`)).toBe(
      "prepared",
    );
    for (const ref of [
      `observation:${DATASET}:${PREPARATION}`,
      `resources:${DATASET}`,
      `prepared:${PREPARATION}`,
      `prepared:not-a-uuid:orders`,
      "orders",
    ])
      expect(tableBindingRefKind(ref)).toBeNull();
    expect(() =>
      tableModelDefinition(
        { ...orders, id: `resources:${DATASET}` },
        binding({ table: { ref: `resources:${DATASET}` } }),
      ),
    ).toThrow("table_binding_source_unsupported");
    expect(() =>
      tableModelDefinition(orders, binding({ table: { ref: PREPARATION } })),
    ).toThrow("table_binding_source_mismatch");
  });

  it("builds a single-table model: positional measures, one dimension per field", () => {
    const built = tableModelDefinition(
      orders,
      binding({
        values: [
          { op: "sum", fieldId: "amount" },
          { op: "count" },
          { op: "distinct_count", fieldId: "country" },
        ],
        groupBy: ["country"],
      }),
    );
    expect(built.measureIds).toEqual(["v1", "v2", "v3"]);
    expect(built.dependencies).toEqual({ prepared: {} });
    expect(built.definition.datasets).toEqual([DATASET]);
    expect(built.definition.relationships).toEqual([]);
    expect(built.definition.measures).toEqual([
      {
        id: "v1",
        name: "Amount",
        kind: "aggregate",
        datasetId: DATASET,
        aggregate: { id: "v1", name: "Amount", op: "sum", fieldId: "amount" },
      },
      {
        id: "v2",
        name: "Orders",
        kind: "aggregate",
        datasetId: DATASET,
        aggregate: { id: "v2", name: "Orders", op: "count" },
      },
      {
        id: "v3",
        name: "Country",
        kind: "aggregate",
        datasetId: DATASET,
        aggregate: {
          id: "v3",
          name: "Country",
          op: "distinct_count",
          fieldId: "country",
        },
      },
    ]);
    // Dimension ids are field ids; JSON fields are no dimension.
    expect(built.definition.dimensions.map((d) => d.id)).toEqual([
      "day",
      "shipped",
      "placed_at",
      "country",
      "amount",
      "currency",
      "items",
      "paid",
    ]);
    // It runs through the semantic query engine as any model does.
    const result = querySemanticModel(built.definition, tables, {
      measureIds: built.measureIds,
      groupBy: ["country"],
    });
    expect(
      result.rows.map((row) => [
        row.dimensions.country,
        row.measures.v1?.value,
        row.measures.v1?.currency,
        row.measures.v2?.value,
        row.measures.v3?.value,
      ]),
    ).toEqual([
      ["DE", "17.75", "EUR", 2, 1],
      ["FR", "4", "EUR", 1, 1],
    ]);
  });

  it("offers exactly the aggregations aggregateAcceptsField allows per field type", () => {
    const ops = [
      "sum",
      "count",
      "distinct_count",
      "avg",
      "min",
      "max",
    ] as const;
    for (const f of orders.fields)
      for (const op of ops) {
        const build = () =>
          tableModelDefinition(
            orders,
            binding({ values: [{ op, fieldId: f.id }] }),
          );
        if (aggregateAcceptsField(op, f.type)) expect(build).not.toThrow();
        else expect(build).toThrow("table_binding_aggregate_unsupported");
      }
    // Sums and averages read numbers only; JSON only counts.
    expect(() =>
      tableModelDefinition(
        orders,
        binding({ values: [{ op: "avg", fieldId: "country" }] }),
      ),
    ).toThrow("table_binding_aggregate_unsupported");
    expect(() =>
      tableModelDefinition(
        orders,
        binding({ values: [{ op: "max", fieldId: "raw" }] }),
      ),
    ).toThrow("table_binding_aggregate_unsupported");
    expect(() =>
      tableModelDefinition(orders, binding({ values: [{ op: "sum" }] })),
    ).toThrow("aggregate_field_required");
    expect(() =>
      tableModelDefinition(
        orders,
        binding({ values: [{ op: "last" as "max", fieldId: "items" }] }),
      ),
    ).toThrow("table_binding_aggregate_unsupported");
    expect(() => tableModelDefinition(orders, binding({ values: [] }))).toThrow(
      "table_binding_values_invalid",
    );
    expect(() =>
      tableModelDefinition(
        orders,
        binding({
          values: Array.from({ length: 11 }, () => ({ op: "count" as const })),
        }),
      ),
    ).toThrow("table_binding_values_invalid");
  });

  it("refuses fields the table does not have", () => {
    expect(() =>
      tableModelDefinition(
        orders,
        binding({ values: [{ op: "sum", fieldId: "gone" }] }),
      ),
    ).toThrow("table_field_not_found");
    expect(() =>
      tableModelDefinition(orders, binding({ groupBy: ["gone"] })),
    ).toThrow("table_field_not_found");
    expect(() =>
      tableModelDefinition(orders, binding({ dateFieldId: "gone" })),
    ).toThrow("table_field_not_found");
  });

  it("makes the date field the reporting date, by default the dataset's reporting field", () => {
    const alignment = (built: ReturnType<typeof tableModelDefinition>) =>
      Object.fromEntries(
        built.definition.dimensions.map((d) => [d.id, d.timeAlignment]),
      );
    expect(alignment(tableModelDefinition(orders, binding()))).toMatchObject({
      day: "reporting_date",
      shipped: "instant",
      placed_at: undefined,
    });
    expect(
      alignment(
        tableModelDefinition(orders, binding({ dateFieldId: "shipped" })),
      ),
    ).toMatchObject({ day: "instant", shipped: "reporting_date" });
    // A timestamp reporting field gives no period; dates stay groupable.
    const stamped = { ...orders, reportingFieldId: "placed_at" };
    expect(
      Object.values(alignment(tableModelDefinition(stamped, binding()))),
    ).not.toContain("reporting_date");
    expect(() =>
      tableModelDefinition(orders, binding({ dateFieldId: "placed_at" })),
    ).toThrow("table_binding_date_field_invalid");
    // The widget's own period reads it, as a model's reporting date.
    const built = tableModelDefinition(orders, binding());
    const query = measureQueryBinding(binding());
    const period = measurePeriodBinding(query, built.definition.dimensions, {
      from: "2026-12-02",
      to: "2026-12-02",
    });
    const result = querySemanticModel(built.definition, tables, {
      measureIds: built.measureIds,
      groupBy: [],
      ...(period.filter ? { filter: period.filter } : {}),
    });
    expect(result.rows[0]?.measures.v1?.value).toBe("3");
    // Every date dimension can be grouped and filtered.
    expect(() =>
      querySemanticModel(built.definition, tables, {
        measureIds: built.measureIds,
        groupBy: ["shipped"],
      }),
    ).not.toThrow();
  });

  it("pins a preparation output's version into its dependencies", () => {
    const ref = `prepared:${PREPARATION}:orders`;
    const prepared = { ...orders, id: ref };
    expect(
      tableModelDefinition(prepared, binding({ table: { ref, version: 4 } }))
        .dependencies,
    ).toEqual({ prepared: { [PREPARATION]: 4 } });
    expect(
      tableModelDefinition(prepared, binding({ table: { ref } })).dependencies,
    ).toEqual({ prepared: {} });
    expect(() =>
      tableModelDefinition(
        orders,
        binding({ table: { ref: DATASET, version: 2 } }),
      ),
    ).toThrow("table_binding_version_unsupported");
    expect(() =>
      tableModelDefinition(prepared, binding({ table: { ref, version: 0 } })),
    ).toThrow("table_binding_version_invalid");
  });

  it("records the field types it reads and refuses a field that changed", () => {
    const saved = binding({
      values: [{ op: "sum", fieldId: "amount" }, { op: "count" }],
      groupBy: ["country"],
      filter: {
        kind: "call",
        fn: "eq",
        args: [
          { kind: "field", fieldId: "paid" },
          { kind: "literal", type: "boolean", value: true },
        ],
      },
    });
    expect(tableBindingFieldIds(saved)).toEqual(["amount", "country", "paid"]);
    const fieldTypes = tableBindingFieldTypes(orders, saved);
    // The amount's currency field too: its sum is read per currency.
    expect(fieldTypes).toEqual({
      amount: "decimal",
      country: "string",
      paid: "boolean",
      currency: "string",
    });
    expect(() =>
      tableBindingFieldTypes(orders, { ...saved, groupBy: ["gone"] }),
    ).toThrow("table_field_not_found");
    const stored = { ...saved, fieldTypes };
    expect(() => tableModelDefinition(orders, stored)).not.toThrow();
    const retyped = {
      ...orders,
      fields: orders.fields.map((f) =>
        f.id === "amount" ? { ...f, type: "string" as const } : f,
      ),
    };
    expect(() => tableModelDefinition(retyped, stored)).toThrow(
      "table_field_changed",
    );
    const removed = {
      ...orders,
      fields: orders.fields.filter((f) => f.id !== "country"),
    };
    expect(() => tableModelDefinition(removed, stored)).toThrow(
      "table_field_changed",
    );
  });

  it("applies shared filters through table mappings", () => {
    const filters: DashboardDataFilter[] = [
      {
        id: "country",
        name: "Country",
        type: "string",
        mode: "values",
        mappings: [
          {
            modelId: "00000000-0000-4000-8000-0000000000c3",
            dimensionId: "territory",
          },
          { table: DATASET, fieldId: "country" },
        ],
        defaultValue: { kind: "values", values: ["FR"] },
      },
    ];
    const query = measureQueryBinding(binding());
    expect(query).toEqual({
      table: { ref: DATASET },
      measureIds: ["v1"],
      groupBy: [],
      exclusions: [],
    });
    expect(filterMappingDimensions(filters[0]!, query)).toEqual(["country"]);
    const built = tableModelDefinition(orders, binding());
    const result = querySemanticModel(
      built.definition,
      tables,
      dashboardModelQuery(filters, {}, query),
    );
    expect(result.rows[0]?.measures.v1?.value).toBe("1");
    // Another table's mapping does not apply: the filter needs an exclusion.
    expect(() =>
      dashboardModelQuery(
        filters,
        {},
        measureQueryBinding(
          binding({ table: { ref: `prepared:${PREPARATION}:orders` } }),
        ),
      ),
    ).toThrow("dashboard_filter_not_applicable");
    expect(tableMeasureIds([{}, {}])).toEqual(["v1", "v2"]);
  });

  it("records the reporting field a period reads, and fails when it changes (review of #1001)", () => {
    const saved = binding();
    // Without a period the reporting field is not read.
    expect(tableBindingFieldTypes(orders, saved)).toEqual({ items: "integer" });
    const fieldTypes = tableBindingFieldTypes(orders, saved, { period: true });
    expect(fieldTypes).toEqual({ items: "integer", day: "date" });
    // A binding naming its date field records that one.
    expect(
      tableBindingFieldTypes(orders, binding({ dateFieldId: "shipped" }), {
        period: true,
      }),
    ).toEqual({ items: "integer", shipped: "date" });
    const stored = { ...saved, fieldTypes };
    for (const changed of [
      orders.fields.map((f) =>
        f.id === "day" ? { ...f, type: "timestamp" as const } : f,
      ),
      orders.fields.filter((f) => f.id !== "day"),
    ])
      expect(() =>
        tableModelDefinition({ ...orders, fields: changed }, stored),
      ).toThrow("table_field_changed");
  });

  it("records the currency field of every amount it aggregates (review of #1001)", () => {
    const saved = binding({ values: [{ op: "max", fieldId: "amount" }] });
    const fieldTypes = tableBindingFieldTypes(orders, saved);
    expect(fieldTypes).toEqual({ amount: "decimal", currency: "string" });
    const retyped = orders.fields.map((f) =>
      f.id === "currency" ? { ...f, type: "integer" as const } : f,
    );
    expect(() =>
      tableModelDefinition(
        { ...orders, fields: retyped },
        { ...saved, fieldTypes },
      ),
    ).toThrow("table_field_changed");
  });

  it("reads at most TABLE_BINDING_FIELDS_MAX distinct fields (review of #1001)", () => {
    const wide: BindableTable = {
      id: DATASET,
      name: "Wide",
      fields: Array.from({ length: 101 }, (_, index) =>
        field(`f${index}`, "integer"),
      ),
    };
    const reading = (count: number) =>
      binding({
        values: [{ op: "count" }],
        // Groups of 20 fields (a call's most arguments), within the
        // expression node limit.
        filter: {
          kind: "call",
          fn: "coalesce",
          args: Array.from({ length: Math.ceil(count / 20) }, (_, group) => ({
            kind: "call",
            fn: "coalesce",
            args: wide.fields
              .slice(group * 20, Math.min(count, group * 20 + 20))
              .map((f): DataExpression => ({ kind: "field", fieldId: f.id })),
          })),
        },
      });
    expect(
      Object.keys(
        tableBindingFieldTypes(wide, reading(TABLE_BINDING_FIELDS_MAX)),
      ),
    ).toHaveLength(TABLE_BINDING_FIELDS_MAX);
    expect(() => tableBindingFieldTypes(wide, reading(101))).toThrow(
      "table_binding_fields_invalid",
    );
  });

  it("filters on an amount over populated rows (review 2 of #1001)", () => {
    const filtered = binding({
      values: [{ op: "sum", fieldId: "items" }],
      filter: {
        kind: "call",
        fn: "not",
        args: [
          {
            kind: "call",
            fn: "is_null",
            args: [{ kind: "field", fieldId: "amount" }],
          },
        ],
      },
    });
    const built = tableModelDefinition(orders, filtered);
    const result = querySemanticModel(built.definition, tables, {
      measureIds: built.measureIds,
      groupBy: [],
      filter: filtered.filter!,
    });
    // Every order has an amount: 2 + 1 + 3 items.
    expect(result.rows[0]?.measures.v1?.value).toBe("6");
    // The amount's currency is a field the binding reads.
    expect(tableBindingFieldTypes(orders, filtered)).toEqual({
      items: "integer",
      amount: "decimal",
      currency: "string",
    });
  });

  it("records no currency for a count of an amount (review 2 of #1001)", () => {
    for (const op of ["count", "distinct_count"] as const)
      expect(
        tableBindingFieldTypes(
          orders,
          binding({ values: [{ op, fieldId: "amount" }] }),
        ),
      ).toEqual({ amount: "decimal" });
    // Grouped by the amount, its currency is read again.
    expect(
      tableBindingFieldTypes(
        orders,
        binding({
          values: [{ op: "count", fieldId: "amount" }],
          groupBy: ["amount"],
        }),
      ),
    ).toEqual({ amount: "decimal", currency: "string" });
  });

  it("matches table refs by one key: the UUID in any case, the output as written (review 2 of #1001)", () => {
    const upper = DATASET.toUpperCase();
    expect(tableRefKey(upper)).toBe(DATASET);
    expect(tableRefKey(`prepared:${PREPARATION.toUpperCase()}:Kept`)).toBe(
      `prepared:${PREPARATION}:Kept`,
    );
    const filter = { mappings: [{ table: upper, fieldId: "country" }] };
    expect(
      filterMappingDimensions(filter, { table: { ref: DATASET } }),
    ).toEqual(["country"]);
    expect(filterMappingSource({ table: upper, fieldId: "country" })).toBe(
      filterMappingSource({ table: DATASET, fieldId: "x" }),
    );
    // Another output name is another table.
    expect(
      filterMappingDimensions(
        { mappings: [{ table: `prepared:${PREPARATION}:Kept`, fieldId: "c" }] },
        { table: { ref: `prepared:${PREPARATION}:kept` } },
      ),
    ).toEqual([]);
  });
});

describe("amounts read with their currency (review 3 of #1001)", () => {
  const SALES = "00000000-0000-4000-8000-0000000000d4";
  const money = (id: string, currencyField: string): DataField => ({
    ...field(id, "decimal", { unit: "currency", currencyField, scale: 2 }),
  });
  const sales = {
    fields: [
      money("price", "price_currency"),
      money("fee", "fee_currency"),
      field("price_currency", "string"),
      field("fee_currency", "string"),
      field("units", "integer"),
    ],
    rows: [
      {
        price: "10.00",
        fee: "10.00",
        price_currency: "EUR",
        fee_currency: "USD",
        units: 1,
      },
      {
        price: "10.00",
        fee: "2.00",
        price_currency: "USD",
        fee_currency: "USD",
        units: 2,
      },
      {
        price: "10.00",
        fee: "1.00",
        price_currency: "EUR",
        fee_currency: "EUR",
        units: 4,
      },
    ],
  };
  // A model as models are written today: two amounts, no currency
  // dimension.
  const model = {
    version: 1 as const,
    datasets: [SALES],
    relationships: [],
    dimensions: ["price", "fee"].map((id) => ({
      id,
      name: id,
      datasetId: SALES,
      fieldId: id,
    })),
    measures: [
      {
        id: "units",
        name: "Units",
        kind: "aggregate" as const,
        datasetId: SALES,
        aggregate: {
          id: "units",
          name: "Units",
          op: "sum" as const,
          fieldId: "units",
        },
      },
    ],
  };
  const tables = new Map([[SALES, sales]]);

  it("still refuses to compare amounts of two currency columns", () => {
    expect(() =>
      querySemanticModel(model, tables, {
        measureIds: ["units"],
        groupBy: [],
        filter: {
          kind: "call",
          fn: "eq",
          args: [
            { kind: "field", fieldId: "price" },
            { kind: "field", fieldId: "fee" },
          ],
        },
      }),
    ).toThrow(/expression_units_incompatible|data_currency_invalid/);
  });

  it("filters an amount over populated rows, with each row's currency", () => {
    const result = querySemanticModel(model, tables, {
      measureIds: ["units"],
      groupBy: [],
      filter: {
        kind: "call",
        fn: "not",
        args: [
          {
            kind: "call",
            fn: "is_null",
            args: [{ kind: "field", fieldId: "price" }],
          },
        ],
      },
    });
    expect(result.rows[0]?.measures.units?.value).toBe("7");
  });

  it("groups by an amount as before: by its value alone (review 4 of #1001)", () => {
    const result = querySemanticModel(model, tables, {
      measureIds: ["units"],
      groupBy: ["price"],
    });
    expect(
      result.rows.map((row) => [
        row.dimensions,
        row.dimensionLabels?.price,
        row.measures.units?.value,
      ]),
    ).toEqual([[{ price: "10.00" }, undefined, "7"]]);
  });
});

describe("the table as loaded names the definition (review 3 of #1001)", () => {
  it("accepts a ref in another case and pins the loaded id", () => {
    const ref = `prepared:${PREPARATION}:orders`;
    const built = tableModelDefinition(
      { ...orders, id: ref },
      binding({
        table: {
          ref: `prepared:${PREPARATION.toUpperCase()}:orders`,
          version: 2,
        },
      }),
    );
    expect(built.definition.datasets).toEqual([ref]);
    expect(built.dependencies).toEqual({ prepared: { [PREPARATION]: 2 } });
    expect(
      new Set(built.definition.dimensions.map((d) => d.datasetId)),
    ).toEqual(new Set([ref]));
    // Another output name is another table.
    expect(() =>
      tableModelDefinition(
        { ...orders, id: ref },
        binding({ table: { ref: `prepared:${PREPARATION}:Orders` } }),
      ),
    ).toThrow("table_binding_source_mismatch");
  });
});
