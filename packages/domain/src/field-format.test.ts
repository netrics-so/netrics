import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  effectiveFormat,
  formatMeasureCell,
  plainDecimalText,
  type FieldFormat,
} from "./field-format.js";

const en = { locale: "en", yes: "True", no: "False", timeZone: "UTC" };

describe("effectiveFormat (#959)", () => {
  const override: FieldFormat = { kind: "number", decimals: 1 };
  const measure: FieldFormat = { kind: "count" };
  const field: FieldFormat = { kind: "percent", base: "ratio" };
  it("takes the widget override, then the measure, then the field", () => {
    expect(effectiveFormat({ override, measure, field })).toBe(override);
    expect(effectiveFormat({ measure, field })).toBe(measure);
    expect(effectiveFormat({ override: null, measure: null, field })).toBe(
      field,
    );
  });
  it("then what the currency or unit implies, else the type default", () => {
    expect(effectiveFormat({ unit: "currency", currency: "EUR" })).toEqual({
      kind: "currency",
    });
    expect(effectiveFormat({ unit: "percent" })).toEqual({
      kind: "percent",
      base: "points",
    });
    expect(effectiveFormat({ unit: "downloads" })).toBeNull();
    expect(effectiveFormat({ unit: "EUR_minor/count" })).toEqual({
      kind: "currency",
    });
  });
  it("implies no currency for a ratio or rate of amounts (#1008)", () => {
    for (const unit of [
      "currency/currency_minor",
      "clicks/currency",
      "JPY_minor/EUR_minor",
      "currency_minor/count/currency_minor",
    ])
      expect(effectiveFormat({ unit, currency: "EUR" })).toBeNull();
    expect(effectiveFormat({})).toBeNull();
    expect(effectiveFormat({ field, unit: "percent", currency: "EUR" })).toBe(
      field,
    );
  });
});

describe("formatMeasureCell with a format", () => {
  it("shows a NaN or infinite number as missing", () => {
    for (const value of [Number.NaN, Infinity, -Infinity])
      expect(
        formatMeasureCell(
          { value, type: "number" },
          { ...en, format: { kind: "number" } },
        ),
      ).toBe("—");
  });
  it("shows a NaN or infinity as missing without a format or with an implied one", () => {
    for (const value of [Number.NaN, Infinity, "NaN", "-Infinity"])
      for (const [unit, currency] of [
        ["percent", undefined],
        ["currency_minor", "EUR"],
        [undefined, undefined],
      ] as const) {
        const cell = { value, type: "decimal", unit, currency };
        expect(formatMeasureCell(cell, en)).toBe("—");
        expect(
          formatMeasureCell(cell, {
            ...en,
            format: effectiveFormat({ unit, currency }),
          }),
        ).toBe("—");
      }
  });
  it("clamps decimals outside 0…6 instead of failing", () => {
    const cell = { value: "2.5", type: "decimal" };
    expect(
      formatMeasureCell(cell, {
        ...en,
        format: { kind: "number", decimals: -1 },
      }),
    ).toBe("3");
    expect(
      formatMeasureCell(cell, {
        ...en,
        format: { kind: "percent", base: "points", decimals: 9 },
      }),
    ).toBe("2.500000%");
    expect(
      formatMeasureCell(cell, {
        ...en,
        format: { kind: "currency", currency: "EUR", decimals: -2 },
      }),
    ).toBe("3 EUR");
  });
  it("reads an implied format exactly as no format", () => {
    const cells = [
      { value: 0.30000000000000004, type: "number", unit: "percent" },
      { value: "1.234", type: "decimal", currency: "EUR" },
      { value: 150, type: "integer", unit: "currency_minor", currency: "JPY" },
      // #1008: an inferred format never scales differently from none.
      {
        value: 150,
        type: "integer",
        unit: "currency_minor/count",
        currency: "EUR",
      },
      { value: 150, type: "integer", unit: "EUR_minor", currency: "EUR" },
      { value: 150, type: "integer", unit: "EUR_minor" },
      {
        value: "0.01",
        type: "decimal",
        unit: "currency/currency_minor",
        currency: "EUR",
      },
      { value: 3, type: "integer", unit: "clicks/currency", currency: "EUR" },
      { value: 2, type: "integer", unit: "JPY_minor/EUR_minor" },
      {
        value: "0.5",
        type: "decimal",
        unit: "currency_minor/count/currency_minor",
        currency: "EUR",
      },
    ];
    for (const cell of cells)
      for (const single of [false, true])
        expect(
          formatMeasureCell(cell, {
            ...en,
            single,
            format: effectiveFormat(cell),
          }),
        ).toBe(formatMeasureCell(cell, { ...en, single }));
  });
  it("covers every kind in the shared vectors", () => {
    const vectors = JSON.parse(
      readFileSync(
        new URL("../test-vectors/field-formats.json", import.meta.url),
        "utf8",
      ),
    ) as { cases: Array<{ format?: FieldFormat }> };
    expect(
      new Set(vectors.cases.flatMap((c) => (c.format ? [c.format.kind] : [])))
        .size,
    ).toBe(5);
  });
});

describe("plainDecimalText", () => {
  it.each([
    [0, "0"],
    [-0, "0"],
    [1e21, "1000000000000000000000"],
    [1.5e-7, "0.00000015"],
    [-1.25e-10, "-0.000000000125"],
    [123.456, "123.456"],
    [2.5e22, "25000000000000000000000"],
  ])("%s → %s", (value, text) => {
    expect(plainDecimalText(value)).toBe(text);
  });
});
