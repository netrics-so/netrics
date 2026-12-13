import { describe, expect, it } from "vitest";
import {
  executePreparation,
  type PreparationGraph,
} from "./data-preparation.js";
import {
  inferColumnType,
  readText,
  readingFor,
  type TextReading,
} from "./type-inference.js";

// The number grammar of readText (see numberText): the grouping separator
// stands only between groups of three digits of a whole part, a grouped
// whole part takes no exponent, and both decimal conventions read one.
const point: TextReading = { decimalSeparator: "." };
const comma: TextReading = { decimalSeparator: "," };
const number = (text: string, reading: TextReading) => {
  const read = readText(text, "number", reading);
  return read.ok ? read.value : undefined;
};

describe("the number grammar", () => {
  it.each<[string, unknown, unknown]>([
    // text, with a decimal point, with a decimal comma
    ["1e3", 1000, 1000],
    ["1E+03", 1000, 1000],
    ["-2e-2", -0.02, -0.02],
    ["1.5e3", 1500, undefined],
    ["1,5e3", undefined, 1500],
    // German scientific notation: never 1234 thousands.
    ["1,234E+03", undefined, 1234],
    ["2,500E+01", undefined, 25],
    ["1,234e3", undefined, 1234],
    // And the English one in a German reading.
    ["1.234E+03", 1234, undefined],
    ["1.234e3", 1234, undefined],
    // A grouped whole part with an exponent is no number in either.
    ["1,234.5e3", undefined, undefined],
    ["1.234,5e3", undefined, undefined],
    ["1,234,567e2", undefined, undefined],
    // Groups of three after a first group of one to three digits.
    ["1,234", 1234, 1.234],
    ["1.234", 1.234, 1234],
    ["12,345,678", 12345678, undefined],
    ["1,23", undefined, 1.23],
    ["1,2345", undefined, 1.2345],
    ["1234,567", undefined, 1234.567],
    ["1,234,56", undefined, undefined],
    ["0,123", undefined, 0.123],
    ["01,234", undefined, undefined],
    ["1,234.", undefined, undefined],
    ["1.234,5", undefined, 1234.5],
    ["1,234.5", 1234.5, undefined],
    [",5", undefined, undefined],
    ["1e", undefined, undefined],
    ["1e1234", undefined, undefined],
    ["+1e3", undefined, undefined],
  ])("%s", (text, withPoint, withComma) => {
    expect(number(text, point)).toBe(withPoint);
    expect(number(text, comma)).toBe(withComma);
  });

  it("an exponent is for floating-point numbers only, with either separator", () => {
    for (const reading of [point, comma])
      for (const type of ["integer", "decimal"] as const)
        expect(readText("1e3", type, reading).ok).toBe(false);
  });

  it("a column of German scientific notation reads with the comma in every language", () => {
    for (const locale of ["en", "de"] as const) {
      const result = readingFor(["1,234E+03", "2,500E+01"], "number", locale);
      expect(result).toMatchObject({
        ok: true,
        reading: comma,
        values: [1234, 25],
        assumed: false,
      });
      expect(inferColumnType(["1,234E+03", "2,500E+01"], locale)).toMatchObject(
        { type: "number", reading: comma, confidence: "certain" },
      );
    }
  });

  it("1e3 beside 1.234 leaves the separator to the language, as an assumption", () => {
    expect(readingFor(["1e3", "1.234"], "number", "de")).toMatchObject({
      reading: comma,
      values: [1000, 1234],
      assumed: true,
    });
    expect(readingFor(["1e3", "1.234"], "number", "en")).toMatchObject({
      reading: point,
      values: [1000, 1.234],
      assumed: true,
    });
  });
});

describe("a cast that reads text which the old grammar read differently", () => {
  const graph = (onError: "reject" | "null"): PreparationGraph => ({
    version: 1,
    nodes: [
      { id: "source", type: "source", datasetId: "s" },
      {
        id: "amount",
        type: "cast",
        input: "source",
        fieldId: "amount",
        to: "number",
        onError,
        read: point,
      },
    ],
    outputs: ["amount"],
  });
  const source = {
    fields: [
      {
        id: "amount",
        name: "Amount",
        type: "string" as const,
        nullable: false,
      },
    ],
    rows: [{ amount: "1.5e3" }, { amount: "1,234E+03" }],
  };
  it("fails the step, naming the column: 1,234E+03 is never read as 1234000", () => {
    expect(() =>
      executePreparation(graph("reject"), new Map([["s", source]])),
    ).toThrow("data_cast_invalid: amount");
  });
  it("or, where the step empties what does not read, counts the row as rejected", () => {
    const result = executePreparation(graph("null"), new Map([["s", source]]));
    expect(result.outputs.amount!.rows).toEqual([
      { amount: 1500 },
      { amount: null },
    ]);
    expect(result.rejectedRows).toBe(1);
  });
});
