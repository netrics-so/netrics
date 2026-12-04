import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  dashboardDataFilterSchema,
  dashboardDataResponseSchema,
  dashboardMeasurePreviewSchema,
  itemsWidgetBindingSchema,
  itemsWidgetDataSchema,
  itemsWidgetOptionsSchema,
  measureWidgetBindingSchema,
  stateWidgetOptionsSchema,
  tableMeasureWidgetBindingSchema,
} from "./dashboard-data.js";

const binding = {
  modelId: "00000000-0000-4000-8000-000000000001",
  measureIds: ["downloads"],
  groupBy: ["country"],
};

describe("measure widget interaction contract", () => {
  it("keeps older bindings without an interaction valid", () => {
    const parsed = measureWidgetBindingSchema.parse(binding);
    expect(parsed).toEqual({ ...binding, exclusions: [] });
    expect("interaction" in parsed).toBe(false);
  });
  it("accepts one declared filter and nothing else", () => {
    expect(
      measureWidgetBindingSchema.parse({
        ...binding,
        interaction: { filterId: "country" },
      }).interaction,
    ).toEqual({ filterId: "country" });
    for (const interaction of [
      { filterId: "" },
      { filterId: "country", dimensionId: "country" },
      { filterId: "country; drop" },
      "country",
    ])
      expect(
        measureWidgetBindingSchema.safeParse({ ...binding, interaction })
          .success,
      ).toBe(false);
  });
});

describe("latest items widget contract (#810)", () => {
  const itemsBinding = {
    modelId: "00000000-0000-4000-8000-000000000001",
    imageDimensionId: "photo",
    titleDimensionId: "title",
    timeDimensionId: "taken_at",
  };
  it("defaults items options to a 6-item grid", () =>
    expect(itemsWidgetOptionsSchema.parse({})).toEqual({
      layout: "grid",
      count: 6,
      rotateSeconds: 8,
      imageFit: "cover",
      showTime: true,
    }));
  it("refuses count 51 and unknown binding keys", () => {
    expect(itemsWidgetOptionsSchema.safeParse({ count: 50 }).success).toBe(
      true,
    );
    expect(itemsWidgetOptionsSchema.safeParse({ count: 51 }).success).toBe(
      false,
    );
    expect(itemsWidgetOptionsSchema.safeParse({ count: 0 }).success).toBe(
      false,
    );
    expect(itemsWidgetBindingSchema.parse(itemsBinding)).toEqual({
      ...itemsBinding,
      exclusions: [],
    });
    expect(
      itemsWidgetBindingSchema.safeParse({ ...itemsBinding, url: "x" }).success,
    ).toBe(false);
  });
  it("keeps older data responses and previews valid without items", () => {
    expect(
      dashboardDataResponseSchema.parse({ widgets: [], values: {} }).items,
    ).toEqual([]);
    expect(
      dashboardMeasurePreviewSchema.parse({ filters: [], widgets: [] }).items,
    ).toEqual([]);
  });
  it("carries an image reference, never more than the newest 50", () => {
    const item = {
      title: "a",
      subtitle: null,
      time: "2026-11-05",
      image: {
        id: "00000000-0000-4000-8000-000000000002",
        sha256: "a".repeat(64),
        width: 10,
        height: 10,
      },
    };
    const data = {
      widgetId: "00000000-0000-4000-8000-000000000003",
      status: "ok",
      items: [item],
      error: null,
      exclusions: [],
    };
    expect(itemsWidgetDataSchema.parse(data).items[0]!.image!.width).toBe(10);
    expect(
      itemsWidgetDataSchema.safeParse({
        ...data,
        items: Array.from({ length: 51 }, () => item),
      }).success,
    ).toBe(false);
  });
});

describe("state widget options (#900)", () => {
  it("keeps the single form's item exactly as written", () => {
    expect(stateWidgetOptionsSchema.parse({ item: " web " }).item).toBe(
      " web ",
    );
    expect(stateWidgetOptionsSchema.safeParse({ item: "   " }).success).toBe(
      false,
    );
    expect(stateWidgetOptionsSchema.parse({}).item).toBeNull();
  });
});

