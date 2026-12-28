"use client";

import { Button } from "@netrics/ui/components/button";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Select } from "@netrics/ui/components/select";
import { focusables } from "@netrics/ui/lib/focusable";
import { useEffect, useRef, useState } from "react";

import type { WorkspaceMetric } from "@netrics/contracts";
import { CURRENCY_DIMENSION, RESOURCE_DIMENSION } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";
import {
  dimensionLabel,
  dimensionPatch,
  filterDimensions,
} from "@/lib/studio-inspector";
import type { DataWidget } from "@/lib/studio-widgets";

import { useListLoadError } from "../../shared/use-option-list";
import { useDimensionValues } from "./use-metric-choices";
import { useFilterRows, type FilterRow as Row } from "./use-filter-rows";

/*
 * A metric binding's filters (spec "Per type"): one row per dimension filtered on, its dimension and its value
 * (one of the largest values over the widget's period, as before), and
 * Remove; "Add filter" adds a row for a dimension not filtered yet, which
 * counts once a value is chosen. The rows are the Goals flyout's
 * (`goal-flyout.tsx`), so a filter reads the same wherever a metric is
 * bound.
 *
 * The rows are one ordered list with ids of their own
 * (`use-filter-rows.ts`, shared with the Goals flyout): a row keeps its place, number and focus when its dimension
 * or value changes; Add and Remove move the focus where it belongs.
 * Removing a row that filters is a removal like the others: its notice
 * offers Undo (`removed`, the inspector's).
 */

