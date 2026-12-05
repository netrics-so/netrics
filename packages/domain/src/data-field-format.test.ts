import { describe, expect, it } from "vitest";
import type { DataField } from "./data-expression.js";
import {
  modelMeasureFormat,
  type SemanticModelDefinition,
} from "./data-model.js";
import {
  executePreparation,
  type DataTable,
  type PreparationNode,
} from "./data-preparation.js";
import { fieldFits, suggestedAggregation } from "./field-fit.js";
import {
  formatMeasureCell,
  withCellFormat,
  type FieldFormat,
} from "./field-format.js";

// Field formats are presentation only (#959, ADR 0032 §8): preparations keep
// them where values are carried unchanged, drop them on calculate and cast,
// and grouping keeps them for sum, average, minimum and maximum while a
// count becomes `count`. A `format` step sets or clears one.
const money: FieldFormat = { kind: "currency", decimals: 2 };
const share: FieldFormat = { kind: "percent", base: "ratio" };
const source: DataTable = {
  fields: [
    { id: "id", name: "ID", type: "string", nullable: false },
    { id: "team", name: "Team", type: "string", nullable: false },
    { id: "currency", name: "Currency", type: "string", nullable: false },
    {
      id: "amount",
      name: "Amount",
      type: "decimal",
      nullable: false,
      unit: "currency",
      currencyField: "currency",
      format: money,
    },
    {
      id: "share",
      name: "Share",
      type: "number",
      nullable: false,
      format: share,
    },
  ],
  rows: [
    { id: "a", team: "red", currency: "EUR", amount: "1.50", share: 0.25 },
    { id: "b", team: "red", currency: "EUR", amount: "2.00", share: 0.5 },
    { id: "c", team: "blue", currency: "EUR", amount: "3.00", share: 0.75 },
  ],
};

function run(
  nodes: PreparationNode[],
  sources: Record<string, DataTable> = { src: source },
): DataField[] {
  const output = nodes.at(-1)!.id;
  return executePreparation(
    { version: 1, nodes, outputs: [output] },
    new Map(Object.entries(sources)),
  ).outputs[output]!.fields;
}
const sourceNode: PreparationNode = {
  id: "s",
  type: "source",
  datasetId: "src",
};
const formatOf = (fields: DataField[], id: string) =>
  fields.find((f) => f.id === id)?.format;

