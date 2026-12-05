import { describe, expect, it } from "vitest";
import {
  executePreparation,
  type DataTable,
  type PreparationGraph,
} from "./data-preparation.js";
import {
  inferColumnType,
  readText,
  readingFor,
  type InferenceAssumption,
  type InferredType,
  type TextReading,
} from "./type-inference.js";
import type { Locale } from "./i18n/locale.js";

// Type inference (#958): every non-empty value must read, the first fitting
// type of boolean, integer, decimal, number, date, timestamp wins, and an
// ambiguity is settled by the language with the assumption named.
describe("inferColumnType", () => {
  const cases: Array<{
    name: string;
    values: string[];
    locale?: Locale;
    type: InferredType;
    reading?: TextReading;
    confidence?: "certain" | "assumed" | "empty";
    assumptions?: InferenceAssumption[];
  }> = [
    { name: "integers", values: ["1", "-20", "300"], type: "integer" },
    {
      name: "integers with thousands commas (en)",
      values: ["1,234,567", "12"],
      type: "integer",
      reading: { decimalSeparator: "." },
    },
    {
      name: "integers with thousands points (de)",
      values: ["1.234.567", "12"],
      locale: "de",
      type: "integer",
      reading: { decimalSeparator: "," },
    },
    {
      name: "decimal points",
      values: ["1.5", "2.25", "3"],
      type: "decimal",
      confidence: "certain",
    },
    {
      name: "decimal commas in de",
      values: ["1,5", "2,25", "1.234,50"],
      locale: "de",
      type: "decimal",
      reading: { decimalSeparator: "," },
      confidence: "certain",
    },
    {
      name: "decimal commas decide in en too",
      values: ["1,5", "2,25"],
      locale: "en",
      type: "decimal",
      reading: { decimalSeparator: "," },
      confidence: "certain",
    },
    {
      name: "decimal points decide in de too",
      values: ["1.5", "2.25"],
      locale: "de",
      type: "decimal",
      reading: { decimalSeparator: "." },
      confidence: "certain",
    },
    {
      name: "1.234 alone is a thousands point in de, assumed",
      values: ["1.234", "5.000"],
      locale: "de",
      type: "integer",
      confidence: "assumed",
      assumptions: ["decimal_separator"],
    },
    {
      name: "1.234 alone is a decimal point in en, assumed",
      values: ["1.234", "5.000"],
      locale: "en",
      type: "decimal",
      confidence: "assumed",
      assumptions: ["decimal_separator"],
    },
    {
      name: "1,234 alone is thousands in en, assumed",
      values: ["1,234"],
      locale: "en",
      type: "integer",
      confidence: "assumed",
      assumptions: ["decimal_separator"],
    },
    {
      name: "mixed separators are text",
      values: ["1,5", "2.5"],
      type: "string",
    },
    {
      name: "exponents make numbers",
      values: ["1e5", "2.5E-3", "7"],
      type: "number",
    },
    {
      name: "leading zeros stay text (IDs)",
      values: ["007", "012", "100"],
      type: "string",
    },
    { name: "a single zero is a number", values: ["0", "10"], type: "integer" },
    { name: "0.5 is a decimal", values: ["0.5", "-0.25"], type: "decimal" },
    {
      name: "plus signs stay text (phone numbers)",
      values: ["+4930123", "+4940123"],
      type: "string",
    },
    {
      name: "integers beyond the safe range are decimals",
      values: ["123456789012345678901"],
      type: "decimal",
    },
    {
      name: "whole numbers beyond exact precision stay text, never floats",
      values: ["9".repeat(39)],
      type: "string",
    },
    {
      name: "a nonzero value that underflows to 0 stays text",
      values: ["1e-400", "2"],
      type: "string",
    },
    {
      name: "zero with an exponent is zero",
      values: ["0e5", "1e3"],
      type: "number",
    },
    {
      name: "whole numbers keep the language's separator for later rows (de)",
      values: ["12", "3"],
      locale: "de",
      type: "integer",
      reading: { decimalSeparator: "," },
    },
    {
      name: "booleans in words",
      values: ["true", "FALSE", "yes", "No", "ja", "nein"],
      type: "boolean",
      confidence: "certain",
    },
    {
      name: "0 and 1 are yes/no, assumed",
      values: ["1", "0", "1"],
      type: "boolean",
      confidence: "assumed",
      assumptions: ["boolean_digits"],
    },
    {
      name: "only 1 is a number",
      values: ["1", "1"],
      type: "integer",
    },
    {
      name: "booleans and other words are text",
      values: ["yes", "maybe"],
      type: "string",
    },
    {
      name: "ISO dates",
      values: ["2026-02-01", "2026-12-31"],
      type: "date",
      confidence: "certain",
    },
    {
      name: "dotted dates are day first in de, certainly",
      values: ["01.02.2026", "1.3.2026"],
      locale: "de",
      type: "date",
      reading: { dateOrder: "dmy" },
      confidence: "certain",
      assumptions: [],
    },
    {
      name: "dotted dates are day first in en too",
      values: ["01.02.2026", "1.3.2026"],
      locale: "en",
      type: "date",
      confidence: "certain",
    },
    {
      name: "dotted and slashed dates each keep their convention",
      values: ["13.02.2026", "12/31/2026"],
      locale: "en",
      type: "date",
      reading: { dateOrder: "mdy" },
      confidence: "certain",
    },
    {
      name: "dotted dates with a day above 12 are certain",
      values: ["01.02.2026", "13.02.2026"],
      locale: "de",
      type: "date",
      reading: { dateOrder: "dmy" },
      confidence: "certain",
    },
    {
      name: "slashed dates are day first in de",
      values: ["01/02/2026"],
      locale: "de",
      type: "date",
      reading: { dateOrder: "dmy" },
      confidence: "assumed",
    },
    {
      name: "slashed dates read month first in en when the data says so",
      values: ["01/02/2026", "12/31/2026"],
      locale: "en",
      type: "date",
      reading: { dateOrder: "mdy" },
      confidence: "certain",
    },
    {
      name: "slashed dates read day first in en when the data says so",
      values: ["01/02/2026", "31/12/2026"],
      locale: "en",
      type: "date",
      reading: { dateOrder: "dmy" },
      confidence: "certain",
    },
    {
      name: "ambiguous slashed dates stay text in en",
      values: ["01/02/2026", "03/04/2026"],
      locale: "en",
      type: "string",
    },
    {
      name: "impossible dates are text",
      values: ["2026-02-30"],
      type: "string",
    },
    {
      name: "two-digit years are text",
      values: ["01.02.26"],
      type: "string",
    },
    {
      name: "timestamps with a zone",
      values: ["2026-02-01T10:00:00Z", "2026-02-01T12:00:00+02:00"],
      type: "timestamp",
      confidence: "certain",
    },
    {
      name: "timestamps without a zone are UTC, assumed",
      values: ["2026-02-01 10:00", "13.02.2026 08:30:15"],
      locale: "de",
      type: "timestamp",
      confidence: "assumed",
      assumptions: ["time_zone"],
    },
    {
      name: "dates and timestamps together are timestamps",
      values: ["2026-02-01", "2026-02-02T10:00:00Z"],
      type: "timestamp",
    },
    {
      name: "empty values are ignored",
      values: ["", "12", "  "],
      type: "integer",
    },
    {
      name: "no values is text",
      values: ["", " "],
      type: "string",
      confidence: "empty",
    },
    { name: "years are integers", values: ["2025", "2026"], type: "integer" },
    { name: "text", values: ["Berlin", "Hamburg"], type: "string" },
    {
      name: "percent and currency signs stay text",
      values: ["12 %", "€ 5"],
      type: "string",
    },
  ];
  it.each(cases)("$name", (test) => {
    const result = inferColumnType(test.values, test.locale ?? "en");
    expect(result.type).toBe(test.type);
    if (test.reading) expect(result.reading).toEqual(test.reading);
    if (test.confidence) expect(result.confidence).toBe(test.confidence);
    if (test.assumptions) expect(result.assumptions).toEqual(test.assumptions);
  });
  it("names the value that kept a mostly numeric column text", () => {
    const result = inferColumnType(["1", "2", "", "3a", "4"], "en");
    expect(result).toMatchObject({
      type: "string",
      nearMiss: { type: "integer", index: 3, value: "3a" },
    });
  });
  it("says when en kept dates text because of their order", () => {
    expect(inferColumnType(["01/02/2026"], "en").ambiguousDates).toBe(true);
  });
});

