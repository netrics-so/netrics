"use client";
import { useMemo, useState, type ComponentProps } from "react";
import {
  aggregateAcceptsField,
  type DataField,
  type AggregateDefinition,
  type ModelDimension,
  type ModelMeasure,
  type ModelWindowUnit,
} from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { useT } from "@/lib/i18n/client";
import {
  OFFSET_PRESETS,
  offsetPreset,
  windowLengthMax,
  type WindowedMeasure,
} from "@/lib/model-measures";

/**
 * The Select value of "no column" where a column may stay empty: no
 * field id holds a NUL, so it never stands for a column (one whose id is
 * "none", say).
 */
const NO_COLUMN = "\u0000none";
/** The Select value of a custom offset. */
const CUSTOM = "custom";

/**
 * From this many columns on, a `searchable` column choice gets a search
 * field (Combobox); a shorter list stays a Select or checkboxes, all of
 * it in view.
 */
export const SEARCH_COLUMNS_FROM = 13;

/**
 * The control that picks one column (no label of its own: a Field wraps
 * it and passes its id, description and invalid state). The one rule for
 * every column picker of the Data area's forms: from SEARCH_COLUMNS_FROM
 * columns on it is a searchable Combobox, below it a Select with the
 * whole list in view. `columns` is the number of the table's columns,
 * not of the options: entries like "None" do not count, and the control
 * keeps its type while a row's offered list narrows.
 *
 * A chosen column that is not among the options (gone from the data) is
 * shown as missing in both, "Not in this data any more", so the form can
 * say what to do about it. Used by ColumnSelect, the append's column
 * matches and the calculation and condition builders.
 */
export function ColumnPicker({
  options,
  columns,
  value,
  onValueChange,
  searchable = true,
  ...control
}: {
  options: { value: string; label: string; disabled?: boolean }[];
  /** How many columns the table has (decides Select or Combobox). */
  columns: number;
  value: string | null;
  onValueChange: (value: string) => void;
  /** False keeps it a Select at any length (the legacy model editor). */
  searchable?: boolean;
} & Pick<
  ComponentProps<typeof Select>,
  | "placeholder"
  | "disabled"
  | "required"
  | "id"
  | "aria-describedby"
  | "aria-invalid"
  | "aria-label"
>) {
  const t = useT("data");
  const missing = t("stepForm.columnGone");
  if (searchable && columns >= SEARCH_COLUMNS_FROM)
    return (
      <Combobox
        {...control}
        value={value}
        options={options}
        onValueChange={onValueChange}
        searchLabel={t("stepForm.searchColumns")}
        emptyLabel={t("stepForm.noColumn")}
        unavailableLabel={missing}
      />
    );
  // The Select shows only what its options name: a missing column is
  // one more, unchoosable entry, so it reads as missing, not as nothing.
  const known = value === null || options.some((o) => o.value === value);
  return (
    <Select
      {...control}
      value={value}
      options={
        known
          ? options
          : [...options, { value: value!, label: missing, disabled: true }]
      }
      onValueChange={onValueChange}
    />
  );
}

/**
 * One column of `fields`, labelled. Empty shows "Choose…"; with `empty`
 * a "None" option clears it again. A stored column that no longer fits
 * stays as a choice (`unfit`). `searchable`: a long list (a table of 500
 * columns) gets a search field (ColumnPicker). `error` marks it and says
 * why, at it.
 */
export function ColumnSelect({
  label,
  fields,
  value,
  onChange,
  empty = false,
  disabled = false,
  describedBy,
  description,
  error,
  unfit,
  searchable = false,
}: {
  label: string;
  fields: DataField[];
  value: string;
  onChange: (value: string) => void;
  empty?: boolean;
  disabled?: boolean;
  describedBy?: string;
  /** One line under it, tied to it. */
  description?: string;
  /** What is wrong with the choice (it is then aria-invalid). */
  error?: string;
  /** The stored column, kept as a choice although it no longer fits. */
  unfit?: { id: string; label: string };
  searchable?: boolean;
}) {
  const t = useT("data");
  const none = empty && !!value;
  const options = useMemo(
    () => [
      ...(none ? [{ value: NO_COLUMN, label: t("noColumn") }] : []),
      ...fields.map((f) => ({ value: f.id, label: f.name })),
      ...(unfit ? [{ value: unfit.id, label: unfit.label }] : []),
    ],
    [none, fields, unfit?.id, unfit?.label, t],
  );
  return (
    <Field label={label} description={description} error={error}>
      <ColumnPicker
        searchable={searchable}
        columns={fields.length}
        value={value || null}
        placeholder={t("choose")}
        disabled={disabled}
        required={!empty}
        aria-describedby={describedBy}
        options={options}
        onValueChange={(next) => onChange(next === NO_COLUMN ? "" : next)}
      />
    </Field>
  );
}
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
/**
 * Columns to tick, as a named group of checkboxes. `searchable`: a long
 * list (500 columns) is one control instead, which opens to a search
 * field over the columns, each ticked or not, and says how many are
 * chosen. `error` marks it and says why.
 */
export function ColumnChecks({
  label,
  fields,
  value,
  onChange,
  error,
  searchable = false,
}: {
  label: string;
  fields: DataField[];
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
  searchable?: boolean;
}) {
  const t = useT("data");
  // Chosen columns that are gone from the data: said under the control,
  // with a way to drop them; the form refuses them on apply.
  const known = new Set(fields.map((field) => field.id));
  const stale = value.filter((id) => !known.has(id));
  const description = stale.length
    ? t("stepForm.columnsGone", { count: stale.length })
    : undefined;
  const dropStale = stale.length ? (
    <div>
      <Button
        type="button"
        variant="ghost"
        size="small"
        onClick={() => onChange(value.filter((id) => known.has(id)))}
      >
        {t("stepForm.dropGoneColumns", { count: stale.length })}
      </Button>
    </div>
  ) : null;
  if (searchable && fields.length >= SEARCH_COLUMNS_FROM)
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <Field label={label} error={error} description={description}>
          <Combobox
            multiple
            options={fields.map((field) => ({
              // Rebuilt each render; the Combobox compares them by content.
              value: field.id,
              label: field.name,
            }))}
            value={value}
            onValueChange={onChange}
            summary={t("stepForm.columnsChosen", {
              count: value.length - stale.length,
              total: fields.length,
            })}
            selectShownLabel={t("stepForm.selectShown")}
            clearShownLabel={t("stepForm.clearShown")}
            searchLabel={t("stepForm.searchColumns")}
            emptyLabel={t("stepForm.noColumn")}
          />
        </Field>
        {dropStale}
      </div>
    );
  return (
    <FieldGroup label={label} error={error} description={description}>
      <div className="grid min-w-0 gap-x-4 phone:grid-cols-2">
        {fields.map((field) => (
          <Checkbox
            key={field.id}
            label={field.name}
            checked={value.includes(field.id)}
            onCheckedChange={(checked) =>
              onChange(
                checked
                  ? [...value, field.id]
                  : value.filter((id) => id !== field.id),
              )
            }
          />
        ))}
      </div>
      {dropStale}
    </FieldGroup>
  );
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
