/**
 * The reference editor's text that came as data (#958): a pasted table, a
 * block pasted into the grid, and a Text column's own text when it gets a
 * type. One rule reads a column of it (`columnReading`); what happens
 * when text joins or leaves a column is in reference-column.ts, the
 * question a column asks in reference-question.ts. Pure, beside the hook.
 */
import {
  readText,
  type ColumnInference,
  type DataField,
  type DataType,
  type Locale,
  type TextReading,
} from "@netrics/domain";
import {
  cellProblem,
  inferEnteredTable,
  newDataId,
  parseEnteredTable,
} from "@/lib/data-editing";
import {
  NUMERIC,
  readCell,
  writeCell,
  type ReferenceRow,
} from "./reference-reading";

/**
 * How a pasted column's text is read as its type: with `reading`, and,
 * while `others` holds a reading the values do not rule out, not at all
 * where that one gives another value (the cell is marked and the column
 * asks which is meant).
 */
export type ColumnReading = { reading: TextReading; others: TextReading[] };

/**
 * The text that came as data and is still in its cells: each row's text
 * by column (null once the cell is edited; other rows have none), so a
 * changed type or answer reads exactly that text again. Per field: how
 * its type now reads the text, the reading its user chose (kept for every
 * later type), and, for a pasted table's column, the inferred type.
 *
 * `typed`: one value typed (or pasted alone) into a number or date field
 * that holds data, kept as written (#1181 review). It never decides the
 * column's reading; every time that reading changes it is read again
 * from this text (reference-column.ts).
 */
export type Pasted = {
  inferences: Record<string, ColumnInference>;
  readings: Record<string, ColumnReading>;
  chosen: Record<string, TextReading>;
  cells: ReadonlyMap<string, readonly (string | null)[]>;
  typed: ReadonlyMap<string, readonly (string | null)[]>;
};

/** Nothing pasted. */
export const NO_PASTE: Pasted = {
  inferences: {},
  readings: {},
  chosen: {},
  cells: new Map(),
  typed: new Map(),
};

/**
 * The types whose text reads in two notations (the separators, the order
 * of day and month): the column rule is for them.
 */
export const TWO_WAYS: readonly DataType[] = [...NUMERIC, "date"];

/** The other reading of the same kind. */
export const otherReading = (reading: TextReading): TextReading =>
  reading.decimalSeparator
    ? { decimalSeparator: reading.decimalSeparator === "." ? "," : "." }
    : { dateOrder: reading.dateOrder === "mdy" ? "dmy" : "mdy" };

