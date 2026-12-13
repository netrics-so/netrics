/**
 * How a pasted column is read (`columnReading`), and that a text the
 * readings still possible read differently is never read by a guess.
 */
import { describe, expect, it } from "vitest";
import type { DataType, Locale } from "@netrics/domain";
import { columnReading, importPasted } from "./reference-import";
import { pasteBlock } from "./reference-column";
import { answerReading } from "./reference-question";
import { readCell } from "./reference-reading";

/** Each value read as its column is: the stored text, or null when marked. */
function read(values: string[], type: DataType, locale: Locale) {
  const column = columnReading(values, type, locale);
  return values.map((value) => {
    const cell = readCell(type, value, locale, { ...column, raw: true });
    return cell.read ? cell.text : null;
  });
}

describe("a pasted column's reading", () => {
  it.each<[string, string[], DataType, Locale, (string | null)[]]>([
    ["a German grouped number alone", ["1.234"], "decimal", "de", [null]],
    ["the same in English", ["1.234"], "decimal", "en", [null]],
    ["three-decimal values", ["1.000", "2.250"], "decimal", "de", [null, null]],
    ["as a whole number", ["1.234"], "integer", "de", [null]],
    ["as a number", ["1,234"], "number", "en", [null]],
    [
      "a decimal comma settles it",
      ["1.234", "2,5"],
      "decimal",
      "de",
      ["1234", "2.5"],
    ],
    [
      "a decimal point settles it",
      ["1.234", "0.5"],
      "decimal",
      "de",
      ["1.234", "0.5"],
    ],
    [
      "two groups settle it",
      ["1.234", "1.234.567"],
      "integer",
      "en",
      ["1234", "1234567"],
    ],
    [
      "both separators present: neither reading reads all",
      ["0.5", "0,5", "1.234"],
      "decimal",
      "de",
      [null, "0.5", null],
    ],
    [
      "values that read the same either way are read",
      ["1.234", "12", "-7"],
      "integer",
      "de",
      [null, "12", "-7"],
    ],
    [
      "1e3 says nothing about the separator",
      ["1.234", "1e3"],
      "number",
      "en",
      [null, "1000"],
    ],
    [
      "a whole-number column's 1.234 beside 0.5 is no whole number",
      ["1.234", "0.5"],
      "integer",
      "de",
      [null, null],
    ],
    [
      "slashed dates fit both orders",
      ["01/02/2026", "03/03/2026"],
      "date",
      "en",
      [null, "2026-03-03"],
    ],
    [
      "a day past 12 settles the order",
      ["01/02/2026", "13/02/2026"],
      "date",
      "en",
      ["2026-02-01", "2026-02-13"],
    ],
    [
      "dotted and ISO dates read one way",
      ["01.02.2026", "2026-02-01"],
      "date",
      "en",
      ["2026-02-01", "2026-02-01"],
    ],
    [
      "true, wahr, yes and 1 are booleans",
      ["WAHR", "falsch", "yes", "0", "maybe"],
      "boolean",
      "en",
      ["true", "false", "true", "false", null],
    ],
  ])("%s", (_name, values, type, locale, expected) => {
    expect(read(values, type, locale)).toEqual(expected);
  });

  it("an answer stands for every later type of the column", () => {
    expect(
      columnReading(["1.234"], "integer", "de", { decimalSeparator: "." }),
    ).toEqual({ reading: { decimalSeparator: "." }, others: [] });
    expect(
      columnReading(["01/02/2026"], "timestamp", "en", { dateOrder: "dmy" }),
    ).toEqual({ reading: { dateOrder: "dmy" }, others: [] });
  });

  it("a pasted table marks what reads in two ways and keeps its text", () => {
    const table = importPasted("Code;Menge\nA;1.234\nB;5", "de", [])!;
    expect(table.fields[1]!.type).toBe("integer");
    expect(table.rows.map((row) => row.cells[1])).toEqual(["1.234", "5"]);
    expect(table.rows.map((row) => row.unread)).toEqual([[1], undefined]);
    expect(table.pasted.readings[table.fields[1]!.id]!.others).toEqual([
      { decimalSeparator: "." },
    ]);
  });

  it("an answer is for the text it was given for: later text it would decide is asked about again", () => {
    const table = importPasted("Code;Menge\nA;1.234\nB;5.678\nC;12", "de", [])!;
    const field = table.fields[1]!;
    const said = answerReading(
      table.rows,
      1,
      field,
      { decimalSeparator: "," },
      "de",
      table.pasted,
    );
    expect(said.rows.map((row) => row.cells[1])).toEqual([
      "1234",
      "5678",
      "12",
    ]);
    /** A block pasted into new rows under the table. */
    const later = (block: string[]) => {
      const next = pasteBlock(
        said.rows,
        table.fields,
        { row: 3, column: 1 },
        block.map((text) => [text]),
        "de",
        said.pasted,
      );
      return {
        cells: next.rows.map((row) => (row.unread ? null : row.cells[1])),
        answer: next.pasted.chosen[field.id],
        open: next.pasted.readings[field.id]!.others.length > 0,
      };
    };
    // More values that read in two ways: not read by the old answer.
    // They are marked and the field asks again; the first three keep
    // what the answer made them.
    expect(later(["9.999", "8.888"])).toEqual({
      cells: ["1234", "5678", "12", null, null],
      answer: undefined,
      open: true,
    });
    // Values that are the same either way join without a question.
    expect(later(["15", "-7"])).toEqual({
      cells: ["1234", "5678", "12", "15", "-7"],
      answer: { decimalSeparator: "," },
      open: false,
    });
    // From an English sheet: 1,234,567 is no number with a decimal comma,
    // so the block's own values say what 2,345 is.
    expect(later(["2,345", "1,234,567"])).toEqual({
      cells: ["1234", "5678", "12", "2345", "1234567"],
      answer: undefined,
      open: false,
    });
  });
});
