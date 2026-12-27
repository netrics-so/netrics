/**
 * The reference table editor's pure parts beside the reading of a cell
 * (reference-reading.ts): what the server refuses in a row (each cell's
 * problem), a pasted block written into the rows, and the save payload.
 * Cells hold the stored form of a value (1234.5, 2026-02-01, true, "" for
 * empty text), as the old editor did.
 */
import type { DataField, DataType, Locale } from "@netrics/domain";
import {
  DATASET_LIMITS,
  datasetRecordKey,
  datasetRowBytes,
  isBlankKeyValue,
  sourceDatasetSchema,
  validDatasetValue,
} from "@netrics/contracts";
import { referenceCellValue } from "@/lib/data-editing";
import {
  exactNumber,
  newRow,
  readCell,
  writeCell,
  type ReferenceRow,
} from "./reference-reading";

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
  /** A number a floating-point field would round. */
  | { kind: "inexact" }
  /** A whole number past the largest one stored exactly (2^53 - 1). */
  | { kind: "tooLarge" }
  /** Read in two ways: its field's question is open. */
  | { kind: "twoReadings" }
  /** A decimal with more places than the field's scale. */
  | { kind: "scale"; scale: number }
  /** A decimal of more than 38 digits. */
  | { kind: "precision" }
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
  // The API's own rule: invisible characters alone are no key (#1170).
  if (key && isBlankKeyValue(text)) return { kind: "keyMissing" };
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
  // A decimal written right but too long: its places past the scale (18
  // without one), or more than 38 digits.
  if (
    field.type === "decimal" &&
    typeof value === "string" &&
    /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value)
  ) {
    if (value.replace(/[-.]/g, "").length > 38) return { kind: "precision" };
    if ((value.split(".")[1]?.length ?? 0) > (field.scale ?? 18))
      return { kind: "scale", scale: field.scale ?? 18 };
  }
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
  /** Whether a marked cell waits for its field's question. */
  asked?: (row: ReferenceRow, column: number) => boolean,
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
        ? asked?.(row, column)
          ? { kind: "twoReadings" as const }
          : unreadProblem(field.type, text, !!row.stored?.includes(column))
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
    // The row as the server measures it: the record's JSON, field ids,
    // quotes and escapes included (datasetRowBytes).
    if (
      datasetRowBytes({ values: recordValues(fields, keyColumns, row) }) >
      DATASET_LIMITS.rowBytes
    ) {
      const sizes = row.cells.map((cell) => bytes(cell));
      mark(row, sizes.indexOf(Math.max(...sizes)), { kind: "rowLong" });
    }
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
 * Why a marked cell did not read. `stored`: its text is a stored form
 * (a 1.5 left in a whole-number column), never thousands separators.
 */
function unreadProblem(
  type: DataType,
  text: string,
  stored: boolean,
): CellProblem {
  const plain = text.trim().replace(",", ".");
  if (
    type === "integer" &&
    /^-?\d+$/.test(plain) &&
    !Number.isSafeInteger(Number(plain))
  )
    return { kind: "tooLarge" };
  return type === "number" &&
    /^-?(?:\d+\.?\d*|\.\d+)$/.test(plain) &&
    !exactNumber(plain)
    ? { kind: "inexact" }
    : {
        kind: "unread",
        type,
        separated: !stored && separatedNumber.test(text),
      };
}

/**
 * A row's values as a save sends them: the one builder for the payload
 * and for the row's size, so both treat every field, key fields too (never
 * missing), the same. A cell that does not read counts as its text.
 */
export function recordValues(
  fields: readonly DataField[],
  keyColumns: readonly number[],
  row: ReferenceRow,
  strict = false,
): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  fields.forEach((field, column) => {
    const text = row.cells[column] ?? "";
    try {
      values[field.id] = referenceCellValue(
        field.type,
        text,
        keyColumns.includes(column) ? false : field.nullable,
      );
    } catch (failure) {
      if (strict) throw failure;
      values[field.id] = text;
    }
  });
  return values;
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
      // Data from a spreadsheet: typed notation, quotes kept.
      const cell = readCell(fields[column]!.type, value, locale, { raw: true });
      if (!cell.read) unread++;
      row = writeCell(row, column, cell);
    });
    next[index] = row;
  });
  return { rows: next, dropped, unread, touched };
}

/** How many cells of a column hold more decimal places than `field` takes. */
export function scaleMarks(
  field: DataField,
  rows: readonly ReferenceRow[],
  column: number,
): number {
  return rows.filter(
    (row) =>
      !isBlank(row) &&
      !row.unread?.includes(column) &&
      valueProblem(field, row.cells[column] ?? "", false)?.kind === "scale",
  ).length;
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

/**
 * Why a table's fields and cells disagree (#1206), naming the field: two
 * fields share an id (their values could not be told apart), or a row
 * has another number of cells than there are fields (`field`: the first
 * field without its cell, or the last one when a row has too many).
 * Undefined: they agree. Nothing that does not agree is saved.
 */
export type TableProblem =
  | { kind: "sharedId"; field: string; other: string }
  | { kind: "cells"; row: number; field: string };

export function tableIntegrity(
  fields: readonly DataField[],
  rows: readonly ReferenceRow[],
): TableProblem | undefined {
  for (const [at, field] of fields.entries()) {
    const other = fields.findIndex(
      (item, index) => index > at && item.id === field.id,
    );
    if (other >= 0)
      return {
        kind: "sharedId",
        field: field.name,
        other: fields[other]!.name,
      };
  }
  const row = rows.findIndex((item) => item.cells.length !== fields.length);
  if (row < 0) return undefined;
  const width = rows[row]!.cells.length;
  const field = fields[Math.min(width, fields.length - 1)];
  return { kind: "cells", row, field: field?.name ?? "" };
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
  // Never a table whose fields and cells disagree: `valid()` stops a save
  // at it, and this refuses it again should a caller forget.
  const broken = tableIntegrity(input.fields, input.rows);
  if (broken)
    throw new Error(
      `Fields and cells disagree at ${broken.field}: ${broken.kind}.`,
    );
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
  // Never a marked cell: `valid()` stops a save at the first one, and
  // this refuses it again should a caller forget.
  if (input.rows.some((row) => !isBlank(row) && row.unread?.length))
    throw new Error("A marked cell cannot be saved.");
  const keyColumns = definition.fields.flatMap((field, column) =>
    input.keyFields.includes(field.id) ? [column] : [],
  );
  const records = input.rows
    .filter((row) => !isBlank(row))
    .map((row) => ({
      values: recordValues(definition.fields, keyColumns, row, true),
    }));
  return { definition, records };
}
