import { describe, expect, it } from "vitest";
import {
  executePreparation,
  type DataTable,
  type PreparationGraph,
} from "@netrics/domain";
import {
  appendPreparation,
  cellProblem,
  importedColumnCells,
  inferEnteredTable,
  parseEnteredTable,
  referenceCellValue,
} from "./data-editing";
import {
  detectColumnTypes,
  detectedCasts,
  detectedReading,
  detectTypeSteps,
} from "./type-detection";

// A German export: semicolons, decimal commas, dotted dates, ja/nein and an
// ID column with leading zeros (#958).
const german = [
  "ID;Menge;Preis;Datum;Aktiv;Stadt",
  "007;12;1.234,50;01.02.2026;ja;Berlin",
  "010;3;0,99;13.02.2026;nein;Köln",
  "120;;12,00;28.02.2026;ja;",
].join("\n");

describe("pasted tables infer their types (#958)", () => {
  it("reads a German table in German", () => {
    const table = inferEnteredTable(parseEnteredTable(german), "de");
    expect(table.fields.map((field) => field.type)).toEqual([
      "string",
      "integer",
      "decimal",
      "date",
      "boolean",
      "string",
    ]);
    expect(table.rows[0]).toEqual([
      "007",
      "12",
      "1234.50",
      "2026-02-01",
      "true",
      "Berlin",
    ]);
    // The cells save as the typed values they show.
    expect(referenceCellValue("decimal", table.rows[1]![2]!, true)).toBe(
      "0.99",
    );
    expect(referenceCellValue("boolean", table.rows[1]![4]!, true)).toBe(false);
    expect(referenceCellValue("integer", table.rows[2]![1]!, true)).toBeNull();
    expect(table.inferences[2]).toMatchObject({
      confidence: "certain",
      reading: { decimalSeparator: "," },
    });
  });
  it("reads decimal commas in English too, when the values say so", () => {
    const table = inferEnteredTable(parseEnteredTable(german), "en");
    expect(table.fields[2]!.type).toBe("decimal");
    expect(table.rows[0]![2]).toBe("1234.50");
  });
  it("reads an English table with ISO dates, points and true/false", () => {
    const table = inferEnteredTable(
      parseEnteredTable(
        "id,count,price,day,active,at\n001,1,2.5,2026-02-01,true,2026-02-01T10:00:00Z\n002,2,3,2026-02-02,false,2026-02-02T11:00:00Z",
      ),
      "en",
    );
    expect(table.fields.map((field) => field.type)).toEqual([
      "string",
      "integer",
      "decimal",
      "date",
      "boolean",
      "timestamp",
    ]);
  });
  it("reads the pasted text again for a changed type", () => {
    const raw = ["1.234,50", "0,99"];
    expect(importedColumnCells(raw, "string", "de").cells).toEqual(raw);
    expect(importedColumnCells(raw, "number", "de").cells).toEqual([
      "1234.5",
      "0.99",
    ]);
    expect(importedColumnCells(raw, "integer", "de")).toMatchObject({
      cells: raw,
      failure: { index: 0, value: "1.234,50" },
    });
    expect(importedColumnCells(['"quoted"'], "string", "en").cells).toEqual([
      '"\\"quoted\\""',
    ]);
  });
});