describe("readText", () => {
  const cases: Array<[string, InferredType, TextReading, unknown]> = [
    ["1.234,56", "decimal", { decimalSeparator: "," }, "1234.56"],
    ["1,234.56", "decimal", {}, "1234.56"],
    ["-0,50", "decimal", { decimalSeparator: "," }, "-0.50"],
    ["-0", "decimal", {}, "0"],
    ["1.234", "integer", { decimalSeparator: "," }, 1234],
    ["1.234", "number", {}, 1.234],
    ["1e3", "number", {}, 1000],
    ["1e3", "number", { decimalSeparator: "," }, undefined],
    ["Ja", "boolean", {}, true],
    ["0", "boolean", {}, false],
    ["constructor", "boolean", {}, undefined],
    ["01.02.2026", "date", { dateOrder: "dmy" }, "2026-02-01"],
    ["01.02.2026", "date", { dateOrder: "mdy" }, "2026-02-01"],
    ["01/02/2026", "date", { dateOrder: "mdy" }, "2026-01-02"],
    ["01/02/2026", "date", { dateOrder: "dmy" }, "2026-02-01"],
    ["9".repeat(39), "number", {}, undefined],
    ["9".repeat(17), "number", {}, undefined],
    ["9".repeat(17) + ".5", "number", {}, 1e17],
    ["1e-400", "number", {}, undefined],
    ["1e400", "number", {}, undefined],
    ["29.02.2025", "date", {}, undefined],
    ["2026-02-01 23:30", "timestamp", {}, "2026-02-01T23:30:00Z"],
    [
      "2026-02-01T00:30:00.123+01:00",
      "timestamp",
      {},
      "2026-01-31T23:30:00.123Z",
    ],
    ["2026-02-01", "timestamp", {}, "2026-02-01T00:00:00Z"],
    ["24:00", "timestamp", {}, undefined],
    ["007", "integer", {}, undefined],
    ["0.123", "integer", { decimalSeparator: "," }, undefined],
  ];
  it.each(cases)("%s as %s %j", (text, type, reading, expected) => {
    const result = readText(text, type, reading);
    expect(result.ok ? result.value : undefined).toEqual(expected);
  });
  it("prefers the language's reading and marks a different other one", () => {
    expect(readingFor(["1.234"], "decimal", "en")).toMatchObject({
      ok: true,
      reading: { decimalSeparator: "." },
      assumed: true,
    });
    // A type some values do not read still names the reading that read most.
    expect(readingFor(["1,50", "2,75", "unknown"], "decimal", "de")).toEqual({
      ok: false,
      reading: { decimalSeparator: "," },
      index: 2,
      value: "unknown",
      read: 2,
    });
    expect(readingFor(["1,50", "2,75", "unknown"], "decimal", "en")).toEqual({
      ok: false,
      reading: { decimalSeparator: "," },
      index: 2,
      value: "unknown",
      read: 2,
    });
    expect(readingFor(["1,5"], "decimal", "en")).toMatchObject({
      ok: true,
      reading: { decimalSeparator: "," },
      assumed: false,
    });
  });
});

