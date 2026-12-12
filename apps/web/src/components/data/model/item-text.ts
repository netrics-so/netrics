import type {
  AggregateDefinition,
  DataField,
  ModelDimension,
  ModelMeasure,
} from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { offsetPreset } from "@/lib/model-measures";
import type { ItemField, ItemProblem } from "./model-items";

type T = WebTranslator<"data">;

/** An aggregation's name, as its picker shows it. */
export const aggregateLabel = (t: T, op: AggregateDefinition["op"]) =>
  t(op === "last" ? "lastAggregate" : op);

/** What is wrong, in plain words; an unfit column names itself. */
export function problemText(
  t: T,
  problem: ItemProblem,
  measure?: ModelMeasure,
  fieldsFor?: (datasetId: string) => readonly DataField[],
): string {
  if (problem.code === "columnUnfit" && measure?.kind === "aggregate")
    return t("modelEditor.problems.columnUnfit", {
      name:
        fieldsFor?.(measure.datasetId).find(
          (f) => f.id === measure.aggregate.fieldId,
        )?.name ??
        measure.aggregate.fieldId ??
        "",
      aggregate: aggregateLabel(t, measure.aggregate.op),
    });
  return t(`modelEditor.problems.${problem.code}`);
}

/** The first problem of each field, said at that field. */
export function fieldErrors(
  t: T,
  problems: readonly ItemProblem[],
  measure?: ModelMeasure,
  fieldsFor?: (datasetId: string) => readonly DataField[],
): Partial<Record<ItemField, string>> {
  const errors: Partial<Record<ItemField, string>> = {};
  for (const problem of problems)
    errors[problem.field] ??= problemText(t, problem, measure, fieldsFor);
  return errors;
}

/**
 * What a measure computes, in a line: "Sum of Amount in Sales", "Count
 * of rows in Sales", "Formula", "Revenue over 7 days", "Change of
 * Revenue, Previous week".
 */
export function measureComputes(
  t: T,
  measure: ModelMeasure,
  {
    tableName,
    fieldsFor,
    measureName,
  }: {
    tableName: (id: string) => string;
    fieldsFor: (datasetId: string) => readonly DataField[];
    measureName: (id: string) => string;
  },
): string {
  switch (measure.kind) {
    case "aggregate": {
      const { op, fieldId } = measure.aggregate;
      const table = tableName(measure.datasetId);
      if (!fieldId)
        // A count reads rows; any other aggregation still needs its column.
        return op === "count"
          ? t("modelEditor.computesCount", { table })
          : t("modelEditor.computesNoColumn", {
              aggregate: aggregateLabel(t, op),
              table,
            });
      const column =
        fieldsFor(measure.datasetId).find((f) => f.id === fieldId)?.name ??
        fieldId;
      return t("modelEditor.computesAggregate", {
        aggregate: aggregateLabel(t, op),
        column,
        table,
      });
    }
    case "formula":
      return t("formula");
    case "rolling":
      return t("modelEditor.computesRolling", {
        base: measureName(measure.baseMeasureId),
        window: `${measure.window.length} ${t(
          `windowUnits.${measure.window.unit}`,
          { count: measure.window.length },
        )}`,
      });
    case "period_offset": {
      const preset = offsetPreset(measure.offset);
      return t("modelEditor.computesOffset", {
        output: t(`offsetOutputs.${measure.output}`),
        base: measureName(measure.baseMeasureId),
        comparison: preset
          ? t(`offsetPresets.${preset}`)
          : `${measure.offset.length} ${
              measure.offset.unit === "day" ||
              measure.offset.unit === "week" ||
              measure.offset.unit === "month"
                ? t(`windowUnits.${measure.offset.unit}`, {
                    count: measure.offset.length,
                  })
                : ""
            }`.trim(),
      });
    }
  }
}

/** Where a dimension reads its values: "Country in Sales". */
export function dimensionReads(
  t: T,
  dimension: ModelDimension,
  {
    tableName,
    fieldsFor,
  }: {
    tableName: (id: string) => string;
    fieldsFor: (datasetId: string) => readonly DataField[];
  },
): string {
  const column =
    fieldsFor(dimension.datasetId).find((f) => f.id === dimension.fieldId)
      ?.name ?? dimension.fieldId;
  return column
    ? t("modelEditor.dimensionReads", {
        column,
        table: tableName(dimension.datasetId),
      })
    : tableName(dimension.datasetId);
}

/**
 * A dimension's type: its time grain for a date or a time (the provider's
 * reporting date, an exact timestamp), else its column's type.
 */
export function dimensionType(
  t: T,
  dimension: ModelDimension,
  fieldsFor: (datasetId: string) => readonly DataField[],
): string {
  if (dimension.timeAlignment === "reporting_date") return t("reportingDate");
  if (dimension.timeAlignment === "instant") return t("instant");
  const type = fieldsFor(dimension.datasetId).find(
    (f) => f.id === dimension.fieldId,
  )?.type;
  return type ? t(`types.${type}`) : "";
}
