/**
 * The reference editor's whole-table paste (#958) and the words of a
 * cell's problem: pure, beside the hook that calls them.
 */
import type {
  ColumnInference,
  DataField,
  Locale,
  TextReading,
} from "@netrics/domain";
import {
  importedColumnCells,
  inferEnteredTable,
  newDataId,
  parseEnteredTable,
} from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import {
  readCell,
  writeCell,
  type CellProblem,
  type ReferenceRow,
} from "./reference-logic";

/**
 * The last pasted table: each column's inferred type, how its chosen type
 * reads, and each row's pasted text (null once its cell is edited; rows
 * added since have none), so a changed type reads exactly the pasted text
 * again.
 */
export type Pasted = {
  inferences: Record<string, ColumnInference>;
  readings: Record<string, { reading?: TextReading; assumed?: boolean }>;
  cells: ReadonlyMap<string, readonly (string | null)[]>;
};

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
    importedColumnCells(
      imported.rows.map((row) => row[index] ?? ""),
      field.type,
      locale,
    ),
  );
  // Each cell through the one reader, with its column's reading: what
  // does not read is kept and marked.
  const rows = imported.rows.map((values) =>
    fields.reduce<ReferenceRow>(
      (row, field, column) =>
        writeCell(
          row,
          column,
          readCell(field.type, values[column] ?? "", locale, {
            reading: columns[column]!.reading ?? {},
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
        fields.map((field, index) => {
          const { reading, assumed } = columns[index]!;
          return [
            field.id,
            {
              ...(reading ? { reading } : {}),
              ...(assumed !== undefined ? { assumed } : {}),
            },
          ];
        }),
      ),
      cells: new Map(
        imported.rows.map((row, index) => [rows[index]!.key, [...row]]),
      ),
    },
  };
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
