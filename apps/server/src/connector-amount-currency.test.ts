import { describe, expect, it } from "vitest";
import {
  hetznerCloudManifest,
  railwayManifest,
  vercelManifest,
} from "@netrics/connectors";
import {
  executePreparation,
  type DataExpression,
  type DataField,
  type DataRow,
} from "@netrics/domain";

// #1024: the cost amounts of the bundled connectors (Railway, Vercel,
// Hetzner Cloud) had a currency field but no unit, so a calculated column
// over them (a sum of two costs, a cost times two) lost its currency. They
// declare unit "currency" now (as migration 0108 stored it), so arithmetic
// keeps the row's currency in the column's `.currency` companion.

const DATASET = "00000000-0000-4000-8000-000000001024";
const ref = (fieldId: string): DataExpression => ({ kind: "field", fieldId });
const call = (
  fn: "add" | "multiply",
  ...args: DataExpression[]
): DataExpression => ({ kind: "call", fn, args });
const two: DataExpression = { kind: "literal", type: "decimal", value: "2" };

const cases = [
  {
    connector: "railway",
    dataset: railwayManifest.datasets!.find((d) => d.key === "project_usage")!,
    a: "cost_usd",
    b: "estimated_cost_usd",
  },
  {
    connector: "vercel",
    dataset: vercelManifest.datasets!.find((d) => d.key === "billing_charges")!,
    a: "billed_cost",
    b: "effective_cost",
  },
  {
    connector: "hetzner-cloud",
    dataset: hetznerCloudManifest.datasets!.find(
      (d) => d.key === "cost_items",
    )!,
    a: "monthly_net",
    b: "monthly_gross",
  },
];

describe.each(cases)("$connector $dataset.key", ({ dataset, a, b }) => {
  it("keeps the currency of a sum and a product of its amounts", () => {
    const fields: DataField[] = dataset.fields.map(
      ({ classification: _c, retentionDays: _r, ...field }) => field,
    );
    // A row of plausible values: strings, booleans and dates where the
    // schema asks for them, amounts in EUR.
    const row: DataRow = Object.fromEntries(
      fields.map((field) => [
        field.id,
        field.id === "currency"
          ? "EUR"
          : field.id === a
            ? "10.5"
            : field.id === b
              ? "2.25"
              : field.nullable
                ? null
                : field.type === "string"
                  ? "x"
                  : field.type === "date"
                    ? "2026-12-01"
                    : field.type === "timestamp"
                      ? "2026-12-01T00:00:00Z"
                      : field.type === "boolean"
                        ? false
                        : field.type === "decimal"
                          ? "1"
                          : 1,
      ]),
    );
    const output = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: DATASET },
          {
            id: "total",
            type: "calculate",
            input: "source",
            fieldId: "total",
            name: "Total",
            expression: call("add", ref(a), ref(b)),
          },
          {
            id: "double",
            type: "calculate",
            input: "total",
            fieldId: "double",
            name: "Double",
            expression: call("multiply", ref(a), two),
          },
        ],
        outputs: ["double"],
      },
      new Map([[DATASET, { fields, rows: [row] }]]),
    ).outputs.double!;
    for (const id of ["total", "double"]) {
      expect(output.fields.find((f) => f.id === id)).toMatchObject({
        unit: "currency",
        currencyField: `${id}.currency`,
      });
      expect(output.rows[0]![`${id}.currency`]).toBe("EUR");
    }
    expect(output.rows[0]).toMatchObject({ total: "12.75", double: "21" });
  });
});
