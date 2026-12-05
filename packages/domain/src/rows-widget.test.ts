import { describe, expect, it } from "vitest";

import { querySemanticModel } from "./data-model.js";
import {
  cutRowsText,
  rowsCell,
  rowsGroupBy,
  rowsModelQuery,
  rowsQueryModel,
  ROWS_COUNT_MEASURE_ID,
  type RowsWidgetBinding,
} from "./rows-widget.js";
import type { DataTable } from "./data-preparation.js";

const binding = (
  columns: string[],
  extra: Partial<RowsWidgetBinding> = {},
): RowsWidgetBinding => ({
  source: { modelId: "00000000-0000-4000-8000-000000000001" },
  columns: columns.map((id) => ({ id })),
  sort: { columnId: columns[0] ?? "x", direction: "asc" },
  limit: 10,
  exclusions: [],
  ...extra,
});

describe("rowsGroupBy (#948)", () => {
  it("groups by the columns and the keys that fit", () => {
    expect(rowsGroupBy(binding(["name", "amount"]), { keys: ["id"] })).toEqual({
      groupBy: ["name", "amount", "id"],
      distinct: false,
    });
    // A key that is a column already is not grouped twice.
    expect(rowsGroupBy(binding(["id", "name"]), { keys: ["id"] })).toEqual({
      groupBy: ["id", "name"],
      distinct: false,
    });
  });

  it("shows distinct combinations without keys, or when the keys do not fit", () => {
    expect(rowsGroupBy(binding(["name"]))).toEqual({
      groupBy: ["name"],
      distinct: true,
    });
    const eight = ["a", "b", "c", "d", "e", "f", "g", "h"];
    expect(rowsGroupBy(binding(eight), { keys: ["k1", "k2", "k3"] })).toEqual({
      groupBy: eight,
      distinct: true,
    });
    expect(rowsGroupBy(binding(eight), { keys: ["k1", "k2"] })).toEqual({
      groupBy: [...eight, "k1", "k2"],
      distinct: false,
    });
  });

  it("refuses columns beyond the limits and a sort that is no column", () => {
    const nine = Array.from({ length: 9 }, (_, i) => `c${i}`);
    expect(() => rowsGroupBy(binding(nine))).toThrow("rows_columns_invalid");
    expect(() => rowsGroupBy(binding([]))).toThrow("rows_columns_invalid");
    expect(() => rowsGroupBy(binding(["a", "a"]))).toThrow(
      "rows_columns_invalid",
    );
    expect(() =>
      rowsGroupBy(
        binding(["a"], { sort: { columnId: "b", direction: "asc" } }),
      ),
    ).toThrow("rows_sort_invalid");
  });
});

describe("rowsModelQuery (#948)", () => {
  const people: DataTable = {
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "name", name: "Name", type: "string", nullable: true },
    ],
    rows: [
      { id: "1", name: "Bob" },
      { id: "2", name: "Ada" },
      { id: "3", name: "Ada" },
      { id: "4", name: null },
    ],
  };
  const model = rowsQueryModel(
    {
      version: 1,
      datasets: ["people"],
      relationships: [],
      dimensions: [
        { id: "id", name: "ID", datasetId: "people", fieldId: "id" },
        { id: "name", name: "Name", datasetId: "people", fieldId: "name" },
      ],
      measures: [],
    },
    "people",
  );
  const run = (rows: RowsWidgetBinding, groupBy: string[]) =>
    querySemanticModel(
      model,
      new Map([["people", people]]),
      rowsModelQuery([], {}, rows, groupBy, ROWS_COUNT_MEASURE_ID),
    );

  it("counts rows per combination, sorted by the column before the limit", () => {
    const desc = binding(["name"], {
      sort: { columnId: "name", direction: "desc" },
      limit: 2,
    });
    const distinct = run(desc, ["name"]);
    expect(distinct.rows.map((row) => row.dimensions.name)).toEqual([
      "Bob",
      "Ada",
    ]);
    expect(distinct.rows[1]!.measures[ROWS_COUNT_MEASURE_ID]!.value).toBe(2);
    // Rows without a value come last; every combination is counted.
    expect(distinct.totalRows).toBe(3);
    // With the key, equal names stay apart.
    const keyed = run({ ...desc, limit: 10 }, ["name", "id"]);
    expect(keyed.rows.map((row) => row.dimensions.name)).toEqual([
      "Bob",
      "Ada",
      "Ada",
      null,
    ]);
  });

  it("refuses a limit beyond 50", () => {
    expect(() => run(binding(["name"], { limit: 51 }), ["name"])).toThrow(
      "rows_limit_invalid",
    );
  });
});

