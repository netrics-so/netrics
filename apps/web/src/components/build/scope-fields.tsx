"use client";

import { Checkbox } from "@netrics/ui/components/checkbox";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useState } from "react";

import type {
  DashboardDataFilter,
  DashboardFilterValue,
} from "@netrics/domain";

import type { FilterValuesFrom } from "@/lib/dashboard-data-api";
import { enteredValue } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  filterValueKey,
  filterValueOfKey,
  useFilterValues,
} from "./use-filter-values";

/*
 * A screen's fixed scope as fields (#500; spec "Screens", "Limit what
 * this screen shows"): one Checkbox per shared filter of the dashboard,
 * and under a ticked one what the screen may show of it. A values filter
 * is a Combobox (`multiple`) on useFilterValues: the server searches the
 * filter's values in pages of 100 as it is typed in, "Show 100 more"
 * lists more, and a typed value that is not in the data is taken as it
 * is, marked quietly as not in the data yet. A range filter is two
 * Inputs, dates for a date filter and numbers for a number. A scoped
 * filter the dashboard no longer has stays listed, marked, so it can be
 * unticked (saving it as it is fails on the server).
 *
 * Controlled: `value` holds a key per ticked filter (its value may not
 * restrict anything yet: the form checks that before it saves).
 */

type ScopeValue = Record<string, DashboardFilterValue>;

