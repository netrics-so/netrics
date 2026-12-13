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
  type DataType,
  type Locale,
} from "@netrics/domain";
import { datasetRecordKey, sourceDatasetSchema } from "@netrics/contracts";
import { newDataId, referenceCellValue } from "@/lib/data-editing";

export type ReferenceRow = { key: string; cells: string[] };

export const newRow = (width: number): ReferenceRow => ({
  key: newDataId(),
  cells: Array.from({ length: width }, () => ""),
});

const NUMERIC: readonly DataType[] = ["integer", "number", "decimal"];
const plainNumber = /^-?\d+(?:\.\d+)?$/;
const localNumber = /^-?\d+(?:,\d+)?$/;

/** The text a stored value shows and edits with: a decimal comma in German. */
export function cellShown(type: DataType, stored: string, locale: Locale) {
  if (locale === "de" && NUMERIC.includes(type) && plainNumber.test(stored))
    return stored.replace(".", ",");
  return stored;
}

/**
 * What a typed text stores: a number in the page's notation (1234,5 in
 * German) as 1234.5. Anything else is kept as typed, and its cell says
 * when it will not save.
 */
export function cellStored(type: DataType, typed: string, locale: Locale) {
  const text = NUMERIC.includes(type) ? typed.trim() : typed;
  if (locale === "de" && NUMERIC.includes(type) && localNumber.test(text))
    return text.replace(",", ".");
  return NUMERIC.includes(type) && plainNumber.test(text) ? text : typed;
}

/** A row with nothing in it: never saved, never marked. */
export const isBlank = (row: ReferenceRow) =>
  row.cells.every((cell) => cell === "");

export type CellProblem =
  | { kind: "keyMissing" }
  | { kind: "keyTaken"; value: string; row: number }
  | { kind: "missing" }
  | { kind: "type"; type: Exclude<DataType, "string"> };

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
      const problem = valueProblem(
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
): { rows: ReferenceRow[]; dropped: number; touched: Set<string> } {
  const next = [...rows];
  const touched = new Set<string>();
  let dropped = 0;
  block.forEach((values, offset) => {
    const index = at.row + offset;
    const row = next[index] ?? newRow(fields.length);
    const cells = [...row.cells];
    values.forEach((value, j) => {
      const column = at.column + j;
      if (column >= fields.length) {
        dropped = Math.max(dropped, at.column + values.length - fields.length);
        return;
      }
      cells[column] = cellStored(fields[column]!.type, value, locale);
    });
    next[index] = { ...row, cells };
    touched.add(row.key);
  });
  return { rows: next, dropped, touched };
}

/** How many filled cells of a column would not save as `type`. */
export function unreadable(
  field: DataField,
  type: DataType,
  rows: readonly ReferenceRow[],
  column: number,
  key: boolean,
): number {
  const retyped = { ...field, type };
  return rows.filter((row) => {
    const text = row.cells[column] ?? "";
    return !isBlank(row) && text !== "" && !!valueProblem(retyped, text, key);
  }).length;
}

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
