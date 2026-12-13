/**
 * The reference editor's whole-table paste (#958): how a pasted column is
 * read, the question a column asks when its values read in two ways, and
 * the words of a cell's problem. Pure, beside the hook that calls them.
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
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { CellProblem } from "./reference-logic";
import {
  cellShown,
  NUMERIC,
  readCell,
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
 * The last pasted table: each column's inferred type, how its type now
 * reads, the reading its user chose (kept for every later type), and each
 * row's pasted text (null once its cell is edited; rows added since have
 * none), so a changed type reads exactly the pasted text again.
 */
export type Pasted = {
  inferences: Record<string, ColumnInference>;
  readings: Record<string, ColumnReading>;
  chosen: Record<string, TextReading>;
  cells: ReadonlyMap<string, readonly (string | null)[]>;
};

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
  // 1e3 is written the same in every notation: it says nothing about
  // which separator the column's other values use.
  const values = raws.flatMap((raw) =>
    raw?.trim() && !(numeric && /e/i.test(raw)) ? [raw.trim()] : [],
  );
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
  const reads = (value: string, reading: TextReading) =>
    numeric
      ? readText(value, "number", reading).ok ||
        readText(value, "decimal", reading).ok
      : readText(value, type, reading).ok;
  const count = (reading: TextReading) =>
    values.filter((value) => reads(value, reading)).length;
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

/**
 * A field given another type: every cell read again (`retypeCells`), a
 * pasted column's with the reading its pasted text has as that type.
 */
export function retypeColumn(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  locale: Locale,
  pasted: Pasted | null,
): { rows: ReferenceRow[]; pasted: Pasted | null } {
  if (!pasted?.inferences[field.id])
    return { rows: retypeCells(rows, column, type, locale), pasted };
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

/** What a pasted text is under a reading, as the page shows values. */
function meaning(
  type: DataType,
  raw: string,
  reading: TextReading,
  locale: Locale,
): string | null {
  if (!NUMERIC.includes(type)) {
    const read =
      type === "date" || type === "timestamp"
        ? readText(raw, type, reading)
        : { ok: false as const };
    return read.ok ? String(read.value) : null;
  }
  const exact = readText(raw, "decimal", reading);
  if (exact.ok) return cellShown("decimal", String(exact.value), locale);
  const float = readText(raw, "number", reading);
  return float.ok ? cellShown("number", String(float.value), locale) : null;
}

/**
 * The question a pasted column asks: how many of its cells read in two
 * ways (they are marked), the first of them, and what it is under each
 * reading. Null when no cell does, or the user has answered.
 */
export function readingQuestion(
  field: DataField,
  column: number,
  rows: readonly ReferenceRow[],
  pasted: Pasted | null,
  locale: Locale,
): {
  count: number;
  value: string;
  answers: { reading: TextReading; meaning: string }[];
} | null {
  const state = pasted?.readings[field.id];
  const other = state?.others[0];
  if (!pasted || !state || !other) return null;
  let count = 0;
  let found: { value: string; meanings: [string, string] } | undefined;
  for (const row of rows) {
    const raw = pasted.cells.get(row.key)?.[column];
    if (typeof raw !== "string") continue;
    const first = meaning(field.type, raw, state.reading, locale);
    const second = meaning(field.type, raw, other, locale);
    if (first === null || second === null || first === second) continue;
    count++;
    found ??= { value: raw.trim(), meanings: [first, second] };
  }
  return found
    ? {
        count,
        value: found.value,
        answers: [
          { reading: state.reading, meaning: found.meanings[0] },
          { reading: other, meaning: found.meanings[1] },
        ],
      }
    : null;
}

/**
 * The user's answer to a column's question: its pasted text is read with
 * that reading from now on, whatever numeric (or date) type it gets.
 */
export function answerReading(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  reading: TextReading,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const chosen = { ...pasted.chosen[field.id], ...reading };
  const state = columnReading([], field.type, locale, chosen);
  return {
    rows: retypeCells(rows, column, field.type, locale, {
      cells: pasted.cells,
      ...state,
    }),
    pasted: {
      ...pasted,
      chosen: { ...pasted.chosen, [field.id]: chosen },
      readings: { ...pasted.readings, [field.id]: state },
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

/** Cells written by hand or by a block paste: no longer the pasted text. */
export function forgetPasted(
  state: Pasted | null,
  touched: ReadonlyMap<string, readonly number[]>,
): Pasted | null {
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
export function dropPastedColumn(
  state: Pasted | null,
  column: number,
): Pasted | null {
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

/** A cell's problem in words. */
export function problemText(
  t: WebTranslator<"data">,
  problem: CellProblem,
  locale: Locale,
): string {
  switch (problem.kind) {
    case "keyMissing":
      return t("referenceEditor.problems.keyMissing");
    case "keyTaken":
      return t("referenceEditor.problems.keyTaken", {
        value: problem.value,
        row: problem.row,
      });
    case "missing":
      return t("referenceEditor.problems.missing");
    case "unread": {
      const example = locale === "de" ? "1234,5" : "1234.5";
      // The thousands separators only where the text has them.
      if (problem.type === "integer")
        return problem.separated
          ? t("referenceEditor.problems.integerNotation")
          : t("referenceEditor.problems.integer");
      return problem.type === "number" || problem.type === "decimal"
        ? problem.separated
          ? t("referenceEditor.problems.numberNotation", { example })
          : t("referenceEditor.problems.numberExample", { example })
        : typeText(t, problem.type);
    }
    case "inexact":
      return t("referenceEditor.problems.inexact", {
        type: t("types.number"),
        exact: t("types.decimal"),
      });
    case "scale":
      return t("referenceEditor.problems.scale", { scale: problem.scale });
    case "precision":
      return t("referenceEditor.problems.precision");
    case "currency":
      return t("referenceEditor.problems.currency");
    case "keyLong":
      return t("referenceEditor.problems.keyLong");
    case "rowLong":
      return t("referenceEditor.problems.rowLong");
    case "type":
      return typeText(t, problem.type);
  }
}

function typeText(t: WebTranslator<"data">, type: string): string {
  switch (type) {
    case "integer":
      return t("referenceEditor.problems.integer");
    case "date":
      return t("referenceEditor.problems.date");
    case "timestamp":
      return t("referenceEditor.problems.timestamp");
    case "boolean":
      return t("referenceEditor.problems.boolean");
    case "json":
      return t("referenceEditor.problems.json");
    default:
      return t("referenceEditor.problems.number");
  }
}