export function ScopeFields({
  workspaceId,
  dashboardId,
  filters,
  value,
  onChange,
  disabled = false,
  error,
  valuesFrom = { dashboardId },
}: {
  workspaceId: string;
  dashboardId: string;
  /**
   * Where a values filter's values are read: the saved dashboard's filter
   * (default), or, for a draft (the Studio's slide scope), the model or
   * table at the versions the draft's widgets pin.
   */
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
  /** The dashboard's shared filters, as saved. */
  filters: DashboardDataFilter[];
  value: ScopeValue;
  /**
   * `step` "typing": a change typed in a range's From or To (the Studio
   * joins its keystrokes into one undo step); a choice has none.
   */
  onChange: (value: ScopeValue, step?: "typing") => void;
  disabled?: boolean;
  /** What is wrong with the scope (a ticked filter without a value). */
  error?: string;
}) {
  const t = useT("screens");
  const without = (id: string) =>
    Object.fromEntries(Object.entries(value).filter(([key]) => key !== id));
  const gone = Object.keys(value).filter(
    (id) => !filters.some((filter) => filter.id === id),
  );
  return (
    <FieldGroup
      label={t("flyout.scopeLabel")}
      disabled={disabled}
      {...(error ? { error } : {})}
    >
      <div className="flex min-w-0 flex-col gap-1">
        {filters.map((filter) => {
          const ticked = filter.id in value;
          return (
            <div key={filter.id} className="flex min-w-0 flex-col gap-2">
              <Checkbox
                label={filter.name}
                checked={ticked}
                disabled={disabled}
                onCheckedChange={(on) =>
                  onChange(
                    on
                      ? {
                          ...value,
                          [filter.id]:
                            filter.mode === "values"
                              ? { kind: "values", values: [] }
                              : { kind: "range", from: null, to: null },
                        }
                      : without(filter.id),
                  )
                }
              />
              {ticked ? (
                // Under its box, in line with the label.
                <div className="min-w-0 ps-8 pb-2">
                  {filter.mode === "values" ? (
                    <ValuesField
                      workspaceId={workspaceId}
                      valuesFrom={valuesFrom}
                      filter={filter}
                      value={value[filter.id] ?? null}
                      disabled={disabled}
                      onChange={(next) =>
                        onChange({ ...value, [filter.id]: next })
                      }
                    />
                  ) : (
                    <RangeFields
                      filter={filter}
                      value={value[filter.id] ?? null}
                      disabled={disabled}
                      onChange={(next) =>
                        onChange({ ...value, [filter.id]: next }, "typing")
                      }
                    />
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
        {gone.map((id) => (
          <Checkbox
            key={id}
            // Its name went with the filter, and its id means nothing to a
            // reader: listed only to be unticked.
            label={t("flyout.removedFilter")}
            checked
            disabled={disabled}
            onCheckedChange={(on) => (on ? undefined : onChange(without(id)))}
            badges={
              <StatusChip tone="warning">{t("flyout.filterGone")}</StatusChip>
            }
          />
        ))}
      </div>
    </FieldGroup>
  );
}

/** A values filter's choice: the server's values, searched as typed. */
function ValuesField({
  workspaceId,
  valuesFrom,
  filter,
  value,
  disabled,
  onChange,
}: {
  workspaceId: string;
  valuesFrom: Omit<FilterValuesFrom, "filterId">;
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  disabled: boolean;
  onChange: (value: DashboardFilterValue) => void;
}) {
  const t = useT("screens");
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
    const label = values.labelOf(key) ?? key;
    return values.inData(key) === false
      ? t("flyout.notInData", { label })
      : label;
  });
  const summary =
    labels.length === 0
      ? t("flyout.chooseValues")
      : labels.length <= 3
        ? new Intl.ListFormat(locale, { type: "conjunction" }).format(labels)
        : t("flyout.valuesMore", {
            first: labels.slice(0, 2).join(", "),
            count: number.format(labels.length - 2),
          });
  return (
    <Field label={t("flyout.scopeValues", { name: filter.name })} labelHidden>
      <Combobox
        multiple
        options={values.options}
        value={chosen}
        onValueChange={(keys) =>
          onChange({ kind: "values", values: keys.map(filterValueOfKey) })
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
        createLabel={(label) => t("flyout.useValue", { value: label })}
        disabled={disabled}
      />
    </Field>
  );
}

/** A range filter's choice: from and to, either may stay open. */
function RangeFields({
  filter,
  value,
  disabled,
  onChange,
}: {
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  disabled: boolean;
  onChange: (value: DashboardFilterValue) => void;
}) {
  const t = useT("screens");
  const type =
    filter.type === "date"
      ? "date"
      : filter.type === "number" || filter.type === "integer"
        ? "number"
        : "text";
  const range =
    value?.kind === "range"
      ? value
      : { kind: "range" as const, from: null, to: null };
  const text = (raw: unknown) =>
    raw === null || raw === undefined ? "" : String(raw);
  // What was typed stays as typed ("1." on the way to "1.5", a "-")
  // while it reads as the value held; a new value from outside (a
  // reset) shows as that value.
  const [typed, setTyped] = useState<{ from?: string; to?: string }>({});
  const shown = (edge: "from" | "to") => {
    const entry = typed[edge];
    return entry !== undefined &&
      JSON.stringify(read(entry)) === JSON.stringify(range[edge] ?? null)
      ? entry
      : text(range[edge]);
  };
  const read = (input: string): unknown => {
    if (input === "") return null;
    try {
      return enteredValue(filter.type, input, false);
    } catch {
      // The server says what is wrong with it.
      return input;
    }
  };
  return (
    // Named by its filter: two ranges each have a From and a To.
    <div
      role="group"
      aria-label={t("flyout.scopeValues", { name: filter.name })}
      className="grid min-w-0 grid-cols-2 gap-3"
    >
      {(["from", "to"] as const).map((edge) => (
        <Field
          key={edge}
          label={t(edge === "from" ? "flyout.scopeFrom" : "flyout.scopeTo")}
        >
          <Input
            type={type}
            value={shown(edge)}
            disabled={disabled}
            onChange={(event) => {
              const entry = event.target.value;
              setTyped((before) => ({ ...before, [edge]: entry }));
              onChange({ ...range, [edge]: read(entry) });
            }}
          />
        </Field>
      ))}
    </div>
  );
}
