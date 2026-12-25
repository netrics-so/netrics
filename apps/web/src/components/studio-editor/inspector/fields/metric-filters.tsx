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
 * A metric binding's filters (spec "Per type"; web UI redesign, stage 5,
 * Task 14): one row per dimension filtered on, its dimension and its value
 * (one of the largest values over the widget's period, as before), and
 * Remove; "Add filter" adds a row for a dimension not filtered yet, which
 * counts once a value is chosen. The rows are the Goals flyout's
 * (`goal-flyout.tsx`), so a filter reads the same wherever a metric is
 * bound.
 *
 * The rows are one ordered list with ids of their own (fix round 1,
 * review I1): a row keeps its place, number and focus when its dimension
 * or value changes; a filter that appears from elsewhere (Undo) joins at
 * the end; one that goes from elsewhere leaves. Add puts the focus on the
 * new row's dimension; Remove on the next row's, else the previous row's,
 * else on "Add filter" (spec "Consistency rules").
 */

/** A row: its own id, its dimension, and whether it waits for a value. */
type Line = { id: string; dimension: string; pending: boolean };
type Row = { id: string; dimension: string; value: string | null };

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
  const choosable = filterDimensions(metric, widget);
  const valueOf = (dimension: string) => widget.dimensions[dimension] ?? null;
  // Rows added here count up; rows of filters set elsewhere are named by
  // their dimension, the same on every render until they are kept.
  const next = useRef(0);
  const [lines, setLines] = useState<Line[]>(() =>
    choosable
      .filter((dimension) => valueOf(dimension) !== null)
      .map((dimension) => ({
        id: `d:${dimension}`,
        dimension,
        pending: false,
      })),
  );
  // The rows as they stand: the kept lines whose filter is still there
  // (or which wait for a value), then filters set from elsewhere.
  const seen = new Set<string>();
  const kept = lines.filter((line) => {
    const keep =
      choosable.includes(line.dimension) &&
      !seen.has(line.dimension) &&
      (line.pending || valueOf(line.dimension) !== null);
    if (keep) seen.add(line.dimension);
    return keep;
  });
  const taken = new Set(kept.map((line) => line.id));
  const joined = choosable
    .filter((dimension) => !seen.has(dimension) && valueOf(dimension) !== null)
    .map((dimension) => {
      let id = `d:${dimension}`;
      for (let n = 2; taken.has(id); n++) id = `d:${dimension}:${n}`;
      taken.add(id);
      return { id, dimension, pending: false };
    });
  const current = [...kept, ...joined];
  const rows: Row[] = current.map((line) => ({
    id: line.id,
    dimension: line.dimension,
    value: valueOf(line.dimension),
  }));
  const used = new Set(rows.map((row) => row.dimension));
  const free = choosable.filter((dimension) => !used.has(dimension));

  // Where the focus goes after Add or Remove: a row's first control, or
  // "Add filter" (null).
  const [focus, setFocus] = useState<{ row: string | null } | null>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const addRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    setFocus(null);
    const root =
      focus.row === null ? addRef.current : rowRefs.current.get(focus.row);
    focusables(root ?? null)[0]?.focus();
  }, [focus]);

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
    setLines(
      current.map((line) =>
        line.id === row.id
          ? {
              id: line.id,
              dimension: nextRow.dimension,
              pending: nextRow.value === null,
            }
          : line,
      ),
    );
  }
  function removeRow(row: Row) {
    const index = rows.findIndex((entry) => entry.id === row.id);
    const after = rows[index + 1] ?? rows[index - 1] ?? null;
    setLines(current.filter((line) => line.id !== row.id));
    if (row.value !== null) update(dimensionPatch(widget, row.dimension, null));
    setFocus({ row: after?.id ?? null });
  }
  function addRow() {
    const dimension = free[0];
    if (!dimension) return;
    const line = { id: `n${next.current++}`, dimension, pending: true };
    setLines([...current, line]);
    setFocus({ row: line.id });
  }

  return (
    <FieldGroup label={t("filters")} description={t("filtersHelp")}>
      <div className="flex min-w-0 flex-col gap-3">
        {rows.map((row, index) => (
          <div
            key={row.id}
            ref={(element) => {
              if (element) rowRefs.current.set(row.id, element);
              else rowRefs.current.delete(row.id);
            }}
          >
            <FilterRow
              workspaceId={workspaceId}
              widget={widget}
              row={row}
              number={index + 1}
              dimensions={[row.dimension, ...free]}
              nameOf={(dimension) =>
                metric.dimensionNames?.[dimension] ?? dimensionLabel(dimension)
              }
              onChange={(nextRow) => setRow(row, nextRow)}
              onRemove={() => removeRow(row)}
            />
          </div>
        ))}
        <div ref={addRef}>
          <Button
            variant="secondary"
            size="small"
            icon="plus"
            disabled={free.length === 0}
            {...(free.length === 0
              ? { disabledReason: t("everyDimension") }
              : {})}
            onClick={addRow}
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
  onChange: (row: { dimension: string; value: string | null }) => void;
  onRemove: () => void;
}) {
  const t = useT("studio.fields.metric");
  const states = useT("workspace.routeStates");
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const { values, error } = useDimensionValues(
    workspaceId,
    widget,
    row.dimension,
    revision,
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
            {...(error
              ? {
                  loadError: {
                    label: error,
                    retryLabel: states("retry"),
                    onRetry: () => setRevision((value) => value + 1),
                  },
                }
              : {})}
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
