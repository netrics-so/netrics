/**
 * The reference editor's text that came as data (#958): a pasted table, a
 * block pasted into the grid, and a Text column's own text when it gets a
 * type. One rule reads a column of it (`columnReading`); the question a
 * column asks is in reference-question.ts. Pure, beside the hook.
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
import { pasteIntoRows } from "./reference-logic";
import {
  NUMERIC,
  readCell,
  readsDifferently,
  retypeCells,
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
 */
export type Pasted = {
  inferences: Record<string, ColumnInference>;
  readings: Record<string, ColumnReading>;
  chosen: Record<string, TextReading>;
  cells: ReadonlyMap<string, readonly (string | null)[]>;
};

/** Nothing pasted. */
export const NO_PASTE: Pasted = {
  inferences: {},
  readings: {},
  chosen: {},
  cells: new Map(),
};

/**
 * The types whose text reads in two notations (the separators, the order
 * of day and month): the column rule is for them.
 */
const TWO_WAYS: readonly DataType[] = [...NUMERIC, "date"];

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
 * A pasted table (column names on the first line) as fields, rows and
 * what was read; null when the text is not a table. Types are inferred
 * from the values; a column of the table being edited (same name) keeps
 * its field.
 */
export function importPasted(
  text: string,
  locale: Locale,
  known: readonly DataField[],
): { fields: DataField[]; rows: ReferenceRow[]; pasted: Pasted } | null {
  let imported: ReturnType<typeof parseEnteredTable>;
  try {
    imported = parseEnteredTable(text);
  } catch {
    return null;
  }
  const inferred = inferEnteredTable(imported, locale);
  const fields = inferred.fields.map(
    (field) => known.find((old) => old.name === field.name) ?? field,
  );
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
    },
  };
}

/** `pasted` with a field's texts kept for some rows. */
function withTexts(
  pasted: Pasted,
  texts: ReadonlyMap<string, string>,
  column: number,
): Pasted {
  const cells = new Map(pasted.cells);
  for (const [row, text] of texts) {
    const next = [...(cells.get(row) ?? [])];
    while (next.length <= column) next.push(null);
    next[column] = text;
    cells.set(row, next);
  }
  return { ...pasted, cells };
}

const held = (pasted: Pasted, row: ReferenceRow, column: number) =>
  typeof pasted.cells.get(row.key)?.[column] === "string";

/**
 * An answer is for the text it was given for, never for later text it
 * would decide silently. It stands for new text only while no new value
 * reads differently under the two readings (a 12 joins; a 2,000 or a
 * 1,234,567 after "the comma is decimal" does not). Else the answer
 * ends: the cells it read keep their values and stop being text to read
 * (`rows` holds them read), and the column's remaining and new text is
 * read by the column rule again, so the field asks again. A column that
 * held no text (`fresh`) starts without an answer too.
 */
function beforeTexts(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  texts: ReadonlyMap<string, string>,
  pasted: Pasted,
): Pasted {
  const said = pasted.chosen[field.id];
  if (!said) return pasted;
  const answer = columnReading([], type, "en", said).reading;
  const other = otherReading(answer);
  const stands =
    rows.some((row) => held(pasted, row, column)) &&
    [...texts.values()].every(
      (text) => !readsDifferently(type, text.trim(), answer, other),
    );
  if (stands) return pasted;
  const { [field.id]: _answer, ...chosen } = pasted.chosen;
  return {
    ...forgetPasted(
      pasted,
      new Map(
        rows.flatMap((row) =>
          held(pasted, row, column) && !row.unread?.includes(column)
            ? [[row.key, [column]] as const]
            : [],
        ),
      ),
    ),
    chosen,
  };
}

/** A column read again from the text it holds, as `type`. */
function readHeld(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const state = columnReading(
    rows.map((row) => pasted.cells.get(row.key)?.[column] ?? null),
    type,
    locale,
    pasted.chosen[field.id],
  );
  return {
    rows: retypeCells(rows, column, type, locale, {
      cells: pasted.cells,
      ...state,
    }),
    pasted: { ...pasted, readings: { ...pasted.readings, [field.id]: state } },
  };
}

/**
 * A field given another type: every cell read again (`retypeCells`).
 *
 * A Text column's own text (typed or loaded, not a stored form) that
 * becomes a number or a date is data like a pasted column's when there
 * is more than one value: it is kept as the cells' text and read by the
 * column rule, so a `2,5` settles what `1.234` is and the field asks
 * where nothing does. One value alone is read as typed, in the page's
 * notation.
 */
