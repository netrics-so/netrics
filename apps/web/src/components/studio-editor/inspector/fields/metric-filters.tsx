"use client";

import { Button } from "@netrics/ui/components/button";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Select } from "@netrics/ui/components/select";
import { useState } from "react";

import type { WorkspaceMetric } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";
import {
  dimensionLabel,
  dimensionPatch,
  filterDimensions,
} from "@/lib/studio-inspector";
import type { DataWidget } from "@/lib/studio-widgets";

import { useDimensionValues } from "./use-metric-choices";

/*
 * A metric binding's filters (spec "Per type": "dimension filters as
 * chips with an Add filter"; web UI redesign, stage 5, Task 14): one row
 * per dimension filtered on, its dimension and its value (one of the
 * largest values over the widget's period, as before), and Remove; "Add
 * filter" adds a row for a dimension not filtered yet, which counts once
 * a value is chosen. The rows are the Goals flyout's (`goal-flyout.tsx`),
 * so a filter reads the same wherever a metric is bound.
 */

type Row = { dimension: string; value: string | null };

export function MetricFilters({
  workspaceId,
  widget,
  metric,
  update,
}: {
  workspaceId: string;
  widget: DataWidget;
  metric: WorkspaceMetric;
  update: (patch: WidgetPatch) => void;
}) {
  const t = useT("studio.fields.metric");
  // Rows chosen without a value yet; the values live in the binding.
  const [pending, setPending] = useState<string[]>([]);
  const choosable = filterDimensions(metric, widget);
  if (choosable.length === 0) return null;
  const nameOf = (dimension: string) =>
    metric.dimensionNames?.[dimension] ?? dimensionLabel(dimension);
  const filtered = choosable.filter(
    (dimension) => (widget.dimensions[dimension] ?? null) !== null,
  );
  const rows: Row[] = [
    ...filtered.map((dimension) => ({
      dimension,
      value: widget.dimensions[dimension] ?? null,
    })),
    ...pending
      .filter(
        (dimension) =>
          choosable.includes(dimension) && !filtered.includes(dimension),
      )
      .map((dimension) => ({ dimension, value: null })),
  ];
  const used = new Set(rows.map((row) => row.dimension));
  const free = choosable.filter((dimension) => !used.has(dimension));

  function setRow(row: Row, next: Row) {
    // One edit: the row's old filter goes, its new value (if any) comes.
    const { [row.dimension]: _old, ...rest } = widget.dimensions;
    if (row.value !== null || next.value !== null)
      update(
        next.value === null
          ? dimensionPatch(widget, row.dimension, null)
          : dimensionPatch(
              { ...widget, dimensions: rest },
              next.dimension,
              next.value,
            ),
      );
    setPending((list) => {
      const others = list.filter(
        (dimension) =>
          dimension !== row.dimension && dimension !== next.dimension,
      );
      return next.value === null ? [...others, next.dimension] : others;
    });
  }
  function removeRow(row: Row) {
    setPending((list) =>
      list.filter((dimension) => dimension !== row.dimension),
    );
    if (row.value !== null) update(dimensionPatch(widget, row.dimension, null));
  }

  return (
    <FieldGroup label={t("filters")} description={t("filtersHelp")}>
      <div className="flex min-w-0 flex-col gap-3">
        {rows.map((row, index) => (
          <FilterRow
            key={row.dimension}
            workspaceId={workspaceId}
            widget={widget}
            row={row}
            number={index + 1}
            dimensions={[row.dimension, ...free]}
            nameOf={nameOf}
            onChange={(next) => setRow(row, next)}
            onRemove={() => removeRow(row)}
          />
        ))}
        <div>
          <Button
            variant="secondary"
            size="small"
            icon="plus"
            disabled={free.length === 0}
            {...(free.length === 0
              ? { disabledReason: t("everyDimension") }
              : {})}
            onClick={() => {
              const next = free[0];
              if (next) setPending((list) => [...list, next]);
            }}
          >
            {t("addFilter")}
          </Button>
        </div>
      </div>
    </FieldGroup>
  );
}

/** One filter: its dimension, its value (one of the largest), Remove. */
function FilterRow({
  workspaceId,
  widget,
  row,
  number,
  dimensions,
  nameOf,
  onChange,
  onRemove,
}: {
  workspaceId: string;
  widget: DataWidget;
  row: Row;
  number: number;
  /** This row's dimension first, then those no other row filters. */
  dimensions: readonly string[];
  nameOf: (dimension: string) => string;
  onChange: (row: Row) => void;
  onRemove: () => void;
}) {
  const t = useT("studio.fields.metric");
  const [search, setSearch] = useState("");
  const { values, error } = useDimensionValues(
    workspaceId,
    widget,
    row.dimension,
  );
  const needle = search.trim().toLocaleLowerCase();
  const options: ComboboxOption[] = (values ?? [])
    .filter(
      (value) =>
        needle === "" ||
        value.label.toLocaleLowerCase().includes(needle) ||
        value.key.toLocaleLowerCase().includes(needle),
    )
    .map((value) => ({ value: value.key, label: value.label }));
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Field label={t("filterDimension", { number })} labelHidden>
        <Select
          options={dimensions.map((dimension) => ({
            value: dimension,
            label: nameOf(dimension),
          }))}
          value={row.dimension}
          onValueChange={(dimension) => {
            if (dimension !== row.dimension)
              onChange({ dimension, value: null });
          }}
        />
      </Field>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <Field label={t("filterValue", { number })} labelHidden>
          <Combobox
            options={options}
            value={row.value}
            onValueChange={(value) =>
              onChange({ dimension: row.dimension, value })
            }
            search={{ value: search, onValueChange: setSearch }}
            loading={values === null && error === null}
            loadingLabel={t("valuesLoading")}
            statusLabel={t("valuesStatus", { count: values?.length ?? 0 })}
            {...(error ? { loadError: { label: error } } : {})}
            // A saved value not among the largest reads as itself.
            labelOf={(key) =>
              values?.find((value) => value.key === key)?.label ?? key
            }
            placeholder={t("valuePlaceholder")}
            searchLabel={t("searchValues")}
            emptyLabel={t("noValue")}
          />
        </Field>
        <IconButton
          icon="close"
          variant="ghost"
          label={t("removeFilter", { number })}
          onClick={onRemove}
        />
      </div>
    </div>
  );
}
