"use client";

import { findMetric } from "@/lib/studio-inspector";

import {
  MetricDataFields,
  MetricGrouping,
  MetricStyleFields,
  type MetricStylePatch,
} from "../fields/metric-fields";
import { studioCurrency } from "./context";
import type { FamilyContext, SharedGroup } from "./types";

/*
 * The groups the metric family shares: metric, line, bar and table (one
 * family in the spec, so a tab chosen on one is kept on another). Each
 * type's module (`metric.tsx`, `line.tsx`, `bar.tsx`, `table.tsx`) lists
 * those it draws.
 */

type MetricType = "metric" | "line" | "bar" | "table";

/** The binding with its filters. */
export const bindingGroup: SharedGroup<
  Pick<FamilyContext<MetricType>, "widget" | "studio" | "dispatch">
> = {
  id: "binding",
  render: ({ widget, studio, dispatch }) => (
    <MetricDataFields
      widget={widget}
      metric={findMetric(studio.pickerMetrics, widget)}
      metrics={studio.pickerMetrics}
      workspaceId={studio.workspaceId}
      currency={studioCurrency(studio)}
      connections={studio.catalogs.connections}
      dispatch={dispatch}
    />
  ),
};

/** A bar's or table's grouping: Group by and the number of bars or rows. */
export const groupingGroup: SharedGroup<
  Pick<
    FamilyContext<"bar" | "table">,
    "widget" | "studio" | "slideId" | "dispatch"
  > & { updateOptions(patch: { limit: number }): void }
> = {
  id: "grouping",
  render: ({ widget, studio, slideId, dispatch, updateOptions }) => (
    <MetricGrouping
      widget={widget}
      metric={findMetric(studio.pickerMetrics, widget)}
      workspaceId={studio.workspaceId}
      slideId={slideId}
      dispatch={dispatch}
      updateOptions={updateOptions}
    />
  ),
};

/** The switches of a metric, a line chart or a table. */
export const metricStyleGroup: SharedGroup<
  Pick<FamilyContext<MetricType>, "widget"> & {
    updateOptions(patch: MetricStylePatch): void;
  }
> = {
  id: "style",
  render: ({ widget, updateOptions }) => (
    <MetricStyleFields widget={widget} updateOptions={updateOptions} />
  ),
};