describe("table-bound measure widget contract (#947)", () => {
  const table = {
    table: { ref: "00000000-0000-4000-8000-0000000000a1" },
    values: [{ op: "sum", fieldId: "amount" }, { op: "count" }],
    groupBy: ["country"],
  };
  it("accepts a table binding next to model bindings", () => {
    expect(measureWidgetBindingSchema.parse(table)).toEqual({
      ...table,
      exclusions: [],
    });
    const pinned = {
      ...table,
      table: {
        ref: "prepared:00000000-0000-4000-8000-0000000000b2:out",
        version: 3,
      },
      dateFieldId: "day",
      groupByGrain: { day: "week" },
      fieldTypes: { amount: "decimal", country: "string" },
    };
    expect(measureWidgetBindingSchema.parse(pinned)).toEqual({
      ...pinned,
      exclusions: [],
    });
    // Model bindings parse unchanged.
    expect(measureWidgetBindingSchema.parse(binding)).toEqual({
      ...binding,
      exclusions: [],
    });
  });
  it("refuses incomplete or mixed table bindings", () => {
    for (const invalid of [
      { ...table, values: [] },
      {
        ...table,
        values: Array.from({ length: 11 }, () => ({ op: "count" })),
      },
      { ...table, values: [{ op: "sum" }] },
      { ...table, values: [{ op: "last", fieldId: "amount" }] },
      { ...table, values: [{ op: "count", fieldId: "amount", extra: 1 }] },
      { ...table, groupBy: ["a", "b", "c", "d"] },
      { ...table, table: { ref: "" } },
      { ...table, table: { ref: "x", version: 0 } },
      { ...table, modelId: binding.modelId },
      { ...table, measureIds: ["v1"] },
      { ...table, fieldTypes: { amount: "money" } },
    ])
      expect(measureWidgetBindingSchema.safeParse(invalid).success).toBe(false);
  });
  it("records as many field types as a table can have (review of #1001)", () => {
    const types = (count: number) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, index) => [`f${index}`, "integer"]),
      );
    expect(
      measureWidgetBindingSchema.safeParse({ ...table, fieldTypes: types(100) })
        .success,
    ).toBe(true);
    expect(
      measureWidgetBindingSchema.safeParse({ ...table, fieldTypes: types(101) })
        .success,
    ).toBe(false);
  });
  it("says in its JSON schema how many field types it records (review 2 of #1001)", () => {
    const schema = z.toJSONSchema(tableMeasureWidgetBindingSchema, {
      io: "input",
    }) as unknown as {
      properties: { fieldTypes: { maxProperties?: number } };
    };
    expect(schema.properties.fieldTypes.maxProperties).toBe(100);
  });
  it("says in its JSON schema that only a count may omit its field (review of #1001)", () => {
    const schema = z.toJSONSchema(tableMeasureWidgetBindingSchema, {
      io: "input",
    }) as unknown as {
      properties: {
        values: {
          items: {
            anyOf: Array<{
              properties: { op: { const?: string; enum?: string[] } };
              required?: string[];
            }>;
          };
        };
      };
    };
    const branches = schema.properties.values.items.anyOf;
    expect(
      branches.map((branch) => [
        branch.properties.op.const ?? branch.properties.op.enum,
        branch.required,
      ]),
    ).toEqual([
      ["count", ["op"]],
      [
        ["sum", "distinct_count", "avg", "min", "max"],
        ["op", "fieldId"],
      ],
    ]);
  });
  it("maps a shared filter to a model's dimension or a table's field", () => {
    const filter = {
      id: "country",
      name: "Country",
      type: "string",
      mode: "values",
      mappings: [
        { modelId: binding.modelId, dimensionId: "territory" },
        { table: "00000000-0000-4000-8000-0000000000a1", fieldId: "country" },
      ],
      defaultValue: null,
    };
    expect(dashboardDataFilterSchema.parse(filter).mappings).toEqual(
      filter.mappings,
    );
    for (const mapping of [
      { table: "x" },
      { table: "x", fieldId: "country", dimensionId: "country" },
      { modelId: binding.modelId, fieldId: "country" },
    ])
      expect(
        dashboardDataFilterSchema.safeParse({ ...filter, mappings: [mapping] })
          .success,
      ).toBe(false);
  });
});