describe("field formats through preparations (#959)", () => {
  it("keeps a format through select, rename, filter, replace and deduplicate", () => {
    const fields = run([
      sourceNode,
      {
        id: "sel",
        type: "select",
        input: "s",
        fields: ["id", "currency", "amount", "share"],
      },
      { id: "ren", type: "rename", input: "sel", names: { amount: "Revenue" } },
      {
        id: "fil",
        type: "filter",
        input: "ren",
        expression: {
          kind: "call",
          fn: "ne",
          args: [
            { kind: "field", fieldId: "id" },
            { kind: "literal", type: "string", value: "x" },
          ],
        },
      },
      {
        id: "rep",
        type: "replace",
        input: "fil",
        fieldId: "id",
        from: "a",
        to: "z",
      },
      {
        id: "dd",
        type: "deduplicate",
        input: "rep",
        keys: ["id"],
        keep: "first",
      },
    ]);
    expect(formatOf(fields, "amount")).toEqual(money);
    expect(formatOf(fields, "share")).toEqual(share);
  });

  it("drops a format on calculate and cast; a calculated column has none", () => {
    const fields = run([
      sourceNode,
      {
        id: "calc",
        type: "calculate",
        input: "s",
        fieldId: "double",
        name: "Double",
        expression: {
          kind: "call",
          fn: "multiply",
          args: [
            { kind: "field", fieldId: "share" },
            { kind: "literal", type: "integer", value: 2 },
          ],
        },
      },
      {
        id: "cast",
        type: "cast",
        input: "calc",
        fieldId: "share",
        to: "string",
        onError: "reject",
      },
    ]);
    expect(formatOf(fields, "double")).toBeUndefined();
    expect(formatOf(fields, "share")).toBeUndefined();
    expect(formatOf(fields, "amount")).toEqual(money);
  });

  it("keeps it for sum, average, minimum, maximum and last; a count is a count", () => {
    const fields = run([
      sourceNode,
      {
        id: "g",
        type: "group",
        input: "s",
        keys: ["team"],
        aggregates: [
          { id: "total", name: "Total", op: "sum", fieldId: "amount" },
          { id: "mean", name: "Mean", op: "avg", fieldId: "share" },
          { id: "low", name: "Low", op: "min", fieldId: "share" },
          { id: "high", name: "High", op: "max", fieldId: "amount" },
          { id: "rows", name: "Rows", op: "count" },
          {
            id: "teams",
            name: "Teams",
            op: "distinct_count",
            fieldId: "amount",
          },
        ],
      },
    ]);
    expect(formatOf(fields, "total")).toEqual(money);
    expect(formatOf(fields, "mean")).toEqual(share);
    expect(formatOf(fields, "low")).toEqual(share);
    expect(formatOf(fields, "high")).toEqual(money);
    expect(formatOf(fields, "rows")).toEqual({ kind: "count" });
    expect(formatOf(fields, "teams")).toEqual({ kind: "count" });
    expect(formatOf(fields, "team")).toBeUndefined();
  });

  it("keeps a format both appended inputs agree on, else drops it", () => {
    const other: DataTable = {
      ...source,
      fields: source.fields.map((f) =>
        f.id === "share" ? { ...f, format: { kind: "number" } } : f,
      ),
    };
    const fields = run(
      [
        sourceNode,
        { id: "o", type: "source", datasetId: "other" },
        { id: "app", type: "append", inputs: ["s", "o"] },
      ],
      { src: source, other },
    );
    expect(formatOf(fields, "amount")).toEqual(money);
    expect(formatOf(fields, "share")).toBeUndefined();
  });

  it("sets and clears a format with a format step, values unchanged", () => {
    const result = executePreparation(
      {
        version: 1,
        nodes: [
          sourceNode,
          {
            id: "f1",
            type: "format",
            input: "s",
            fieldId: "share",
            format: { kind: "percent", base: "ratio", decimals: 1 },
          },
          {
            id: "f2",
            type: "format",
            input: "f1",
            fieldId: "amount",
            format: null,
          },
        ],
        outputs: ["f2"],
      },
      new Map([["src", source]]),
    ).outputs.f2!;
    expect(formatOf(result.fields, "share")).toEqual({
      kind: "percent",
      base: "ratio",
      decimals: 1,
    });
    expect(formatOf(result.fields, "amount")).toBeUndefined();
    expect(result.rows).toEqual(source.rows);
  });

  it("refuses a format step on a column that is no number", () => {
    expect(() =>
      run([
        sourceNode,
        {
          id: "f",
          type: "format",
          input: "s",
          fieldId: "team",
          format: { kind: "count" },
        },
      ]),
    ).toThrow(
      expect.objectContaining({ code: "preparation_format_type_invalid" }),
    );
  });
});

describe("modelMeasureFormat (#959)", () => {
  const fields = { src: source.fields };
  const definition: Pick<SemanticModelDefinition, "measures"> = {
    measures: [
      {
        id: "revenue",
        name: "Revenue",
        kind: "aggregate",
        datasetId: "src",
        aggregate: {
          id: "revenue",
          name: "Revenue",
          op: "sum",
          fieldId: "amount",
        },
      },
      {
        id: "orders",
        name: "Orders",
        kind: "aggregate",
        datasetId: "src",
        aggregate: { id: "orders", name: "Orders", op: "count" },
      },
      {
        id: "own",
        name: "Own",
        kind: "aggregate",
        datasetId: "src",
        format: { kind: "number", decimals: 0 },
        aggregate: { id: "own", name: "Own", op: "sum", fieldId: "amount" },
      },
      {
        id: "rolling",
        name: "Rolling",
        kind: "rolling",
        baseMeasureId: "revenue",
        timeDimensionId: "day",
        window: { unit: "day", length: 7 },
      },
      {
        id: "change",
        name: "Change",
        kind: "period_offset",
        baseMeasureId: "revenue",
        timeDimensionId: "day",
        offset: { unit: "month", length: 1 },
        output: "percent_change",
      },
      {
        id: "formula",
        name: "Formula",
        kind: "formula",
        expression: { kind: "field", fieldId: "revenue" },
      },
    ],
  };
  it("takes the measure's own, else its field's through the aggregation", () => {
    expect(modelMeasureFormat(definition, fields, "revenue")).toEqual(money);
    expect(modelMeasureFormat(definition, fields, "orders")).toEqual({
      kind: "count",
    });
    expect(modelMeasureFormat(definition, fields, "own")).toEqual({
      kind: "number",
      decimals: 0,
    });
    expect(modelMeasureFormat(definition, fields, "rolling")).toEqual(money);
    expect(modelMeasureFormat(definition, fields, "change")).toBeUndefined();
    expect(modelMeasureFormat(definition, fields, "formula")).toBeUndefined();
    expect(modelMeasureFormat(definition, fields, "missing")).toBeUndefined();
  });
});

