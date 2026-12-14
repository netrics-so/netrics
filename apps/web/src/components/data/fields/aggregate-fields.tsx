"use client";
import { useState } from "react";
import {
  aggregateAcceptsField,
  type DataField,
  type AggregateDefinition,
  type ModelDimension,
  type ModelMeasure,
  type ModelWindowUnit,
} from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { useT } from "@/lib/i18n/client";
import {
  OFFSET_PRESETS,
  offsetPreset,
  windowLengthMax,
  type WindowedMeasure,
} from "@/lib/model-measures";
import { ColumnSelect } from "./columns";

/** The Select value of a custom offset. */
const CUSTOM = "custom";
/**
 * The stored column of an aggregate that its operation cannot read, e.g. a
 * sum of text saved before the picker offered only fitting columns. It stays
 * shown, so the model can still be saved; previewing it fails (#631).
 */
export function unfitAggregateField(
  value: AggregateDefinition,
  fields: readonly DataField[],
): DataField | undefined {
  const field = fields.find((f) => f.id === value.fieldId);
  return field && !aggregateAcceptsField(value.op, field.type)
    ? field
    : undefined;
}
/** Switches the operation; a column the new one cannot read is dropped (#631). */
export function changeAggregateOperation(
  value: AggregateDefinition,
  op: AggregateDefinition["op"],
  fields: readonly DataField[],
): AggregateDefinition {
  const field = fields.find((f) => f.id === value.fieldId);
  return {
    ...value,
    op,
    fieldId:
      field && !aggregateAcceptsField(op, field.type)
        ? undefined
        : value.fieldId,
  };
}

const GRID = "grid min-w-0 gap-4 compact:grid-cols-2";

