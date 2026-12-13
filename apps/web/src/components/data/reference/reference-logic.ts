/**
 * The reference table editor's pure parts: how a cell's stored text is
 * shown and read back in the page's language, what the server refuses in
 * a row (each cell's problem), a pasted block written into the rows, and
 * the save payload. Cells hold the stored form of a value (1234.5,
 * 2026-02-01, true, "" for empty text), as the old editor did.
 */
import {
  validateDataValue,
  type DataField,
  type DataLiteral,
  type DataType,
  type Locale,
} from "@netrics/domain";
import { datasetRecordKey, sourceDatasetSchema } from "@netrics/contracts";
import { newDataId, referenceCellValue } from "@/lib/data-editing";
import { literalFromInput, literalInputText } from "@/lib/literal-input";

export type ReferenceRow = {
  key: string;
  cells: string[];
  /**
   * Columns whose text was typed or pasted but does not read as the
   * field's type in the page's notation (a German 1.234): kept as typed,
   * marked, never saved.
   */
  unread?: readonly number[];
};

export const newRow = (width: number): ReferenceRow => ({
  key: newDataId(),
  cells: Array.from({ length: width }, () => ""),
});

/** Types read through lib/literal-input (its notation is the page's). */
const READ: readonly DataType[] = [
  "integer",
  "number",
  "decimal",
  "date",
  "boolean",
];
const NUMERIC: readonly DataType[] = ["integer", "number", "decimal"];

/** The text a stored value shows and edits with: a decimal comma in German. */
export function cellShown(type: DataType, stored: string, locale: Locale) {
  if (!NUMERIC.includes(type) || stored === "") return stored;
  try {
    validateDataValue(type, referenceCellValue(type, stored, false), false);
  } catch {
    return stored;
  }
  return literalInputText(
    { kind: "literal", type, value: stored } as DataLiteral,
    locale,
  );
}

/**
 * What a typed or pasted text stores: through lib/literal-input in the
 * page's notation (1234,5 in German is 1234.5; a thousands separator is
 * never read). Text it refuses is kept as typed and `read` is false, so
 * the cell is marked. Text, timestamps and structured data are kept as
 * typed, and their cell says when they will not save.
 */
export function readCell(
  type: DataType,
  typed: string,
  locale: Locale,
): { text: string; read: boolean } {
  if (!READ.includes(type) || typed.trim() === "")
    return { text: READ.includes(type) ? "" : typed, read: true };
  const literal = literalFromInput(type, typed, locale);
  return literal
    ? { text: String(literal.value), read: true }
    : { text: typed, read: false };
}

/** A row with one cell written: its text, and its unread mark. */
export function writeCell(
  row: ReferenceRow,
  column: number,
  cell: { text: string; read: boolean },
): ReferenceRow {
  const unread = (row.unread ?? []).filter((at) => at !== column);
  if (!cell.read) unread.push(column);
  return {
    ...row,
    cells: row.cells.map((text, at) => (at === column ? cell.text : text)),
    ...(unread.length ? { unread } : { unread: undefined }),
  };
}

/** A row with nothing in it: never saved, never marked. */
export const isBlank = (row: ReferenceRow) =>
  row.cells.every((cell) => cell === "");

export type CellProblem =
  | { kind: "keyMissing" }
  | { kind: "keyTaken"; value: string; row: number }
  | { kind: "missing" }
  | { kind: "type"; type: Exclude<DataType, "string"> }
  /** Typed in a notation the page does not read (lib/literal-input). */
  | { kind: "unread"; type: DataType };

/** Whether a stored text saves as `field`'s type (null: it does). */
export function valueProblem(
  field: DataField,
  text: string,
  key: boolean,
): CellProblem | null {
  if (key && !text.trim()) return { kind: "keyMissing" };
  const nullable = key ? false : field.nullable;
  try {
    validateDataValue(
      field.type,
      referenceCellValue(field.type, text, nullable),
      nullable,
    );
    return null;
  } catch {
    if (text === "") return { kind: "missing" };
    return field.type === "string"
      ? { kind: "missing" }
      : { kind: "type", type: field.type };
  }
}

/**
 * Every cell the server would refuse, by row key and column, in row
 * order: a value that does not read as its field's type, a missing value
 * where none is allowed, an empty key, and a key that another row has
 * too (both rows marked, each naming the other). Blank rows are left out,
 * as saving leaves them out.
 */
export function cellProblems(
  fields: readonly DataField[],
  keyFields: readonly string[],
  rows: readonly ReferenceRow[],
): {
  byRow: Map<string, Map<number, CellProblem>>;
  first: { row: number; column: number; problem: CellProblem } | null;
} {
  const byRow = new Map<string, Map<number, CellProblem>>();
  const keyColumns = keyFields
    .map((id) => fields.findIndex((field) => field.id === id))
    .filter((index) => index >= 0);
  const mark = (row: ReferenceRow, column: number, problem: CellProblem) => {
    const cells = byRow.get(row.key) ?? new Map<number, CellProblem>();
    if (!cells.has(column)) cells.set(column, problem);
    byRow.set(row.key, cells);
  };
  const seen = new Map<string, number>();
  rows.forEach((row, index) => {
    if (isBlank(row)) return;
    fields.forEach((field, column) => {
      const problem = row.unread?.includes(column)
        ? { kind: "unread" as const, type: field.type }
        : valueProblem(
            field,
            row.cells[column] ?? "",
            keyColumns.includes(column),
          );
      if (problem) mark(row, column, problem);
    });
    if (keyColumns.some((column) => byRow.get(row.key)?.has(column))) return;
    const identity = rowKeyText(fields, keyColumns, row);
    const other = seen.get(identity);
    if (other === undefined) {
      seen.set(identity, index);
      return;
    }
    const value = keyColumns
      .map((column) => row.cells[column] ?? "")
      .join(" · ");
    const first = rows[other]!;
    for (const column of keyColumns) {
      mark(row, column, { kind: "keyTaken", value, row: other + 1 });
      mark(first, column, { kind: "keyTaken", value, row: index + 1 });
    }
  });
  let first: { row: number; column: number; problem: CellProblem } | null =
    null;
  for (const [index, row] of rows.entries()) {
    const cells = byRow.get(row.key);
    if (!cells) continue;
    const column = Math.min(...cells.keys());
    first = { row: index, column, problem: cells.get(column)! };
    break;
  }
  return { byRow, first };
}