describe("pickers by type and format (#959)", () => {
  it("fits numbers to values, days and times to a time axis, text to a currency", () => {
    expect(fieldFits("value", { type: "decimal" })).toBe(true);
    expect(fieldFits("value", { type: "string" })).toBe(false);
    expect(fieldFits("time", { type: "date" })).toBe(true);
    expect(fieldFits("time", { type: "timestamp" })).toBe(true);
    expect(fieldFits("time", { type: "integer" })).toBe(false);
    expect(fieldFits("currency", { type: "string" })).toBe(true);
    expect(fieldFits("currency", { type: "decimal" })).toBe(false);
  });
  it("suggests an average of a percentage and a sum of money or counts", () => {
    expect(suggestedAggregation({ type: "number", format: share })).toBe("avg");
    expect(suggestedAggregation({ type: "decimal", format: money })).toBe(
      "sum",
    );
    expect(
      suggestedAggregation({ type: "integer", format: { kind: "count" } }),
    ).toBe("sum");
    expect(suggestedAggregation({ type: "integer" })).toBe("sum");
    expect(suggestedAggregation({ type: "string" })).toBe("count");
    // A percent unit implies the format (review of #1019): an average too.
    expect(suggestedAggregation({ type: "decimal", unit: "percent" })).toBe(
      "avg",
    );
    expect(
      suggestedAggregation({
        type: "decimal",
        unit: "percent",
        format: { kind: "number" },
      }),
    ).toBe("sum");
  });
});

describe("withCellFormat: legacy fields for older screens (#959)", () => {
  const cell = { value: "12.5", type: "decimal", status: "ok" as const };
  it("adds a fixed currency, percent points and a count; values unchanged", () => {
    expect(withCellFormat(cell, { kind: "currency", currency: "EUR" })).toEqual(
      {
        ...cell,
        currency: "EUR",
        format: { kind: "currency", currency: "EUR" },
      },
    );
    expect(
      withCellFormat(cell, { kind: "percent", base: "points" }),
    ).toMatchObject({ unit: "percent", value: "12.5" });
    expect(withCellFormat(cell, { kind: "count" })).toMatchObject({
      unit: "count",
    });
    // A ratio would need its value rewritten for older screens: format only.
    expect(withCellFormat(cell, { kind: "percent", base: "ratio" })).toEqual({
      ...cell,
      format: { kind: "percent", base: "ratio" },
    });
  });
  it("keeps the cell's own unit and currency, and money units", () => {
    expect(
      withCellFormat({ ...cell, unit: "downloads" }, { kind: "count" }),
    ).toMatchObject({ unit: "downloads" });
    expect(
      withCellFormat(
        { ...cell, currency: "USD" },
        { kind: "currency", currency: "EUR" },
      ),
    ).toMatchObject({ currency: "USD" });
    expect(
      withCellFormat(
        { ...cell, unit: "EUR_minor" },
        { kind: "currency", currency: "USD" },
      ),
    ).not.toHaveProperty("currency");
    expect(
      withCellFormat(
        { ...cell, unit: "currency_minor" },
        { kind: "currency", currency: "EUR" },
      ),
    ).toMatchObject({ currency: "EUR" });
  });
  it("reads alike with or without its legacy fields to a client that reads formats (review of #1019)", () => {
    const options = { locale: "en", yes: "True", no: "False", timeZone: "UTC" };
    const cells = [
      { value: 1.5, type: "number" },
      // Tiny values: one precision rule with and without legacy fields.
      { value: 1e-20, type: "number" },
      { value: 1.5e-7, type: "number" },
      { value: "1.5", type: "decimal" },
      { value: 1284, type: "integer" },
      { value: 12.5, type: "number" },
      { value: 150, type: "integer", unit: "currency_minor" },
      { value: "0.25", type: "decimal", unit: "downloads" },
    ];
    const formats: FieldFormat[] = [
      { kind: "currency", currency: "EUR" },
      { kind: "currency", currency: "JPY", decimals: 1 },
      { kind: "percent", base: "points" },
      { kind: "percent", base: "points", decimals: 2 },
      { kind: "count" },
      { kind: "number", decimals: 1 },
    ];
    for (const cell of cells)
      for (const format of formats)
        for (const single of [false, true])
          for (const locale of ["en", "de"])
            expect(
              formatMeasureCell(withCellFormat(cell, format), {
                ...options,
                locale,
                single,
                format,
              }),
              JSON.stringify({ cell, format, single, locale }),
            ).toBe(
              formatMeasureCell(cell, { ...options, locale, single, format }),
            );
  });
  it("leaves cells without a format and text cells as they are", () => {
    expect(withCellFormat(cell, undefined)).toBe(cell);
    const text = { ...cell, type: "string" };
    expect(withCellFormat(text, { kind: "count" })).toBe(text);
  });
});