describe("Detect types in preparations (#958)", () => {
  const source: DataTable = {
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "amount", name: "Amount", type: "string", nullable: true },
      { id: "day", name: "Day", type: "string", nullable: true },
      { id: "n", name: "N", type: "integer", nullable: true },
    ],
    rows: [
      { id: "007", amount: "1.234,50", day: "01.02.2026", n: 1 },
      { id: "010", amount: "0,99", day: "13.02.2026", n: 2 },
    ],
  };
  it("suggests a type per text column and casts with its reading", () => {
    const columns = detectColumnTypes(source.fields, source.rows, "de");
    expect(
      columns.map((column) => [column.field.id, column.inference.type]),
    ).toEqual([
      ["id", "string"],
      ["amount", "decimal"],
      ["day", "date"],
    ]);
    const steps = detectTypeSteps(
      "f_detect",
      "src",
      columns.map((column) => ({
        fieldId: column.field.id,
        type: column.inference.type,
        reading: column.inference.reading,
      })),
      "reject",
    );
    expect(steps.map((step) => step.type === "cast" && step.fieldId)).toEqual([
      "amount",
      "day",
    ]);
    const base: PreparationGraph = {
      version: 1,
      nodes: [{ id: "src", type: "source", datasetId: "s" }],
      outputs: ["src"],
    };
    const graph = appendPreparation(base, steps, "src");
    const result = executePreparation(graph, new Map([["s", source]]));
    expect(result.outputs.src!.rows[0]).toEqual({
      id: "007",
      amount: "1234.50",
      day: "2026-02-01",
      n: 1,
    });
    expect(
      result.outputs.src!.fields.map((field) => [field.id, field.type]),
    ).toEqual([
      ["id", "string"],
      ["amount", "decimal"],
      ["day", "date"],
      ["n", "integer"],
    ]);
  });
  it("detects German scientific notation in every language, and never reads it a thousand times too large", () => {
    const readings: DataTable = {
      fields: [{ id: "v", name: "V", type: "string", nullable: false }],
      rows: [{ v: "1,234E+03" }, { v: "2,500E+01" }],
    };
    for (const locale of ["de", "en"] as const) {
      const columns = detectColumnTypes(readings.fields, readings.rows, locale);
      expect(columns[0]!.inference).toMatchObject({
        type: "number",
        confidence: "certain",
        reading: { decimalSeparator: "," },
      });
      const result = executePreparation(
        appendPreparation(
          {
            version: 1,
            nodes: [{ id: "src", type: "source", datasetId: "s" }],
            outputs: ["src"],
          },
          detectTypeSteps(
            "f_detect",
            "src",
            detectedCasts(columns, {}, locale),
            "reject",
          ),
          "src",
        ),
        new Map([["s", readings]]),
      );
      expect(Object.values(result.outputs)[0]!.rows).toEqual([
        { v: 1234 },
        { v: 25 },
      ]);
    }
    // Beside a value with a decimal point no reading reads both: the
    // column stays text, and the hint names the value that kept it out.
    const mixed = detectColumnTypes(
      readings.fields,
      [{ v: "1.5" }, { v: "2.5" }, { v: "1,234e3" }],
      "en",
    );
    expect(mixed[0]!.inference).toMatchObject({
      type: "string",
      nearMiss: { index: 2, value: "1,234e3" },
    });
    expect(detectedReading(mixed[0]!, "number", "en")).toMatchObject({
      ok: false,
      index: 2,
      value: "1,234e3",
    });
  });
  it("names the row and value a chosen type does not read", () => {
    const [id] = detectColumnTypes(source.fields, source.rows, "de");
    expect(detectedReading(id!, "date", "de")).toMatchObject({
      ok: false,
      index: 0,
      value: "007",
    });
  });
  it("casts a type some values do not read with the reading that read most", () => {
    const prices: DataTable = {
      fields: [
        { id: "amount", name: "Amount", type: "string", nullable: false },
      ],
      rows: [{ amount: "1,50" }, { amount: "2,75" }, { amount: "unknown" }],
    };
    for (const locale of ["de", "en"] as const) {
      const columns = detectColumnTypes(prices.fields, prices.rows, locale);
      expect(columns[0]!.inference.type).toBe("string");
      const casts = detectedCasts(columns, { amount: "decimal" }, locale);
      expect(casts).toEqual([
        {
          fieldId: "amount",
          type: "decimal",
          reading: { decimalSeparator: "," },
        },
      ]);
      // The hint names the same row the cast fails on.
      expect(detectedReading(columns[0]!, "decimal", locale)).toMatchObject({
        index: 2,
        value: "unknown",
      });
      const run = (onError: "reject" | "null") =>
        executePreparation(
          appendPreparation(
            {
              version: 1,
              nodes: [{ id: "src", type: "source", datasetId: "s" }],
              outputs: ["src"],
            },
            detectTypeSteps("f_detect", "src", casts, onError),
            "src",
          ),
          new Map([["s", prices]]),
        );
      const lenient = run("null");
      expect(lenient.outputs.src!.rows).toEqual([
        { amount: "1.50" },
        { amount: "2.75" },
        { amount: null },
      ]);
      expect(lenient.rejectedRows).toBe(1);
      expect(() => run("reject")).toThrow("data_cast_invalid: amount");
    }
  });
  it("keeps the language's separator for rows beyond the sample (de)", () => {
    const counts: DataTable = {
      fields: [{ id: "n", name: "N", type: "string", nullable: false }],
      rows: [{ n: "12" }, { n: "3" }],
    };
    const columns = detectColumnTypes(counts.fields, counts.rows, "de");
    expect(detectedCasts(columns, {}, "de")).toEqual([
      { fieldId: "n", type: "integer", reading: { decimalSeparator: "," } },
    ]);
  });
});

describe("pasted cells after a type change (#958)", () => {
  it("converts every value the best reading reads and names the rest", () => {
    expect(importedColumnCells(["ja", "nein", "jaa"], "boolean", "de")).toEqual(
      {
        cells: ["true", "false", "jaa"],
        reading: {},
        failure: { index: 2, value: "jaa" },
      },
    );
  });
  it("names a cell that will not save from the cells as they are", () => {
    expect(cellProblem("boolean", ["true", "jaa"])).toEqual({
      index: 1,
      value: "jaa",
    });
    // Edited or removed, the problem is gone.
    expect(cellProblem("boolean", ["true", "false"])).toBeUndefined();
    expect(cellProblem("boolean", ["true"])).toBeUndefined();
    expect(cellProblem("date", ["2026-02-30"])).toEqual({
      index: 0,
      value: "2026-02-30",
    });
    expect(cellProblem("string", ["anything"])).toBeUndefined();
  });
});