export function MetricFilters({
  workspaceId,
  widget,
  metric,
  update,
  removed,
}: {
  workspaceId: string;
  widget: DataWidget;
  metric: WorkspaceMetric;
  update: (patch: WidgetPatch) => void;
  /** The inspector's removal notice with Undo (`useRemovalNotice`). */
  removed?: ((input: { text: string }) => void) | undefined;
}) {
  const t = useT("studio.fields.metric");
  const choosable = filterDimensions(metric, widget);
  const filterRows = useFilterRows({
    dimensions: choosable,
    valueOf: (dimension) => widget.dimensions[dimension] ?? null,
  });
  const { rows, free } = filterRows;
  const nameOf = (dimension: string) =>
    metric.dimensionNames?.[dimension] ?? dimensionLabel(dimension);

  if (choosable.length === 0) return null;

  function setRow(
    row: Row,
    nextRow: { dimension: string; value: string | null },
  ) {
    // One edit: the row's old filter goes, its new value (if any) comes.
    const { [row.dimension]: _old, ...rest } = widget.dimensions;
    if (row.value !== null || nextRow.value !== null)
      update(
        nextRow.value === null
          ? dimensionPatch(widget, row.dimension, null)
          : dimensionPatch(
              { ...widget, dimensions: rest },
              nextRow.dimension,
              nextRow.value,
            ),
      );
    filterRows.changed(row, nextRow);
  }
  function removeRow(row: Row) {
    filterRows.removed(row);
    if (row.value === null) return;
    update(dimensionPatch(widget, row.dimension, null));
    removed?.({
      text: t("filterRemoved", { dimension: nameOf(row.dimension) }),
    });
  }

  return (
    <FieldGroup label={t("filters")} description={t("filtersHelp")}>
      <div className="flex min-w-0 flex-col gap-3">
        {/* A list, so a screen reader says how many filters there are and
            which one it is in (`role` keeps that in Safari, which drops
            it for a list without markers). */}
        {rows.length > 0 ? (
          <ul role="list" className="m-0 flex min-w-0 flex-col gap-3 p-0">
            {rows.map((row, index) => (
              <li key={row.id} ref={filterRows.rowRef(row.id)}>
                <FilterRow
                  workspaceId={workspaceId}
                  widget={widget}
                  row={row}
                  number={index + 1}
                  dimensions={[row.dimension, ...free]}
                  nameOf={nameOf}
                  onChange={(nextRow) => setRow(row, nextRow)}
                  onRemove={() => removeRow(row)}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <div ref={filterRows.addRef}>
          <Button
            variant="secondary"
            size="small"
            icon="plus"
            disabled={free.length === 0}
            {...(free.length === 0
              ? { disabledReason: t("everyDimension") }
              : {})}
            onClick={() => filterRows.added()}
          >
            {t("addFilter")}
          </Button>
        </div>
      </div>
    </FieldGroup>
  );
}

/**
 * The filters stored on a widget whose metric is gone (removed from its
 * source, or the source removed): listed as they are, each with Remove,
 * so the person sees what the widget still counts by. Nothing to add or
 * change until a metric is chosen; the canvas keeps them as before.
 */
export function StoredFilters({
  widget,
  update,
  removed,
}: {
  widget: DataWidget;
  update: (patch: WidgetPatch) => void;
  removed?: ((input: { text: string }) => void) | undefined;
}) {
  const t = useT("studio.fields.metric");
  const stored = Object.entries(widget.dimensions).filter(
    ([dimension]) =>
      dimension !== RESOURCE_DIMENSION && dimension !== CURRENCY_DIMENSION,
  );
  // After a Remove (its row goes with the focus in it): the next row's
  // Remove, else the previous row's, else, the list gone, the next control
  // in the tab, or the one before it. Acted on only when the change is
  // that removal.
  const group = useRef<HTMLDivElement>(null);
  const removes = useRef(new Map<string, HTMLButtonElement>());
  const pending = useRef<{
    dimension: string;
    index: number;
    count: number;
    parent: Element | null;
  } | null>(null);
  const shown = stored.map(([dimension]) => dimension);
  const key = shown.join(" ");
  useEffect(() => {
    const after = pending.current;
    if (!after) return;
    pending.current = null;
    const now = key === "" ? [] : key.split(" ");
    if (now.length !== after.count - 1 || now.includes(after.dimension)) return;
    const next = now[Math.min(after.index, now.length - 1)];
    if (next !== undefined) {
      removes.current.get(next)?.focus();
      return;
    }
    // The last one: the next control after where the list was, else the
    // one before it (the binding's last field).
    const place = group.current;
    if (!place) return;
    const controls = focusables(after.parent);
    const following = controls.find(
      (element) =>
        place.compareDocumentPosition(element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    );
    (
      following ?? controls.filter((element) => element !== place).at(-1)
    )?.focus();
  }, [key]);
  return (
    <div ref={group} className="contents">
      {stored.length > 0 ? (
        <StoredFilterList
          stored={stored}
          removes={removes}
          onRemove={(dimension, index) => {
            pending.current = {
              dimension,
              index,
              count: stored.length,
              parent: group.current?.closest('[role="tabpanel"]') ?? null,
            };
            update(dimensionPatch(widget, dimension, null));
            removed?.({
              text: t("filterRemoved", {
                dimension: dimensionLabel(dimension),
              }),
            });
          }}
        />
      ) : null}
    </div>
  );
}

/** The stored filters' list, each with Remove. */
function StoredFilterList({
  stored,
  removes,
  onRemove,
}: {
  stored: [string, string][];
  removes: { current: Map<string, HTMLButtonElement> };
  onRemove: (dimension: string, index: number) => void;
}) {
  const t = useT("studio.fields.metric");
  return (
    <FieldGroup label={t("filters")} description={t("filtersKept")}>
      <ul role="list" className="m-0 flex min-w-0 flex-col gap-2 p-0">
        {stored.map(([dimension, value], index) => (
          <li
            key={dimension}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
          >
            <span className="min-w-0 text-sm break-words text-ink">
              {t("storedFilter", {
                dimension: dimensionLabel(dimension),
                value,
              })}
            </span>
            <IconButton
              ref={(element: HTMLButtonElement | null) => {
                if (element) removes.current.set(dimension, element);
                else removes.current.delete(dimension);
              }}
              icon="close"
              variant="ghost"
              label={t("removeFilter", { number: index + 1 })}
              onClick={() => onRemove(dimension, index)}
            />
          </li>
        ))}
      </ul>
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
  onChange: (row: { dimension: string; value: string | null }) => void;
  onRemove: () => void;
}) {
  const t = useT("studio.fields.metric");
  const [search, setSearch] = useState("");
  const { values, list } = useDimensionValues(
    workspaceId,
    widget,
    row.dimension,
  );
  const loadError = useListLoadError({ values: list });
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
            loading={list.status === "loading"}
            loadingLabel={t("valuesLoading")}
            statusLabel={t("valuesStatus", { count: values?.length ?? 0 })}
            {...(loadError ? { loadError } : {})}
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
