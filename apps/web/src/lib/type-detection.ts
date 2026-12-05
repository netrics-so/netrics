import {
  inferColumnType,
  readingFor,
  type ColumnInference,
  type DataField,
  type DataRow,
  type InferredType,
  type Locale,
  type PreparationNode,
  type TextReading,
} from "@netrics/domain";

/** Text of a sample value; no value is empty text. */
const sampleText = (value: unknown) =>
  value === null || value === undefined ? "" : String(value);

/** A text column of a preparation sample and the type its values suggest (#958). */
export interface DetectedColumn {
  field: DataField;
  inference: ColumnInference;
  /** The sample's text, in row order. */
  values: string[];
}

/** The text columns of `fields` with the types their sample values suggest. */
export function detectColumnTypes(
  fields: readonly DataField[],
  rows: readonly DataRow[],
  locale: Locale,
): DetectedColumn[] {
  return fields
    .filter((field) => field.type === "string")
    .map((field) => {
      const values = rows.map((row) => sampleText(row[field.id]));
      return { field, inference: inferColumnType(values, locale), values };
    });
}

/** How a chosen type reads a detected column's sample: the reading, or the first value that does not read. */
export function detectedReading(
  column: DetectedColumn,
  type: InferredType,
  locale: Locale,
):
  | { ok: true; reading: TextReading; assumed: boolean }
  | { ok: false; reading: TextReading; index: number; value: string } {
  if (type === column.inference.type)
    return {
      ok: true,
      reading: column.inference.reading,
      assumed: column.inference.confidence === "assumed",
    };
  const result = readingFor(column.values, type, locale);
  return result.ok
    ? { ok: true, reading: result.reading, assumed: result.assumed }
    : {
        ok: false,
        // The reading that read the most values: the cast uses it, so the
        // values it reads convert and only the named ones fail.
        reading: result.reading,
        index: result.index,
        value: result.value,
      };
}

/**
 * The casts a "Detect types" step makes from the chosen types: one per
 * column not left as text, with the reading its values were checked with,
 * so the preview, the hint and the stored step read the same way.
 */
export function detectedCasts(
  columns: readonly DetectedColumn[],
  choices: Readonly<Record<string, InferredType>>,
  locale: Locale,
): Array<{ fieldId: string; type: InferredType; reading: TextReading }> {
  return columns.flatMap((column) => {
    const type = choices[column.field.id] ?? column.inference.type;
    if (type === "string") return [];
    return [
      {
        fieldId: column.field.id,
        type,
        reading: detectedReading(column, type, locale).reading,
      },
    ];
  });
}

/**
 * The cast steps of a "Detect types" step (#958): one per chosen column
 * whose type is not text, chained after `input`, each reading the text the
 * way its column was detected. Step IDs derive from `id`.
 */
export function detectTypeSteps(
  id: string,
  input: string,
  choices: ReadonlyArray<{
    fieldId: string;
    type: InferredType;
    reading: TextReading;
  }>,
  onError: "reject" | "null",
): PreparationNode[] {
  let previous = input;
  return choices
    .filter((choice) => choice.type !== "string")
    .map((choice, index) => {
      const node: PreparationNode = {
        id: `${id}.${index}`,
        type: "cast",
        input: previous,
        fieldId: choice.fieldId,
        to: choice.type,
        onError,
        read: choice.reading,
      };
      previous = node.id;
      return node;
    });
}