export function AggregateFields({
  fields,
  value,
  onChange,
  showName = true,
  errors = {},
  searchable = false,
}: {
  fields: DataField[];
  value: AggregateDefinition;
  onChange: (next: AggregateDefinition) => void;
  showName?: boolean;
  /** What is wrong with the column or the snapshot date, said at it. */
  errors?: { field?: string; orderBy?: string };
  /** Long column lists get a search field (ColumnPicker). */
  searchable?: boolean;
}) {
  const t = useT("data");
  const unfit = unfitAggregateField(value, fields);
  const operations = [
    "sum",
    "count",
    "distinct_count",
    "avg",
    "min",
    "max",
    "last",
    "any",
    "all",
  ] as const;
  const opLabel = (op: AggregateDefinition["op"]) =>
    t(op === "last" ? "lastAggregate" : op);
  return (
    <div className={GRID}>
      {showName ? (
        <Field label={t("aggregateName")}>
          <Input
            required
            maxLength={100}
            autoComplete="off"
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        </Field>
      ) : null}
      <Field label={t("aggregate")}>
        <Select
          value={value.op}
          options={operations.map((op) => ({ value: op, label: opLabel(op) }))}
          onValueChange={(op) =>
            onChange(
              changeAggregateOperation(
                value,
                op as AggregateDefinition["op"],
                fields,
              ),
            )
          }
        />
      </Field>
      <ColumnSelect
        label={t("field")}
        fields={fields.filter((f) => aggregateAcceptsField(value.op, f.type))}
        value={value.fieldId ?? ""}
        empty={value.op === "count"}
        error={errors.field}
        searchable={searchable}
        {...(unfit
          ? {
              unfit: {
                id: unfit.id,
                label: t("unfitColumn", { name: unfit.name }),
              },
              description: t("unfitColumnHint", {
                name: unfit.name,
                aggregate: opLabel(value.op),
              }),
            }
          : {})}
        onChange={(fieldId) =>
          onChange({ ...value, fieldId: fieldId || undefined })
        }
      />
      {value.op === "last" ? (
        <ColumnSelect
          label={t("orderBy")}
          fields={fields.filter(
            (f) => f.type === "date" || f.type === "timestamp",
          )}
          value={value.orderBy ?? ""}
          error={errors.orderBy}
          searchable={searchable}
          onChange={(orderBy) => onChange({ ...value, orderBy })}
        />
      ) : null}
    </div>
  );
}
export function WindowedMeasureFields({
  measure,
  baseMeasures,
  timeDimensions,
  onChange,
  errors = {},
}: {
  measure: WindowedMeasure;
  baseMeasures: ModelMeasure[];
  timeDimensions: ModelDimension[];
  onChange: (next: WindowedMeasure) => void;
  /** What is wrong with the base or the date, said at it. */
  errors?: { base?: string; timeDimension?: string };
}) {
  const t = useT("data");
  const preset =
    measure.kind === "period_offset" ? offsetPreset(measure.offset) : null;
  const [customOffset, setCustomOffset] = useState(false);
  const custom = measure.kind === "period_offset" && (customOffset || !preset);
  const span = measure.kind === "rolling" ? measure.window : measure.offset;
  const setSpan = (unit: ModelWindowUnit, length: number) => {
    // Keep what was typed; an out-of-range length is flagged, not clamped.
    const next = { unit, length };
    onChange(
      measure.kind === "rolling"
        ? { ...measure, window: next }
        : { ...measure, offset: next },
    );
  };
  const lengthMax = windowLengthMax(span.unit),
    lengthInvalid = span.length > lengthMax,
    lengthLimit = {
      max: lengthMax,
      // Year and range offsets are presets without a length input.
      unit: ["day", "week", "month"].includes(span.unit)
        ? t(`windowUnits.${span.unit as ModelWindowUnit}`, {
            count: lengthMax,
          })
        : "",
    };
  return (
    <div className={GRID}>
      <Field
        label={t("baseMeasure")}
        description={t(
          measure.kind === "rolling" ? "rollingHelp" : "offsetHelp",
        )}
        error={errors.base}
      >
        <Select
          required
          value={measure.baseMeasureId || null}
          placeholder={t("choose")}
          options={baseMeasures.map((m) => ({ value: m.id, label: m.name }))}
          onValueChange={(baseMeasureId) =>
            onChange({ ...measure, baseMeasureId })
          }
        />
      </Field>
      <Field
        label={t("timeDimension")}
        description={t(
          timeDimensions.length ? "timeDimensionHelp" : "noTimeDimension",
        )}
        error={errors.timeDimension}
      >
        <Select
          required
          value={measure.timeDimensionId || null}
          placeholder={t("choose")}
          options={timeDimensions.map((d) => ({ value: d.id, label: d.name }))}
          onValueChange={(timeDimensionId) =>
            onChange({ ...measure, timeDimensionId })
          }
        />
      </Field>
      {measure.kind === "period_offset" ? (
        <Field label={t("compareWith")}>
          <Select
            value={custom ? CUSTOM : (preset ?? CUSTOM)}
            options={[
              ...OFFSET_PRESETS.map((p) => ({
                value: p.key,
                label: t(`offsetPresets.${p.key}`),
              })),
              { value: CUSTOM, label: t("offsetPresets.custom") },
            ]}
            onValueChange={(key) => {
              const next = OFFSET_PRESETS.find((p) => p.key === key);
              setCustomOffset(!next);
              if (next)
                onChange({
                  ...measure,
                  offset: { unit: next.unit, length: next.length },
                });
              else if (
                measure.offset.unit === "year" ||
                measure.offset.unit === "range"
              )
                onChange({ ...measure, offset: { unit: "day", length: 1 } });
            }}
          />
        </Field>
      ) : null}
      {measure.kind === "rolling" || custom ? (
        <>
          <Field
            label={t(
              measure.kind === "rolling" ? "windowLength" : "offsetLength",
            )}
            {...(lengthInvalid
              ? { error: t("windowLengthInvalid", lengthLimit) }
              : { description: t("windowLengthLimit", lengthLimit) })}
          >
            <Input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={lengthMax}
              step={1}
              value={span.length}
              onChange={(e) =>
                setSpan(
                  span.unit as ModelWindowUnit,
                  Math.max(1, Math.trunc(Number(e.target.value)) || 1),
                )
              }
            />
          </Field>
          <Field label={t("windowUnit")}>
            <Select
              value={span.unit}
              options={(["day", "week", "month"] as const).map((unit) => ({
                value: unit,
                label: t(`windowUnits.${unit}`, { count: span.length }),
              }))}
              onValueChange={(unit) =>
                setSpan(unit as ModelWindowUnit, span.length)
              }
            />
          </Field>
        </>
      ) : null}
      {measure.kind === "period_offset" ? (
        <Field label={t("offsetOutput")}>
          <Select
            value={measure.output}
            options={(["value", "change", "percent_change"] as const).map(
              (output) => ({
                value: output,
                label: t(`offsetOutputs.${output}`),
              }),
            )}
            onValueChange={(output) =>
              onChange({
                ...measure,
                output: output as typeof measure.output,
              })
            }
          />
        </Field>
      ) : null}
    </div>
  );
}
