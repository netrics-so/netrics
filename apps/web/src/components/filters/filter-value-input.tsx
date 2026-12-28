"use client";

import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { useRef, useState, type ReactElement } from "react";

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
import { hasValueLabels } from "@/lib/filter-values";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * One shared filter's value as fields (spec "The filter bar", "Filters
 * tab"): the filter bar's popover and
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
  description,
  valuesFrom = {},
  resets = 0,
}: {
  workspaceId: string;
  filter: DashboardDataFilter;
  value: DashboardFilterValue | undefined;
  onChange(value: DashboardFilterValue | undefined): void;
  /** The field's name ("Region", "Default selection"). */
  label: string;
  /** One line under the field saying what it is for. */
  description?: string;
  /**
   * Where a values filter's values are read: the saved dashboard's
   * filter (`{ dashboardId }`, the dashboard page), or the model or table
   * at the versions the draft's widgets pin (the Studio).
   */
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
  /**
   * Counts the caller's resets (Reset filters): each one drops a typed
   * text, also when the value it resets to is the one already held (a
   * range left open, with a text that was no value typed in it).
   */
  resets?: number;
}): ReactElement {
  return filter.mode === "range" ? (
    <RangeInputs
      filter={filter}
      value={value ?? null}
      resets={resets}
      label={label}
      description={description}
      onChange={onChange}
    />
  ) : (
    <ValuesInput
      workspaceId={workspaceId}
      filter={filter}
      value={value ?? null}
      label={label}
      description={description}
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
  description,
  valuesFrom,
  onChange,
}: {
  workspaceId: string;
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  label: string;
  description: string | undefined;
  valuesFrom: Omit<FilterValuesFrom, "filterId">;
  onChange(value: DashboardFilterValue): void;
}) {
  const t = useT("screens");
  const bar = useT("filterBar");
  const locale = useLocale();
  const chosen =
    value?.kind === "values" ? value.values.map(filterValueKey) : [];
  // Nothing is read until the person reaches the field (its first focus
  // or press opens it): a tab or a sheet of several filters reads none
  // of their values just by showing them.
  const [wanted, setWanted] = useState(false);
  // A chosen value of a model dimension has a label to look up (a
  // table field's values are their own): read then too, so the field
  // names it, not its key, before it is opened (lookups follow the first
  // page). A field with nothing chosen reads nothing until reached.
  const mapping = filter.mappings[0];
  const labelled =
    chosen.length > 0 && mapping !== undefined && hasValueLabels(mapping);
  const values = useFilterValues(workspaceId, filter, valuesFrom, {
    chosen,
    typedValues: true,
    enabled: wanted || labelled,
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
    // The first focus or press inside starts the reads.
    <div
      className="min-w-0"
      onFocus={() => setWanted(true)}
      onPointerDown={() => setWanted(true)}
    >
      <Field label={label} {...(description ? { description } : {})}>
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
    </div>
  );
}

function RangeInputs({
  filter,
  value,
  label,
  description,
  resets,
  onChange,
}: {
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  label: string;
  description: string | undefined;
  resets: number;
  onChange(value: DashboardFilterValue): void;
}) {
  const t = useT("screens");
  const data = useT("data.dashboard");
  /** The last value this field sent (its own change, not one from outside). */
  const sent = useRef<string | null>(null);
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
  // What was typed stays as typed ("1." on the way to "1.5", or a text
  // that is no value yet) while the value held is the one this field
  // sent; a new value from outside drops every typed text and shows that
  // value, and so does a reset, whatever value it leaves.
  const [typed, setTyped] = useState<{ from?: string; to?: string }>({});
  const valueKey = JSON.stringify(value ?? null);
  const [heldKey, setHeldKey] = useState(valueKey);
  const [heldResets, setHeldResets] = useState(resets);
  if (heldKey !== valueKey || heldResets !== resets) {
    if (heldResets !== resets || sent.current !== valueKey) {
      setTyped({});
      sent.current = null;
    }
    setHeldKey(valueKey);
    setHeldResets(resets);
  }
  /** The value a text stands for; undefined when it is none. */
  const read = (input: string): unknown => {
    if (input === "") return null;
    try {
      return enteredValue(filter.type, input, false);
    } catch {
      return undefined;
    }
  };
  const shown = (edge: "from" | "to") => {
    const entry = typed[edge];
    return entry !== undefined &&
      (read(entry) === undefined ||
        JSON.stringify(read(entry)) === JSON.stringify(range[edge] ?? null))
      ? entry
      : text(range[edge]);
  };
  return (
    // Named by its label: two ranges each have a From and a To.
    <FieldGroup label={label} {...(description ? { description } : {})}>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        {(["from", "to"] as const).map((edge) => (
          <Field
            key={edge}
            label={t(edge === "from" ? "flyout.scopeFrom" : "flyout.scopeTo")}
            // A text that is no value of the filter's type stays as typed
            // and is not taken.
            {...(typed[edge] !== undefined && read(typed[edge]) === undefined
              ? { error: data("invalidValue") }
              : {})}
          >
            <Input
              type={type}
              value={shown(edge)}
              onChange={(event) => {
                const entry = event.target.value;
                setTyped((before) => ({ ...before, [edge]: entry }));
                const entered = read(entry);
                if (entered === undefined) return;
                const next = { ...range, [edge]: entered };
                const taken =
                  next.from === null && next.to === null ? null : next;
                sent.current = JSON.stringify(taken);
                onChange(taken);
              }}
            />
          </Field>
        ))}
      </div>
    </FieldGroup>
  );
}
