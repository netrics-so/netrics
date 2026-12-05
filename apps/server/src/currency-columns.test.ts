import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  dashboardDataResponseSchema,
  modelQueryResponseSchema,
  preparationPreviewResponseSchema,
} from "@netrics/contracts";
import { DATA_EXECUTION_VERSION } from "@netrics/domain";

import { preparedInputKey } from "./data/service.js";
import { createItemsFixture, type ItemsFixture } from "./test-items.js";

// Amounts from two currency columns (#1011), through the routes: a
// preparation's calculated columns, a model's filter and formula measures,
// and a table binding's filter decide per row. One currency in a row works
// and keeps it; two currencies fail with expression_units_incompatible.

let f: ItemsFixture;
let salesId: string;
let mixedId: string;

const ref = (fieldId: string) => ({ kind: "field", fieldId });
const call = (fn: string, ...args: unknown[]) => ({ kind: "call", fn, args });
const decimal = (value: string) => ({
  kind: "literal",
  type: "decimal",
  value,
});

async function sales(
  key: string,
  rows: Array<[string | null, string, string, string]>,
) {
  const field = (id: string, type: string, extra: object = {}) => ({
    id,
    name: id,
    type,
    nullable: id === "price" || id === "fee",
    classification: "internal",
    ...extra,
  });
  const response = await f.call("POST", "/data/manual", {
    definition: {
      key,
      name: key,
      version: 1,
      mode: "snapshot",
      grain: "one sale",
      keyFields: ["id"],
      fields: [
        field("id", "string"),
        field("price", "decimal", {
          unit: "currency",
          currencyField: "price_currency",
          scale: 2,
        }),
        field("fee", "decimal", {
          unit: "currency",
          currencyField: "fee_currency",
          scale: 2,
        }),
        field("price_currency", "string"),
        field("fee_currency", "string"),
      ],
    },
    records: rows.map(([price, priceCurrency, fee, feeCurrency], index) => ({
      values: {
        id: String(index + 1),
        price,
        fee,
        price_currency: priceCurrency,
        fee_currency: feeCurrency,
      },
    })),
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().datasetId as string;
}

beforeAll(async () => {
  f = await createItemsFixture("currency-columns");
  salesId = await sales("sales", [
    ["10.00", "EUR", "2.50", "EUR"],
    ["6.00", "USD", "1.00", "USD"],
    [null, "EUR", "3.00", "USD"],
  ]);
  mixedId = await sales("mixed", [
    ["10.00", "EUR", "2.50", "EUR"],
    ["10.00", "EUR", "2.50", "USD"],
  ]);
}, 120_000);

afterAll(async () => {
  await f?.close();
});

describe("amounts of two currency columns (#1011)", () => {
  it("calculates per row in a preparation, with the row's currency", async () => {
    const preview = (datasetId: string, expression: unknown) =>
      f.call("POST", "/data/preparations/preview", {
        graph: {
          version: 1,
          nodes: [
            { id: "source", type: "source", datasetId },
            {
              id: "calc",
              type: "calculate",
              input: "source",
              fieldId: "calc",
              name: "Calc",
              expression,
            },
          ],
          outputs: ["calc"],
        },
      });
    const taken = await preview(
      salesId,
      call("coalesce", ref("price"), ref("fee")),
    );
    expect(taken.statusCode, taken.body).toBe(200);
    const output = preparationPreviewResponseSchema.parse(taken.json()).outputs
      .calc!;
    expect(output.fields.find((field) => field.id === "calc")).toMatchObject({
      unit: "currency",
      currencyField: "calc.currency",
    });
    expect(
      output.rows.map((row) => [row.id, row.calc, row["calc.currency"]]),
    ).toEqual([
      ["1", "10.00", "EUR"],
      ["2", "6.00", "USD"],
      ["3", "3.00", "USD"],
    ]);
    const sum = await preview(mixedId, call("add", ref("price"), ref("fee")));
    expect([sum.statusCode, sum.json().error]).toEqual([
      400,
      "expression_units_incompatible",
    ]);
    const kept = await f.call("POST", "/data/preparations/preview", {
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: salesId },
          {
            id: "calc",
            type: "calculate",
            input: "source",
            fieldId: "calc",
            name: "Calc",
            expression: call("add", ref("price"), ref("fee")),
          },
        ],
        outputs: ["calc"],
      },
    });
    expect(kept.statusCode, kept.body).toBe(200);
    expect(
      preparationPreviewResponseSchema
        .parse(kept.json())
        .outputs.calc!.rows.map((row) => [row.calc, row["calc.currency"]]),
    ).toEqual([
      ["12.5", "EUR"],
      ["7", "USD"],
      [null, "EUR"],
    ]);
  });

  const definition = (datasetId: string) => ({
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: ["price", "fee"].map((id) => ({
      id,
      name: id,
      datasetId,
      fieldId: id,
    })),
    measures: [
      {
        id: "rows",
        name: "Rows",
        kind: "aggregate",
        datasetId,
        aggregate: { id: "rows", name: "Rows", op: "count" },
      },
      ...["price", "fee"].map((id) => ({
        id: `sum_${id}`,
        name: `Sum of ${id}`,
        kind: "aggregate",
        datasetId,
        aggregate: { id: `sum_${id}`, name: id, op: "sum", fieldId: id },
      })),
      {
        id: "either",
        name: "Either",
        kind: "formula",
        expression: call("coalesce", ref("sum_price"), ref("sum_fee")),
      },
    ],
  });

  it("filters a model and picks between its measures per row", async () => {
    const query = (datasetId: string, body: object) =>
      f.call("POST", "/data/models/preview", {
        definition: definition(datasetId),
        query: { groupBy: [], ...body },
      });
    const filtered = await query(salesId, {
      measureIds: ["rows"],
      filter: call(
        "gt",
        call("coalesce", ref("price"), ref("fee")),
        decimal("5"),
      ),
    });
    expect(filtered.statusCode, filtered.body).toBe(200);
    expect(
      modelQueryResponseSchema.parse(filtered.json()).rows[0]!.measures.rows,
    ).toMatchObject({ value: 2 });
    const summed = await query(salesId, {
      measureIds: ["rows"],
      filter: call("gt", call("add", ref("price"), ref("fee")), decimal("8")),
    });
    expect(summed.statusCode, summed.body).toBe(200);
    expect(
      modelQueryResponseSchema.parse(summed.json()).rows[0]!.measures.rows,
    ).toMatchObject({ value: 1 });
    const mixed = await query(mixedId, {
      measureIds: ["rows"],
      filter: call("eq", ref("price"), ref("fee")),
    });
    expect([mixed.statusCode, mixed.json().error]).toEqual([
      400,
      "expression_units_incompatible",
    ]);
    // A row without a price: COALESCE takes the fee, in its currency.
    const unpriced = await query(salesId, {
      measureIds: ["either"],
      filter: call("is_null", ref("price")),
    });
    expect(unpriced.statusCode, unpriced.body).toBe(200);
    expect(
      modelQueryResponseSchema.parse(unpriced.json()).rows[0]!.measures.either,
    ).toMatchObject({ value: "3", currency: "USD" });
  });

  it("filters a table binding on amounts of two currency columns", async () => {
    const preview = async (datasetId: string, filter: unknown) => {
      const response = await f.call("POST", "/dashboards/data/preview", {
        filters: [],
        widgets: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            binding: {
              table: { ref: datasetId },
              values: [{ op: "count" }],
              groupBy: [],
              filter,
            },
            options: { view: "value", limit: 20 },
          },
        ],
      });
      expect(response.statusCode, response.body).toBe(200);
      return dashboardDataResponseSchema.parse(response.json()).widgets[0]!;
    };
    const summed = await preview(
      salesId,
      call("gt", call("add", ref("price"), ref("fee")), decimal("8")),
    );
    expect(summed.error).toBeNull();
    expect(summed.result!.rows[0]!.measures.v1!.value).toBe(1);
    const either = await preview(
      salesId,
      call("gte", call("coalesce", ref("price"), ref("fee")), decimal("3")),
    );
    expect(either.error).toBeNull();
    expect(either.result!.rows[0]!.measures.v1!.value).toBe(3);
    const mixed = await preview(mixedId, call("lt", ref("fee"), ref("price")));
    expect(mixed.error).toBe("expression_units_incompatible");
  });

  it("keys prepared generations by the engine that decides currencies per row", () => {
    // Expressions that compiled before can give other results (a value
    // IF or COALESCE takes is no longer a plain number; #1024: an amount
    // that gained a unit keeps its currency): outputs cached by engines 5
    // and 6 are not reused.
    expect(DATA_EXECUTION_VERSION).toBe(7);
    const inputs = [{ source: "sales", provenance: [] }];
    for (const engine of [5, 6])
      expect(preparedInputKey(DATA_EXECUTION_VERSION, inputs)).not.toBe(
        preparedInputKey(engine, inputs),
      );
  });
});