/**
 * A row's key as the server compares keys (datasetRecordKey: 1.50 is
 * 1.5, timestamps in one notation).
 */
function rowKeyText(
  fields: readonly DataField[],
  keyColumns: readonly number[],
  row: ReferenceRow,
): string {
  const keys = keyColumns.map((column) => fields[column]!);
  return datasetRecordKey(
    {
      fields: keys,
      keyFields: keys.map((field) => field.id),
    } as unknown as Parameters<typeof datasetRecordKey>[0],
    Object.fromEntries(
      keyColumns.map((column) => [
        fields[column]!.id,
        referenceCellValue(
          fields[column]!.type,
          row.cells[column] ?? "",
          false,
        ),
      ]),
    ),
  );
}

/**
 * A block pasted from a cell on: each value read in the page's notation,
 * rows added at the end as needed; columns past the last field are left
 * out and counted.
 */
export function pasteIntoRows(
  rows: readonly ReferenceRow[],
  fields: readonly DataField[],
  at: { row: number; column: number },
  block: readonly (readonly string[])[],
  locale: Locale,
): {
  rows: ReferenceRow[];
  dropped: number;
  /** Pasted values that did not read as their field's type (marked). */
  unread: number;
  touched: Set<string>;
} {
  const next = [...rows];
  const touched = new Set<string>();
  let dropped = 0;
  let unread = 0;
  block.forEach((values, offset) => {
    const index = at.row + offset;
    let row = next[index] ?? newRow(fields.length);
    touched.add(row.key);
    values.forEach((value, j) => {
      const column = at.column + j;
      if (column >= fields.length) {
        dropped = Math.max(dropped, at.column + values.length - fields.length);
        return;
      }
      const cell = readCell(fields[column]!.type, value, locale);
      if (!cell.read) unread++;
      row = writeCell(row, column, cell);
    });
    next[index] = row;
  });
  return { rows: next, dropped, unread, touched };
}

/**
 * A column given another type: each cell read again, as shown in the old
 * type, in the new one (a German 1234,5 stays a number). Text it does not
 * read stays, marked.
 */
export function retypeCells(
  rows: readonly ReferenceRow[],
  column: number,
  from: DataType,
  to: DataType,
  locale: Locale,
): ReferenceRow[] {
  return rows.map((row) => {
    const text = row.cells[column] ?? "";
    const shown = row.unread?.includes(column)
      ? text
      : cellShown(from, text, locale);
    return writeCell(row, column, readCell(to, shown, locale));
  });
}

/** How many filled cells of a column would be marked as `field`. */
export function markedIn(
  field: DataField,
  rows: readonly ReferenceRow[],
  column: number,
  key: boolean,
): number {
  return rows.filter((row) => {
    const text = row.cells[column] ?? "";
    return (
      !isBlank(row) &&
      text !== "" &&
      (!!row.unread?.includes(column) || !!valueProblem(field, text, key))
    );
  }).length;
}

/** A row without one column: its cells and unread marks shift. */
export const withoutColumn = (
  row: ReferenceRow,
  column: number,
): ReferenceRow => {
  const unread = (row.unread ?? [])
    .filter((at) => at !== column)
    .map((at) => (at > column ? at - 1 : at));
  return {
    key: row.key,
    cells: row.cells.filter((_, at) => at !== column),
    ...(unread.length ? { unread } : {}),
  };
};

/** The definition and records a save sends, built as the old editor did. */
export function referencePayload(input: {
  initial:
    | {
        fields: (DataField & { classification?: string })[];
        [key: string]: unknown;
      }
    | undefined;
  key: string;
  name: string;
  version: number;
  keyFields: string[];
  retentionDays: number | null;
  fields: DataField[];
  rows: readonly ReferenceRow[];
}) {
  const definition = sourceDatasetSchema.parse({
    ...input.initial,
    key: input.key,
    name: input.name.trim(),
    version: input.version,
    mode: "snapshot",
    keyFields: input.keyFields,
    grain: "one reference record",
    retentionDays: input.retentionDays,
    fields: input.fields.map((field) => ({
      ...field,
      nullable: input.keyFields.includes(field.id) ? false : field.nullable,
      classification:
        input.initial?.fields.find((old) => old.id === field.id)
          ?.classification ?? "internal",
    })),
  });
  const records = input.rows
    .filter((row) => !isBlank(row))
    .map((row) => ({
      values: Object.fromEntries(
        definition.fields.map((field, index) => [
          field.id,
          referenceCellValue(
            field.type,
            row.cells[index] ?? "",
            field.nullable,
          ),
        ]),
      ),
    }));
  return { definition, records };
}
