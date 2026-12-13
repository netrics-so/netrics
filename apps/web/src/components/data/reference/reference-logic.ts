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
  readText,
  type DataLiteral,
  type DataType,
  type Locale,
  type TextReading,
} from "@netrics/domain";
import {
  DATASET_LIMITS,
  datasetRecordKey,
  sourceDatasetSchema,
  validDatasetValue,
} from "@netrics/contracts";
import {
  newDataId,
  referenceCellText,
  referenceCellValue,
} from "@/lib/data-editing";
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

/** How a text is read: typed (the page's notation) or pasted data. */
export type CellSource = {
  /** A column's inferred reading (#958): a pasted table's text. */
  reading?: TextReading;
  /** Data from a spreadsheet: text with a leading quote keeps it. */
  raw?: boolean;
};

const TRUE_WORDS = new Set(["true", "wahr"]);
const FALSE_WORDS = new Set(["false", "falsch"]);

/**
 * The one way a cell's text becomes a stored value, for every path that
 * writes a cell (typing, a block paste, "Paste a table", a type change).
 * Typed text is read in the page's notation through lib/literal-input
 * (1234,5 in German is 1234.5; a thousands separator is never read);
 * true/false (and WAHR/FALSCH) in any case; a pasted table's column with
 * the reading inferred for it. Text it does not read is kept and `read`
 * is false: the cell is marked, and saving stops there. Text, timestamps
 * typed and structured data are kept as they are; their check is the
 * server's own (`valueProblem`).
 */
export function readCell(
  type: DataType,
  text: string,
  locale: Locale,
  source: CellSource = {},
): { text: string; read: boolean } {
  if (type === "string")
    return {
      text: source.raw && text.startsWith('"') ? JSON.stringify(text) : text,
      read: true,
    };
  if (!text.trim()) return { text: "", read: true };
  if (source.reading && type !== "json") {
    const read = readText(text, type, source.reading);
    return read.ok
      ? { text: referenceCellText(type, read.value), read: true }
      : { text, read: false };
  }
  if (type === "boolean") {
    const word = text.trim().toLowerCase();
    return TRUE_WORDS.has(word)
      ? { text: "true", read: true }
      : FALSE_WORDS.has(word)
        ? { text: "false", read: true }
        : { text, read: false };
  }
  if (!READ.includes(type)) return { text, read: true };
  const literal = literalFromInput(type, text, locale);
  return literal
    ? { text: String(literal.value), read: true }
    : { text, read: false };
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
  /** Typed in a notation the page does not read; `separated`: it looks
   * like a number with thousands separators. */
  | { kind: "unread"; type: DataType; separated: boolean }
  /** A decimal with more places than the field's scale. */
  | { kind: "scale"; scale: number }
  /** The currency column of an amount: three capitals. */
  | { kind: "currency" }
  /** The row's key, or the row, over the server's byte limit. */
  | { kind: "keyLong" }
  | { kind: "rowLong" };

/**
 * Whether a stored text saves as `field`'s value, by the server's own
 * per-value rule (validDatasetValue: type, null, decimal places within
 * the scale); null: it does.
 */
export function valueProblem(
  field: DataField,
  text: string,
  key: boolean,
): CellProblem | null {
  if (key && !text.trim()) return { kind: "keyMissing" };
  const nullable = key ? false : field.nullable;
  let value: unknown;
  try {
    value = referenceCellValue(field.type, text, nullable);
  } catch {
    value = undefined;
  }
  if (
    value !== undefined &&
    validDatasetValue({ type: field.type, nullable, scale: field.scale }, value)
  )
    return null;
  if (text === "") return { kind: "missing" };
  if (field.type === "string") return { kind: "missing" };
  const places = text.split(".")[1]?.length ?? 0;
  if (
    field.type === "decimal" &&
    typeof value === "string" &&
    validDatasetValue({ type: "decimal", nullable, scale: 18 }, value) &&
    places > (field.scale ?? 18)
  )
    return { kind: "scale", scale: field.scale ?? 18 };
  return { kind: "type", type: field.type };
}

/** Text that looks like a number written with thousands separators. */
const separatedNumber = /^\s*-?\d{1,3}(?:[.,'\u00a0 ]\d{3})+(?:[.,]\d+)?\s*$/;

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
      const text = row.cells[column] ?? "";
      const problem = row.unread?.includes(column)
        ? {
            kind: "unread" as const,
            type: field.type,
            separated: separatedNumber.test(text),
          }
        : valueProblem(field, text, keyColumns.includes(column));
      if (problem) mark(row, column, problem);
    });
    // The server's other per-value rules: an amount's currency column
    // holds three capitals; a row and its key within their byte limits.
    for (const amount of fields)
      if (amount.currencyField) {
        const column = fields.findIndex((f) => f.id === amount.currencyField);
        if (column >= 0 && !/^[A-Z]{3}$/.test(row.cells[column] ?? ""))
          mark(row, column, { kind: "currency" });
      }
    const sizes = row.cells.map((cell) => bytes(cell));
    if (sizes.reduce((sum, size) => sum + size, 0) > DATASET_LIMITS.rowBytes)
      mark(row, sizes.indexOf(Math.max(...sizes)), { kind: "rowLong" });
    if (keyColumns.some((column) => byRow.get(row.key)?.has(column))) return;
    const identity = rowKeyText(fields, keyColumns, row);
    if (bytes(identity) > DATASET_LIMITS.keyBytes) {
      mark(row, keyColumns[0]!, { kind: "keyLong" });
      return;
    }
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

const bytes = (text: string) => new TextEncoder().encode(text).length;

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
      // Data from a spreadsheet: typed notation, quotes kept.
      const cell = readCell(fields[column]!.type, value, locale, { raw: true });
      if (!cell.read) unread++;
      row = writeCell(row, column, cell);
    });
    next[index] = row;
  });
  return { rows: next, dropped, unread, touched };
}

/**
 * A column given another type, each cell read again by readCell: a cell
 * that still holds a pasted table's text from that text, with the
 * column's reading for the new type; any other cell from what it shows
 * in the old type (a German 1234,5 stays a number), or, to text or
 * structured data, from its stored form (1234.5 in every language), or
 * as typed while it is marked.
 */
export function retypeCells(
  rows: readonly ReferenceRow[],
  column: number,
  from: DataType,
  to: DataType,
  locale: Locale,
  pasted?: {
    cells: ReadonlyMap<string, readonly (string | null)[]>;
    reading: TextReading | undefined;
  },
): ReferenceRow[] {
  return rows.map((row) => {
    const raw = pasted?.cells.get(row.key)?.[column];
    if (typeof raw === "string")
      return writeCell(
        row,
        column,
        readCell(to, raw, locale, {
          reading: pasted!.reading ?? {},
          raw: true,
        }),
      );
    const text = row.cells[column] ?? "";
    const source = row.unread?.includes(column)
      ? text
      : ["string", "json", "timestamp"].includes(to)
        ? text
        : cellShown(from, text, locale);
    return writeCell(row, column, readCell(to, source, locale));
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