describe("a currency column requires a unit (#1024)", () => {
  it("refuses a table whose amount has a currency column and no unit", async () => {
    const response = await f.call("POST", "/data/manual", {
      definition: {
        key: "no_unit",
        name: "no_unit",
        version: 1,
        mode: "snapshot",
        grain: "one sale",
        keyFields: ["id"],
        fields: [
          { id: "id", name: "id", type: "string", nullable: false },
          {
            id: "price",
            name: "price",
            type: "decimal",
            nullable: true,
            currencyField: "currency",
          },
          { id: "currency", name: "currency", type: "string", nullable: false },
        ].map((field) => ({ ...field, classification: "internal" })),
      },
      records: [{ values: { id: "1", price: "1.00", currency: "EUR" } }],
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_request" });
  });

  it("keeps the currency of price + fee and price * 2 in a preparation", async () => {
    const response = await f.call("POST", "/data/preparations/preview", {
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: salesId },
          {
            id: "total",
            type: "calculate",
            input: "source",
            fieldId: "total",
            name: "Total",
            expression: call("add", ref("fee"), ref("fee")),
          },
          {
            id: "double",
            type: "calculate",
            input: "total",
            fieldId: "double",
            name: "Double",
            expression: call("multiply", ref("price"), decimal("2")),
          },
        ],
        outputs: ["double"],
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const output = preparationPreviewResponseSchema.parse(response.json())
      .outputs.double!;
    for (const id of ["total", "double"])
      expect(output.fields.find((field) => field.id === id)).toMatchObject({
        unit: "currency",
        currencyField: `${id}.currency`,
      });
    expect(
      output.rows.map((row) => [row["total.currency"], row["double.currency"]]),
    ).toEqual([
      ["EUR", "EUR"],
      ["USD", "USD"],
      ["USD", "EUR"],
    ]);
  });
});
