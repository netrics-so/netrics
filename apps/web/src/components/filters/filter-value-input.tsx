"use client";

import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { useState, type ReactElement } from "react";

import type {
  DashboardDataFilter,
  DashboardFilterValue,
} from "@netrics/domain";

import {
  filterValueKey,
  filterValueOfKey,
  useFilterValues,
} from "@/components/build/use-filter-values";
import type { FilterValuesFrom } from "@/lib/dashboard-data-api";
import { enteredValue } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * One shared filter's value as fields (web UI redesign, stage 5, Task 18;
 * spec "The filter bar", "Filters tab"): the filter bar's popover and
 * sheet, and the Filters tab's default selection and fixed scope. A
 * values filter is a Combobox (`multiple`) on useFilterValues: the
 * server's values searched as they are typed, in pages of 100, and a
 * typed value the data does not have taken as it is, marked quietly. A
 * range filter is two Inputs (dates for a date filter, numbers for a
 * number), either end may stay open.
 *
 * Nothing chosen (no value, an empty range) is null: every value. The
 * words of the Combobox are the screen flyout's, whose scope fields this
 * mirrors (call 19).
 */
export function FilterValueInput({
  workspaceId,
  filter,
  value,
  onChange,
  label,
  valuesFrom = {},
}: {
  workspaceId: string;
  filter: DashboardDataFilter;
  value: DashboardFilterValue | undefined;
  onChange(value: DashboardFilterValue | undefined): void;
  /** The field's name ("Region", "Default selection"). */
  label: string;
  /**
   * Where a values filter's values are read: the saved dashboard's
   * filter (`{ dashboardId }`, the dashboard page), or the model or table
   * at the versions the draft's widgets pin (the Studio).
   */
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
}): ReactElement {
  return filter.mode === "range" ? (
    <RangeInputs
      filter={filter}
      value={value ?? null}
      label={label}
      onChange={onChange}
    />
  ) : (
    <ValuesInput
      workspaceId={workspaceId}
      filter={filter}
      value={value ?? null}
      label={label}
      valuesFrom={valuesFrom}
      onChange={onChange}
    />
  );
}

function ValuesInput({
  workspaceId,
  filter,
  value,
  label,
  valuesFrom,
  onChange,
}: {
  workspaceId: string;
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  label: string;
  valuesFrom: Omit<FilterValuesFrom, "filterId">;
  onChange(value: DashboardFilterValue): void;
}) {
  const t = useT("screens");
  const bar = useT("filterBar");
  const locale = useLocale();
  const chosen =
    value?.kind === "values" ? value.values.map(filterValueKey) : [];
  const values = useFilterValues(workspaceId, filter, valuesFrom, {
    chosen,
    typedValues: true,
  });
  const number = new Intl.NumberFormat(locale);
  // A value the data does not have reads its own text, marked quietly.
  const labels = chosen.map((key) => {
    const text = values.labelOf(key) ?? key;
    return values.inData(key) === false
      ? t("flyout.notInData", { label: text })
      : text;
  });
  const summary =
    labels.length === 0
      ? bar("all")
      : labels.length <= 3
        ? new Intl.ListFormat(locale, { type: "conjunction" }).format(labels)
        : t("flyout.valuesMore", {
            first: labels.slice(0, 2).join(", "),
            count: number.format(labels.length - 2),
          });
  return (
    <Field label={label}>
      <Combobox
        multiple
        options={values.options}
        value={chosen}
        onValueChange={(keys) =>
          onChange(
            keys.length === 0
              ? null
              : { kind: "values", values: keys.map(filterValueOfKey) },
          )
        }
        summary={summary}
        selectShownLabel={t("flyout.selectShown")}
        clearShownLabel={t("flyout.clearShown")}
        searchLabel={t("flyout.valuesSearch")}
        emptyLabel={t("flyout.valuesNone")}
        search={{ value: values.search, onValueChange: values.setSearch }}
        loading={values.loading}
        loadingLabel={t("flyout.valuesLoading")}
        statusLabel={t("flyout.valuesShown", {
          shown: number.format(values.options.length),
          total: number.format(values.total),
        })}
        more={
          values.hasMore
            ? {
                label: t("flyout.showMore"),
                onLoad: values.loadMore,
                loading: values.loadingMore,
              }
            : undefined
        }
        loadError={
          values.error === null
            ? undefined
            : values.canRetry
              ? {
                  label: values.error,
                  retryLabel: t("flyout.retry"),
                  onRetry: values.retry,
                }
              : { label: values.error }
        }
        createOption={values.typed}
        createLabel={(text) => t("flyout.useValue", { value: text })}
      />
    </Field>
  );
}

function RangeInputs({
  filter,
  value,
  label,
  onChange,
}: {
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  label: string;
  onChange(value: DashboardFilterValue): void;
}) {
  const t = useT("screens");
  const type =
    filter.type === "date"
      ? "date"
      : filter.type === "number" ||
          filter.type === "integer" ||
          filter.type === "decimal"
        ? "number"
        : "text";
  const range =
    value?.kind === "range"
      ? value
      : { kind: "range" as const, from: null, to: null };
  const text = (raw: unknown) =>
    raw === null || raw === undefined ? "" : String(raw);
  // What was typed stays as typed ("1." on the way to "1.5") while it
  // reads as the value held; a new value from outside (a reset) shows as
  // that value.
  const [typed, setTyped] = useState<{ from?: string; to?: string }>({});
  const read = (input: string): unknown => {
    if (input === "") return null;
    try {
      return enteredValue(filter.type, input, false);
    } catch {
      // The server says what is wrong with it.
      return input;
    }
  };
  const shown = (edge: "from" | "to") => {
    const entry = typed[edge];
    return entry !== undefined &&
      JSON.stringify(read(entry)) === JSON.stringify(range[edge] ?? null)
      ? entry
      : text(range[edge]);
  };
  return (
    // Named by its label: two ranges each have a From and a To.
    <FieldGroup label={label}>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        {(["from", "to"] as const).map((edge) => (
          <Field
            key={edge}
            label={t(edge === "from" ? "flyout.scopeFrom" : "flyout.scopeTo")}
          >
            <Input
              type={type}
              value={shown(edge)}
              onChange={(event) => {
                const entry = event.target.value;
                setTyped((before) => ({ ...before, [edge]: entry }));
                const next = { ...range, [edge]: read(entry) };
                onChange(next.from === null && next.to === null ? null : next);
              }}
            />
          </Field>
        ))}
      </div>
    </FieldGroup>
  );
}
