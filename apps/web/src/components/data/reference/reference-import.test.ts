/**
 * How a pasted column is read (`columnReading`), and that a text the
 * readings still possible read differently is never read by a guess.
 */
import { describe, expect, it } from "vitest";
import type { DataField, DataType, Locale } from "@netrics/domain";
import { columnReading, importPasted, NO_PASTE } from "./reference-import";
import { pasteBlock, removeColumn } from "./reference-column";
import { referencePayload, tableIntegrity } from "./reference-logic";
import { answerReading } from "./reference-question";
import { readCell } from "./reference-reading";

const NO_TABLE = { saved: [], taken: [] };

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
    const table = importPasted("Code;Menge\nA;1.234\nB;5", "de", NO_TABLE)!;
    expect(table.fields[1]!.type).toBe("integer");
    expect(table.rows.map((row) => row.cells[1])).toEqual(["1.234", "5"]);
    expect(table.rows.map((row) => row.unread)).toEqual([[1], undefined]);
    expect(table.pasted.readings[table.fields[1]!.id]!.others).toEqual([
      { decimalSeparator: "." },
    ]);
  });

  it("an answer is for the text it was given for: later text it would decide is asked about again", () => {
    const table = importPasted(
      "Code;Menge\nA;1.234\nB;5.678\nC;12",
      "de",
      NO_TABLE,
    )!;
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

/**
 * "Paste a table" over a table pasted before (#1206): saved fields
 * named like a pasted column keep their ids; every other column gets an
 * id the table does not have and never had in the session, so no two
 * fields share one and no saved id moves to another column.
 */
describe("a pasted table's field ids (#1206)", () => {
  // A table saved from an earlier paste: positional ids, as the old
  // parser gave them.
  const saved: DataField[] = [
    { id: "column_0", name: "Country", type: "string", nullable: false },
    { id: "column_1", name: "Rate", type: "string", nullable: true },
  ];
  /** Each record a save would send, by field name. */
  function stored(table: NonNullable<ReturnType<typeof importPasted>>) {
    const { definition, records } = referencePayload({
      initial: undefined,
      key: "reference_rates",
      name: "Rates",
      version: 2,
      keyFields: [table.fields[0]!.id],
      retentionDays: null,
      fields: table.fields,
      rows: table.rows,
    });
    return records.map((record) =>
      Object.fromEntries(
        definition.fields.map((field) => [field.name, record.values[field.id]]),
      ),
    );
  }

  it("a column added in front: unique ids, saved ids stay with their names, every value under its own field", () => {
    const table = importPasted(
      "Code;Country;Rate\nDE;Germany;19\nFR;France;20",
      "en",
      { saved, taken: saved.map((field) => field.id) },
    )!;
    const ids = table.fields.map((field) => field.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.slice(1)).toEqual(["column_0", "column_1"]);
    expect(ids[0]).not.toMatch(/^column_/);
    expect(stored(table)).toEqual([
      { Code: "DE", Country: "Germany", Rate: "19" },
      { Code: "FR", Country: "France", Rate: "20" },
    ]);
  });

  it("a column replaced: the new column does not get the id of the one it replaced", () => {
    const table = importPasted("Country;Region\nGermany;Bavaria", "en", {
      saved,
      taken: saved.map((field) => field.id),
    })!;
    expect(table.fields[0]!.id).toBe("column_0");
    expect(table.fields[1]!.id).not.toBe("column_1");
    expect(stored(table)).toEqual([{ Country: "Germany", Region: "Bavaria" }]);
  });

  it("an id the table has or had in the session is never given again", () => {
    const taken = ["column_0", "column_1", "f_gone"];
    for (let run = 0; run < 20; run++) {
      const table = importPasted("A;B;C\n1;2;3", "en", { saved: [], taken })!;
      for (const field of table.fields) expect(taken).not.toContain(field.id);
      expect(new Set(table.fields.map((field) => field.id)).size).toBe(3);
    }
  });

  it("pasted twice over a saved table: no two fields share an id", () => {
    const first = importPasted("Code;Country\nDE;Germany", "en", {
      saved,
      taken: saved.map((field) => field.id),
    })!;
    const second = importPasted(
      "Region;Code;Country;Rate\nNorth;DE;Germany;19",
      "en",
      {
        saved,
        taken: [...saved, ...first.fields].map((field) => field.id),
      },
    )!;
    const ids = second.fields.map((field) => field.id);
    expect(new Set(ids).size).toBe(4);
    expect(stored(second)).toEqual([
      { Region: "North", Code: "DE", Country: "Germany", Rate: "19" },
    ]);
  });
});

/**
 * Removing a field removes exactly that field's cells (#1206), and a
 * table whose fields and cells disagree is never saved.
 */
describe("removing a field, and a table's integrity (#1206)", () => {
  const fields: DataField[] = [
    { id: "code", name: "Code", type: "string", nullable: false },
    { id: "country", name: "Country", type: "string", nullable: true },
    { id: "rate", name: "Rate", type: "decimal", nullable: true },
  ];
  const rows = [
    { key: "r1", cells: ["DE", "Germany", "19"] },
    { key: "r2", cells: ["FR", "France", "20.5"] },
  ];

  it("removes the field at its column, its cells and nothing else, even beside a field that shares its id", () => {
    const shared = fields.map((field, at) =>
      at === 0 ? { ...field, id: "country" } : field,
    );
    const next = removeColumn(
      { fields: shared, rows, pasted: NO_PASTE, keyFields: ["country"] },
      0,
    );
    expect(next.fields.map((field) => field.name)).toEqual(["Country", "Rate"]);
    expect(next.rows.map((row) => row.cells)).toEqual([
      ["Germany", "19"],
      ["France", "20.5"],
    ]);
    // The other field with that id is still the key.
    expect(next.keyFields).toEqual(["country"]);
    expect(tableIntegrity(next.fields, next.rows)).toBeUndefined();
  });

  it("names the fields that share an id, and the field whose cells are missing", () => {
    expect(tableIntegrity(fields, rows)).toBeUndefined();
    expect(
      tableIntegrity(
        fields.map((field, at) =>
          at === 0 ? { ...field, id: "country" } : field,
        ),
        rows,
      ),
    ).toEqual({ kind: "sharedId", field: "Code", other: "Country" });
    expect(
      tableIntegrity(fields, [
        rows[0]!,
        { key: "r2", cells: ["FR", "France"] },
      ]),
    ).toEqual({ kind: "cells", row: 1, field: "Rate" });
    expect(
      tableIntegrity(fields, [
        { key: "r1", cells: ["DE", "Germany", "19", "extra"] },
      ]),
    ).toEqual({ kind: "cells", row: 0, field: "Rate" });
  });

  it("the save payload refuses a table whose fields and cells disagree", () => {
    expect(() =>
      referencePayload({
        initial: undefined,
        key: "reference_rates",
        name: "Rates",
        version: 1,
        keyFields: ["code"],
        retentionDays: null,
        fields,
        rows: [{ key: "r1", cells: ["DE", "Germany"] }],
      }),
    ).toThrow(/Rate/);
  });
});