/** The two readings of a type, the language's first (as #958 infers). */
function candidates(
  type: DataType,
  locale: Locale,
  values: readonly string[],
): TextReading[] {
  if (NUMERIC.includes(type)) {
    const first = locale === "de" ? "," : ".";
    return [
      { decimalSeparator: first },
      { decimalSeparator: first === "." ? "," : "." },
    ];
  }
  if (type !== "date" && type !== "timestamp") return [];
  // Dotted dates are day first everywhere; slashed ones follow the language.
  const slashed = values.some((value) => /^\d{1,2}\/\d{1,2}\//.test(value));
  const first = slashed && locale === "en" ? "mdy" : "dmy";
  return [{ dateOrder: first }, { dateOrder: first === "dmy" ? "mdy" : "dmy" }];
}

/** Whether a reading reads a text as `type` (a number: of any kind). */
const reads = (value: string, type: DataType, reading: TextReading) =>
  NUMERIC.includes(type)
    ? readText(value, "number", reading).ok ||
      readText(value, "decimal", reading).ok
    : type !== "string" && type !== "json" && readText(value, type, reading).ok;

/**
 * How a column's pasted text reads as `type`. A reading the user chose
 * stands. Else the values decide: when exactly one reading reads them all
 * (a 2,5 beside 1.234), it is the reading and nothing else is possible.
 * When both do, or neither, the language's (or the one reading more
 * values) is used and the other stays possible, so a value the two read
 * differently is never read by a guess. Numbers are tried as numbers of
 * any kind: a whole-number column's 1.234 may be a decimal.
 */
export function columnReading(
  raws: readonly (string | null)[],
  type: DataType,
  locale: Locale,
  chosen: TextReading = {},
): ColumnReading {
  const numeric = NUMERIC.includes(type);
  const values = raws.flatMap((raw) => (raw?.trim() ? [raw.trim()] : []));
  const [first, second] = candidates(type, locale, values);
  if (!first || !second || type === "string" || type === "json")
    return { reading: {}, others: [] };
  if (numeric && chosen.decimalSeparator)
    return {
      reading: { decimalSeparator: chosen.decimalSeparator },
      others: [],
    };
  if (!numeric && chosen.dateOrder)
    return { reading: { dateOrder: chosen.dateOrder }, others: [] };
  const count = (reading: TextReading) =>
    values.filter((value) => reads(value, type, reading)).length;
  const [a, b] = [count(first), count(second)];
  if (a === values.length && b < a) return { reading: first, others: [] };
  if (b === values.length && a < b) return { reading: second, others: [] };
  return b > a
    ? { reading: second, others: [first] }
    : { reading: first, others: [second] };
}

/**
 * The fields of a pasted table, with their ids (#1206); the one place a
 * pasted column's id is decided. A column named like a saved field keeps
 * that field and its id, which the server, preparations and models know.
 * Any other column gets a new id that no field of the table has or had in
 * this editing session (`taken`), no saved field has and no other column
 * of the paste has, so no two fields share an id and no saved id moves to
 * another column. (The parser's `column_N` are positions, not ids.)
 */
function pastedFields(
  parsed: readonly DataField[],
  table: { saved: readonly DataField[]; taken: Iterable<string> },
): DataField[] {
  const used = new Set([...table.taken, ...table.saved.map((f) => f.id)]);
  return parsed.map((field) => {
    const kept = table.saved.find((old) => old.name === field.name);
    if (kept) return kept;
    let id = newDataId();
    while (used.has(id)) id = newDataId();
    used.add(id);
    return { ...field, id };
  });
}

/**
 * A pasted table (column names on the first line) as fields, rows and
 * what was read; null when the text is not a table. Types are inferred
 * from the values; a column named like a saved field of the table keeps
 * that field; ids as `pastedFields` decides them.
 */
export function importPasted(
  text: string,
  locale: Locale,
  table: { saved: readonly DataField[]; taken: Iterable<string> },
): { fields: DataField[]; rows: ReferenceRow[]; pasted: Pasted } | null {
  let imported: ReturnType<typeof parseEnteredTable>;
  try {
    imported = parseEnteredTable(text);
  } catch {
    return null;
  }
  const inferred = inferEnteredTable(imported, locale);
  const fields = pastedFields(inferred.fields, table);
  const columns = fields.map((field, index) =>
    columnReading(
      imported.rows.map((row) => row[index] ?? ""),
      field.type,
      locale,
    ),
  );
  // Each cell through the one reader, with its column's reading: what
  // does not read, or reads in two ways, is kept and marked.
  const rows = imported.rows.map((values) =>
    fields.reduce<ReferenceRow>(
      (row, field, column) =>
        writeCell(
          row,
          column,
          readCell(field.type, values[column] ?? "", locale, {
            ...columns[column]!,
            raw: true,
          }),
        ),
      { key: newDataId(), cells: fields.map(() => "") },
    ),
  );
  return {
    fields,
    rows,
    pasted: {
      inferences: Object.fromEntries(
        fields.map((field, index) => [field.id, inferred.inferences[index]!]),
      ),
      readings: Object.fromEntries(
        fields.map((field, index) => [field.id, columns[index]!]),
      ),
      chosen: {},
      cells: new Map(
        imported.rows.map((row, index) => [rows[index]!.key, [...row]]),
      ),
      typed: new Map(),
    },
  };
}

/**
 * The first cell of a pasted column that will not save, for the hint
 * under its field (#958): a marked cell, or one its type refuses.
 */
export function pastedFailure(
  type: DataType,
  rows: readonly ReferenceRow[],
  column: number,
): { index: number; value: string } | undefined {
  const marked = rows.findIndex((row) => row.unread?.includes(column));
  const refused = cellProblem(
    type,
    rows.map((row) => row.cells[column] ?? ""),
  );
  return marked >= 0 && (!refused || marked <= refused.index)
    ? { index: marked, value: rows[marked]!.cells[column] ?? "" }
    : refused;
}

type CellTexts = ReadonlyMap<string, readonly (string | null)[]>;

const without = (
  texts: CellTexts,
  touched: ReadonlyMap<string, readonly number[]>,
): CellTexts =>
  new Map(
    [...texts].map(([row, cells]) => {
      const columns = touched.get(row);
      return [
        row,
        columns
          ? cells.map((cell, at) => (columns.includes(at) ? null : cell))
          : cells,
      ];
    }),
  );

/**
 * Cells written over: their kept text (data or typed) is no longer the
 * cells' text.
 */
export function forgetPasted(
  state: Pasted,
  touched: ReadonlyMap<string, readonly number[]>,
): Pasted {
  return {
    ...state,
    cells: without(state.cells, touched),
    typed: without(state.typed, touched),
  };
}

/** The kept text without a removed column. */
export function dropPastedColumn(state: Pasted, column: number): Pasted {
  const drop = (texts: CellTexts): CellTexts =>
    new Map(
      [...texts].map(([row, cells]) => [
        row,
        cells.filter((_, at) => at !== column),
      ]),
    );
  return { ...state, cells: drop(state.cells), typed: drop(state.typed) };
}
