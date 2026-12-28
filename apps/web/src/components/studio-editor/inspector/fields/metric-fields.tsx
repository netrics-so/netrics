"use client";

import { Field } from "@netrics/ui/components/field";
import { NumberField } from "@netrics/ui/components/number-field";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";
import { DEFAULT_RESOURCE_NOUN, RESOURCE_DIMENSION } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import { typedStep, type WidgetPatch } from "@/lib/studio-document";
import {
  dimensionLabel,
  groupByOptions,
  groupByPatch,
} from "@/lib/studio-inspector";
import { resourceFieldLabel } from "@/lib/tile-resource";

import { useWidgetKey } from "../../context/studio-context";
import { heldNumber, useHeld } from "../../session/use-held";
import { MetricBinding, type MetricBindingProps } from "./metric-binding";
import { MetricFilters, StoredFilters } from "./metric-filters";
import { useResources } from "./use-metric-choices";
import type { FamilyContext } from "../families/types";

/*
 * The metric family's fields: metric, line, bar and table (spec "Per
 * type"), on the package. Data: the
 * binding (`metric-binding.tsx`) and its filters (`metric-filters.tsx`),
 * for a bar and a table the grouping; Style: the switches. Which group
 * sits in which tab is the family's (`families/metric.tsx`, …).
 */

/** The binding and its filters (the group "binding"). */
export function MetricDataFields(props: MetricBindingProps) {
  const { widget, metric, workspaceId, dispatch, side, removed } = props;
  // Kept across the save that gives a new widget its id.
  const key = useWidgetKey(widget.id);
  return (
    <>
      <MetricBinding {...props} />
      {metric ? (
        <MetricFilters
          key={`${key}:${side ?? ""}:${widget.metricKey}`}
          workspaceId={workspaceId}
          widget={widget}
          metric={metric}
          update={(patch: WidgetPatch) =>
            dispatch({ type: "updateWidget", widgetId: widget.id, patch })
          }
          removed={removed}
        />
      ) : (
        <StoredFilters
          widget={widget}
          update={(patch: WidgetPatch) =>
            dispatch({ type: "updateWidget", widgetId: widget.id, patch })
          }
          removed={removed}
        />
      )}
    </>
  );
}

/** The ids of a grouped widget's count field: an issue's link leads to it. */
export function groupLimitId(widgetId: string): string {
  return `metric-limit-${widgetId}`;
}

/** Whether a widget shows the count of bars or rows (a bar or a table). */
export function groupLimitShown(widget: unknown): boolean {
  const type = (widget as { type?: string }).type;
  return type === "bar" || type === "table";
}

type Grouped = Extract<DashboardWidget, { type: "bar" | "table" }>;

/**
 * A bar's or table's grouping (the group "grouping"): Group by (`Select`)
 * and the number of bars or rows (`NumberField`, 3 to 10). A number it
 * does not take is held as unfinished (Save refuses, the field is where
 * the issue leads) while the widget is a bar or a table.
 */
export function MetricGrouping({
  widget,
  metric,
  workspaceId,
  slideId,
  dispatch,
  updateOptions,
}: Pick<FamilyContext<Grouped["type"]>, "widget" | "slideId" | "dispatch"> & {
  /** A bar's or a table's `updateOptions`. */
  updateOptions: (patch: { limit: number }, step?: "typing") => void;
  metric: WorkspaceMetric | undefined;
  workspaceId: string;
}) {
  const t = useT("studio.fields.metric");
  const resources = useResources(workspaceId, metric);
  const noun = resources.noun ?? DEFAULT_RESOURCE_NOUN;
  const label = widget.type === "table" ? t("rows") : t("bars");
  const id = groupLimitId(widget.id);
  const number = useHeld({
    key: `field:${widget.id}:groupLimit`,
    value: widget.options.limit,
    at: {
      widgetId: widget.id,
      slideId,
      tab: "data",
      fieldId: id,
      label,
      live: groupLimitShown,
    },
    parse: heldNumber(),
  });
  const dimensions = metric ? groupByOptions(metric) : [widget.options.groupBy];
  return (
    <>
      <Field label={t("groupBy")}>
        <Select
          options={dimensions.map((dimension) => ({
            value: dimension,
            label:
              dimension === RESOURCE_DIMENSION
                ? resourceFieldLabel(noun)
                : (metric?.dimensionNames?.[dimension] ??
                  dimensionLabel(dimension)),
          }))}
          value={widget.options.groupBy}
          onValueChange={(value) =>
            dispatch({
              type: "updateWidget",
              widgetId: widget.id,
              patch: groupByPatch(widget, value),
            })
          }
        />
      </Field>
      <Field
        label={label}
        description={widget.type === "table" ? t("rowsHelp") : t("barsHelp")}
      >
        <NumberField
          id={id}
          value={widget.options.limit}
          min={3}
          max={10}
          step={1}
          text={number.text}
          onTextChange={number.onTextChange}
          onValueChange={(next, how) => {
            if (next !== null) updateOptions({ limit: next }, typedStep(how));
          }}
          labels={{ increment: t("increase"), decrement: t("decrease") }}
        />
      </Field>
    </>
  );
}

/*
 * The metric family's Style, one component per type with its own options
 * (a bar chart has none: the tab says so).
 */

type StyleProps<T extends "metric" | "line" | "table"> = Pick<
  FamilyContext<T>,
  "widget" | "updateOptions"
>;

/** A metric's Style: Show change and the sparkline. */
export function MetricStyleFields({
  widget,
  updateOptions: options,
}: StyleProps<"metric">) {
  const t = useT("studio.fields.metric");
  return (
    <>
      <Switch
        label={t("showChange")}
        checked={widget.options.showChange}
        onCheckedChange={(showChange) => options({ showChange })}
      />
      <Switch
        label={t("sparkline")}
        checked={widget.options.showSparkline}
        onCheckedChange={(showSparkline) => options({ showSparkline })}
      />
    </>
  );
}

/** A line chart's Style: the previous period and the axis labels. */
export function LineStyleFields({
  widget,
  updateOptions: options,
}: StyleProps<"line">) {
  const t = useT("studio.fields.metric");
  return (
    <>
      <Switch
        label={t("showPrevious")}
        checked={widget.options.showPrevious}
        onCheckedChange={(showPrevious) => options({ showPrevious })}
      />
      <Switch
        label={t("axisLabels")}
        checked={widget.options.showAxis}
        onCheckedChange={(showAxis) => options({ showAxis })}
      />
    </>
  );
}

/** A table's Style: Show change and the others' row. */
export function TableStyleFields({
  widget,
  updateOptions: options,
}: StyleProps<"table">) {
  const t = useT("studio.fields.metric");
  return (
    <>
      <Switch
        label={t("showChange")}
        checked={widget.options.showChange}
        onCheckedChange={(showChange) => options({ showChange })}
      />
      <Switch
        label={t("showOthers")}
        checked={widget.options.showOthers}
        onCheckedChange={(showOthers) => options({ showOthers })}
      />
    </>
  );
}
