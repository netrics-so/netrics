"use client";
import type { DataField, DataType } from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { ColumnSelect } from "../../fields/columns";
import { FormatField } from "../../fields/format-field";
import type { StepFormState } from "./step-state";

/** Column types a format applies to (#959). */
export const FORMAT_TYPES: ReadonlySet<DataType> = new Set([
  "integer",
  "number",
  "decimal",
]);

/** A format step: a numeric column and its format. */
export function FormatStep({
  state: { fieldId, setFieldId, format, setFormat, fieldErrors },
  fields,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  t: WebTranslator<"data">;
}) {
  return (
    <>
      <ColumnSelect
        label={t("field")}
        fields={fields.filter((field) => FORMAT_TYPES.has(field.type))}
        value={fieldId}
        error={fieldErrors.field}
        searchable
        onChange={(next) => {
          setFieldId(next);
          // Start from the format the column has.
          setFormat(fields.find((field) => field.id === next)?.format ?? null);
        }}
      />
      <FormatField
        key={fieldId}
        value={format}
        onChange={setFormat}
        description={t("fieldFormat.formatHint")}
      />
    </>
  );
}