export function retypeColumn(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const count = (state: Pasted) =>
    rows.filter((row) => held(state, row, column)).length;
  let next = pasted;
  if (field.type === "string" && TWO_WAYS.includes(type)) {
    const texts = new Map(
      rows.flatMap((row) => {
        const text = row.cells[column] ?? "";
        return !held(pasted, row, column) &&
          !row.stored?.includes(column) &&
          text.trim() &&
          // Quoted text ("" and JSON string notation) is no data to read.
          !text.startsWith('"')
          ? [[row.key, text] as const]
          : [];
      }),
    );
    if (count(pasted) + texts.size > 1) {
      // The text an answer was given for is read with it first, as
      // `type`, and keeps that value should the answer end here.
      const read = count(pasted)
        ? readHeld(rows, column, field, type, locale, pasted)
        : { rows: [...rows], pasted };
      return readHeld(
        read.rows,
        column,
        field,
        type,
        locale,
        withTexts(
          beforeTexts(read.rows, column, field, type, texts, read.pasted),
          texts,
          column,
        ),
      );
    }
  } else if (
    !TWO_WAYS.includes(type) &&
    type !== "string" &&
    !pasted.inferences[field.id]
  )
    // Only a pasted table's column reads its text as a boolean or a
    // timestamp (#958); typed and block-pasted text is read as typed.
    next = forgetPasted(
      pasted,
      new Map(rows.map((row) => [row.key, [column]])),
    );
  return count(next)
    ? readHeld(rows, column, field, type, locale, next)
    : { rows: retypeCells(rows, column, type, locale), pasted: next };
}

/**
 * A block pasted from a cell on. A column of the block with more than
 * one value, in a number or date field, is read by the column rule over
 * all the text the column holds: a value that only one reading reads
 * settles it, and a value the two read differently is marked until the
 * field's question is answered. A single value, and every other type, is
 * read as typed, in the page's notation.
 */
export function pasteBlock(
  rows: readonly ReferenceRow[],
  fields: readonly DataField[],
  at: { row: number; column: number },
  block: readonly (readonly string[])[],
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted; dropped: number; unread: number } {
  const typed = pasteIntoRows(rows, fields, at, block, locale);
  const width = Math.max(0, ...block.map((values) => values.length));
  const columns = Array.from({ length: width }, (_, j) => at.column + j).filter(
    (column) => column < fields.length,
  );
  const keyAt = (offset: number) => typed.rows[at.row + offset]!.key;
  let next = {
    rows: typed.rows,
    pasted: forgetPasted(
      pasted,
      new Map(block.map((_, offset) => [keyAt(offset), columns])),
    ),
  };
  for (const column of columns) {
    const field = fields[column]!;
    const texts = new Map(
      block.flatMap((values, offset) => {
        const value = values[column - at.column];
        return value?.trim() ? [[keyAt(offset), value] as const] : [];
      }),
    );
    if (texts.size > 1 && TWO_WAYS.includes(field.type))
      next = readHeld(
        next.rows,
        column,
        field,
        field.type,
        locale,
        withTexts(
          beforeTexts(next.rows, column, field, field.type, texts, next.pasted),
          texts,
          column,
        ),
      );
  }
  const unread = block.reduce(
    (sum, _, offset) =>
      sum +
      columns.filter((column) =>
        next.rows[at.row + offset]!.unread?.includes(column),
      ).length,
    0,
  );
  return { ...next, dropped: typed.dropped, unread };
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

/** Cells written by hand: no longer the text that came as data. */
export function forgetPasted(
  state: Pasted,
  touched: ReadonlyMap<string, readonly number[]>,
): Pasted {
  return (
    state && {
      ...state,
      cells: new Map(
        [...state.cells].map(([row, cells]) => {
          const columns = touched.get(row);
          return [
            row,
            columns
              ? cells.map((cell, at) => (columns.includes(at) ? null : cell))
              : cells,
          ];
        }),
      ),
    }
  );
}

/** The pasted text without a removed column. */
export function dropPastedColumn(state: Pasted, column: number): Pasted {
  return (
    state && {
      ...state,
      cells: new Map(
        [...state.cells].map(([row, cells]) => [
          row,
          cells.filter((_, at) => at !== column),
        ]),
      ),
    }
  );
}