describe("cast with a reading", () => {
  const source: DataTable = {
    fields: [
      { id: "amount", name: "Amount", type: "string", nullable: false },
      { id: "day", name: "Day", type: "string", nullable: false },
    ],
    rows: [
      { amount: "1.234,50", day: "01.02.2026" },
      { amount: "", day: "13.02.2026" },
    ],
  };
  const graph = (
    read: TextReading | undefined,
    onError: "reject" | "null" = "reject",
  ): PreparationGraph => ({
    version: 1,
    nodes: [
      { id: "source", type: "source", datasetId: "s" },
      {
        id: "amount",
        type: "cast",
        input: "source",
        fieldId: "amount",
        to: "decimal",
        onError,
        ...(read ? { read } : {}),
      },
      {
        id: "day",
        type: "cast",
        input: "amount",
        fieldId: "day",
        to: "date",
        onError,
        ...(read ? { read } : {}),
      },
    ],
    outputs: ["day"],
  });
  it("reads decimal commas and dotted dates, empty text as no value", () => {
    const result = executePreparation(
      graph({ decimalSeparator: ",", dateOrder: "dmy" }),
      new Map([["s", source]]),
    );
    expect(result.outputs.day!.rows).toEqual([
      { amount: "1234.50", day: "2026-02-01" },
      { amount: null, day: "2026-02-13" },
    ]);
    expect(result.outputs.day!.fields[0]).toMatchObject({
      type: "decimal",
      nullable: true,
    });
  });
  it("still fails without a reading, naming the column", () => {
    expect(() =>
      executePreparation(graph(undefined), new Map([["s", source]])),
    ).toThrow("decimal_invalid: amount");
  });
  it("names the column of a value the reading does not read", () => {
    expect(() =>
      executePreparation(
        graph({ decimalSeparator: "." }),
        new Map([["s", source]]),
      ),
    ).toThrow("data_cast_invalid: amount");
    const lenient = executePreparation(
      graph({ decimalSeparator: "." }, "null"),
      new Map([["s", source]]),
    );
    expect(lenient.rejectedRows).toBe(1);
  });
  it("refuses a number that underflows to 0 or a whole number beyond exact precision", () => {
    for (const text of ["1e-400", "9".repeat(39)]) {
      const table: DataTable = {
        fields: [{ id: "n", name: "N", type: "string", nullable: false }],
        rows: [{ n: text }],
      };
      expect(() =>
        executePreparation(
          {
            version: 1,
            nodes: [
              { id: "source", type: "source", datasetId: "s" },
              {
                id: "cast",
                type: "cast",
                input: "source",
                fieldId: "n",
                to: "number",
                onError: "reject",
                read: {},
              },
            ],
            outputs: ["cast"],
          },
          new Map([["s", table]]),
        ),
      ).toThrow("data_cast_invalid: n");
    }
  });
  it("is for text only", () => {
    const numbers: DataTable = {
      fields: [{ id: "n", name: "N", type: "integer", nullable: false }],
      rows: [{ n: 1 }],
    };
    expect(() =>
      executePreparation(
        {
          version: 1,
          nodes: [
            { id: "source", type: "source", datasetId: "s" },
            {
              id: "cast",
              type: "cast",
              input: "source",
              fieldId: "n",
              to: "decimal",
              onError: "reject",
              read: {},
            },
          ],
          outputs: ["cast"],
        },
        new Map([["s", numbers]]),
      ),
    ).toThrow("preparation_cast_read_invalid");
  });
});
