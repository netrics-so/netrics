"use client";
import { useMemo, type ComponentProps } from "react";
import type { DataField } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Select } from "@netrics/ui/components/select";
import { useT } from "@/lib/i18n/client";

/**
 * The Select value of "no column" where a column may stay empty: no
 * field id holds a NUL, so it never stands for a column (one whose id is
 * "none", say).
 */
const NO_COLUMN = "\u0000none";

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