describe("rowsCell (#948)", () => {
  it("carries an amount's unit and currency, a label as text, and cuts text", () => {
    expect(
      rowsCell(
        "12.50",
        { type: "decimal", unit: "currency" },
        undefined,
        "EUR",
      ),
    ).toEqual({
      value: "12.50",
      type: "decimal",
      unit: "currency",
      currency: "EUR",
      status: "ok",
    });
    // A currency that is no ISO code is left out.
    expect(
      rowsCell("1", { type: "decimal", unit: "currency" }, undefined, "euro"),
    ).not.toHaveProperty("currency");
    expect(rowsCell("a", { type: "string" }, "App A")).toEqual({
      value: "App A",
      type: "string",
      status: "ok",
    });
    expect(rowsCell(null, { type: "integer", unit: "count" })).toEqual({
      value: null,
      type: "integer",
      unit: "count",
      status: "missing",
    });
    const long = rowsCell("x".repeat(250), { type: "string" });
    expect([...(long.value as string)]).toHaveLength(200);
    expect(cutRowsText("😀".repeat(201))).toBe(`${"😀".repeat(199)}…`);
  });
});

describe("an amount's currency in a rows group (#948 review)", () => {
  const sales: DataTable = {
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      {
        id: "amount",
        name: "Amount",
        type: "decimal",
        nullable: false,
        unit: "currency",
        currencyField: "cur",
      },
      { id: "cur", name: "Currency", type: "string", nullable: false },
    ],
    rows: [
      { id: "1", amount: "10", cur: "EUR" },
      { id: "2", amount: "10", cur: "USD" },
      { id: "3", amount: "10", cur: "EUR" },
    ],
  };
  // The amount is a dimension; its currency field is none.
  const model = rowsQueryModel(
    {
      version: 1,
      datasets: ["sales"],
      relationships: [],
      dimensions: [
        { id: "amount", name: "Amount", datasetId: "sales", fieldId: "amount" },
      ],
      measures: [],
    },
    "sales",
  );
  it("keeps 10 EUR and 10 USD apart, each row with its currency", () => {
    const result = querySemanticModel(
      model,
      new Map([["sales", sales]]),
      rowsModelQuery(
        [],
        {},
        binding(["amount"]),
        ["amount"],
        ROWS_COUNT_MEASURE_ID,
      ),
    );
    expect(result.rows.map((row) => row.dimensions)).toEqual([
      { amount: "10", "#currency:sales:cur": "EUR" },
      { amount: "10", "#currency:sales:cur": "USD" },
    ]);
    expect(result.totalRows).toBe(2);
  });

  it("breaks ties on the currency before the limit, whatever the source order", () => {
    const two = sales.rows.slice(0, 2);
    for (const ordered of [two, [...two].reverse()]) {
      const result = querySemanticModel(
        model,
        new Map([["sales", { ...sales, rows: ordered }]]),
        rowsModelQuery(
          [],
          {},
          binding(["amount"], { limit: 1 }),
          ["amount"],
          ROWS_COUNT_MEASURE_ID,
        ),
      );
      expect(result.rows.map((row) => row.dimensions)).toEqual([
        { amount: "10", "#currency:sales:cur": "EUR" },
      ]);
    }
  });
});
