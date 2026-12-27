"use client";

import { Field } from "@netrics/ui/components/field";
import { NumberField } from "@netrics/ui/components/number-field";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";
import { DEFAULT_RESOURCE_NOUN, RESOURCE_DIMENSION } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";
import {
  dimensionLabel,
  groupByOptions,
  groupByPatch,
} from "@/lib/studio-inspector";
import { resourceFieldLabel } from "@/lib/tile-resource";

import { useNumberText } from "../use-number-text";
import { MetricBinding, type MetricBindingProps } from "./metric-binding";
import { MetricFilters } from "./metric-filters";
import { useResources } from "./use-metric-choices";
import type { FamilyContext } from "../families/types";

/*
 * The metric family's fields: metric, line, bar and table (spec "Per
 * type"; web UI redesign, stage 5, Task 14), on the package. Data: the
 * binding (`metric-binding.tsx`) and its filters (`metric-filters.tsx`),
 * for a bar and a table the grouping; Style: the switches. Which group
 * sits in which tab is the family's (`families/metric.tsx`, …).
 */

/** The binding and its filters (the group "binding"). */
export function MetricDataFields(props: MetricBindingProps) {
  const { widget, metric, workspaceId, dispatch, side } = props;
  return (
    <>
      <MetricBinding {...props} />
      {metric ? (
        <MetricFilters
          key={`${widget.id}:${side ?? ""}:${widget.metricKey}`}
          workspaceId={workspaceId}
          widget={widget}
          metric={metric}
          update={(patch: WidgetPatch) =>
            dispatch({ type: "updateWidget", widgetId: widget.id, patch })
          }
        />
      ) : null}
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
  updateOptions: (patch: { limit: number }) => void;
  metric: WorkspaceMetric | undefined;
  workspaceId: string;
}) {
  const t = useT("studio.fields.metric");
  const resources = useResources(workspaceId, metric);
  const noun = resources.noun ?? DEFAULT_RESOURCE_NOUN;
  const label = widget.type === "table" ? t("rows") : t("bars");
  const id = groupLimitId(widget.id);
  const number = useNumberText({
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
          onValueChange={(next) => {
            if (next !== null) updateOptions({ limit: next });
          }}
          labels={{ increment: t("increase"), decrement: t("decrease") }}
        />
      </Field>
    </>
  );
}

/** The metric family's Style (a bar chart has none: the tab says so). */
/** The options the metric family's switches set (each type its own). */
export type MetricStylePatch = {
  showChange?: boolean;
  showSparkline?: boolean;
  showPrevious?: boolean;
  showAxis?: boolean;
  showOthers?: boolean;
};

export function MetricStyleFields({
  widget,
  updateOptions: options,
}: Pick<FamilyContext<"metric" | "line" | "bar" | "table">, "widget"> & {
  /** The widget's family's `updateOptions`. */
  updateOptions: (patch: MetricStylePatch) => void;
}) {
  const t = useT("studio.fields.metric");
  switch (widget.type) {
    case "metric":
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
    case "line":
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
    case "bar":
      return null;
    case "table":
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
}
