"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { IconButton } from "@netrics/ui/components/icon-button";
import { InspectorSection } from "@netrics/ui/components/inspector-section";

import {
  effectiveFormat,
  fieldFits,
  PERIODS,
  periodLabel,
  TABLE_MEASURE_VALUES_MAX,
  type TableMeasureOp,
  type TableMeasureValue,
} from "@netrics/domain";

import { formatChoice } from "@/components/data/fields/format-field";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  defaultTableOp,
  tableValueOps,
  type BindableTable,
} from "@/lib/studio-tables";
import { KeptSelect } from "./kept-select";

/*
 * A table-bound measure widget's values and own period (spec "Per type",
 * the measure rows; #947, ADR 0032; web UI redesign, stage 5, Task 15).
 */

/** The rows (a count of them) as a Select value (never ""). */
const ROWS = ":rows";
/** "As the dashboard's filters say" / "No date field" (never ""). */
const NONE = ":none";

/**
 * One value (an `InspectorSection` "Value 1"): a field (or the rows) and
 * the aggregations that field's type allows (`aggregateAcceptsField`).
 * Numbers first (#959); other fields, JSON too, offer counts only. A
 * field the table lost stays listed, so it can be replaced.
 */
function TableValue({
  index,
  value,
  table,
  removable,
  onChange,
  onRemove,
}: {
  index: number;
  value: TableMeasureValue;
  table: BindableTable | undefined;
  removable: boolean;
  onChange: (value: TableMeasureValue) => void;
  onRemove: () => void;
}) {
  const t = useT("data.dashboard"),
    formats = useT("data");
  const field = table?.fields.find((entry) => entry.id === value.fieldId);
  const ops = tableValueOps(field?.type);
  const number = index + 1;
  const fields = table?.fields ?? [];
  return (
    <InspectorSection
      title={t("table.valueNumber", { number })}
      {...(removable
        ? {
            actions: (
              <IconButton
                variant="ghost"
                icon="trash"
                label={t("table.removeValue", { number })}
                onClick={onRemove}
              />
            ),
          }
        : {})}
    >
      <Field label={t("table.field")}>
        <KeptSelect
          value={value.fieldId ?? ROWS}
          options={[
            { value: ROWS, label: t("table.rows") },
            ...(value.fieldId !== undefined && !field
              ? [
                  {
                    value: value.fieldId,
                    label: t("table.missingField", { name: value.fieldId }),
                  },
                ]
              : []),
            ...fields
              .filter((entry) => fieldFits("value", entry))
              .map((entry) => ({
                value: entry.id,
                group: t("table.numberFields"),
                label: entry.format
                  ? t("table.fieldWithFormat", {
                      name: entry.name,
                      format: formats(
                        `fieldFormat.kinds.${formatChoice(entry.format) || "number"}`,
                      ),
                    })
                  : entry.name,
              })),
            ...fields
              .filter((entry) => !fieldFits("value", entry))
              .map((entry) => ({
                value: entry.id,
                group: t("table.otherFields"),
                label: entry.name,
              })),
          ]}
          onValueChange={(next) => {
            const fieldId = next === ROWS ? undefined : next;
            const chosen = fields.find((entry) => entry.id === fieldId);
            // A newly chosen field starts with its suggested aggregation
            // (#959): the average of a percentage, the sum of money. By
            // its effective format: its own, or a "percent" unit.
            const formatted =
              chosen !== undefined &&
              effectiveFormat({ field: chosen.format, unit: chosen.unit }) !==
                null;
            const op =
              !formatted && tableValueOps(chosen?.type).includes(value.op)
                ? value.op
                : defaultTableOp(chosen);
            onChange(
              fieldId === undefined
                ? { op: "count" }
                : ({ op, fieldId } as TableMeasureValue),
            );
          }}
        />
      </Field>
      <Field label={t("table.aggregation")}>
        <KeptSelect
          value={value.op}
          options={[
            ...(ops.includes(value.op)
              ? []
              : [{ value: value.op, label: t(`table.ops.${value.op}`) }]),
            ...ops.map((op) => ({ value: op, label: t(`table.ops.${op}`) })),
          ]}
          onValueChange={(next) =>
            onChange({
              ...value,
              op: next as TableMeasureOp,
            } as TableMeasureValue)
          }
        />
      </Field>
    </InspectorSection>
  );
}

/**
 * The values: one in a single value or chart, up to ten in a table
 * ("Add value"); all but the last can be removed.
 */
export function TableValuesField({
  view,
  values,
  table,
  onValue,
  onAdd,
  onRemove,
}: {
  view: string;
  values: readonly TableMeasureValue[];
  table: BindableTable | undefined;
  onValue: (index: number, value: TableMeasureValue) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const t = useT("data.dashboard");
  return (
    <FieldGroup label={t("table.values")} description={t("table.valuesHelp")}>
      {values.map((value, index) => (
        <TableValue
          key={index}
          index={index}
          value={value}
          table={table}
          removable={values.length > 1}
          onChange={(next) => onValue(index, next)}
          onRemove={() => onRemove(index)}
        />
      ))}
      {view === "table" ? (
        <div>
          <Button
            size="small"
            variant="secondary"
            icon="plus"
            disabled={!table || values.length >= TABLE_MEASURE_VALUES_MAX}
            onClick={onAdd}
          >
            {t("table.addValue")}
          </Button>
        </div>
      ) : null}
    </FieldGroup>
  );
}

/**
 * The widget's own period and the date field it reads: "As the
 * dashboard's filters say" or a period, and the table's reporting date or
 * another date field. A period without a date to read says so.
 */
export function TablePeriodFields({
  period,
  dateFieldId,
  table,
  onPeriod,
  onDateField,
}: {
  period: (typeof PERIODS)[number] | undefined;
  dateFieldId: string | undefined;
  table: BindableTable | undefined;
  onPeriod: (period: (typeof PERIODS)[number] | undefined) => void;
  onDateField: (dateFieldId: string | undefined) => void;
}) {
  const t = useT("data.dashboard"),
    locale = useLocale();
  const dateFields = table?.fields.filter((field) => field.type === "date");
  const reporting = table?.fields.find(
    (field) => field.id === table.reportingFieldId && field.type === "date",
  );
  return (
    <>
      <Field label={t("table.period")}>
        <KeptSelect
          value={period ?? NONE}
          options={[
            { value: NONE, label: t("table.periodFilters") },
            ...PERIODS.map((entry) => ({
              value: entry,
              label: periodLabel(entry, locale),
            })),
          ]}
          onValueChange={(next) =>
            onPeriod(
              next === NONE ? undefined : (next as (typeof PERIODS)[number]),
            )
          }
        />
      </Field>
      <Field
        label={t("table.dateField")}
        description={
          period !== undefined && dateFieldId === undefined && !reporting
            ? t("table.periodNeedsDate")
            : t("table.periodHelp")
        }
      >
        <KeptSelect
          value={dateFieldId ?? NONE}
          options={[
            {
              value: NONE,
              label: reporting
                ? t("table.dateFieldDefault", { name: reporting.name })
                : t("table.dateFieldNone"),
            },
            ...(dateFieldId !== undefined &&
            !dateFields?.some((field) => field.id === dateFieldId)
              ? [{ value: dateFieldId, label: dateFieldId }]
              : []),
            ...(dateFields ?? []).map((field) => ({
              value: field.id,
              label: field.name,
            })),
          ]}
          onValueChange={(next) =>
            onDateField(next === NONE ? undefined : next)
          }
        />
      </Field>
    </>
  );
}
