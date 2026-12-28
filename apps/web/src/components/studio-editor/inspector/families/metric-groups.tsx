"use client";

import { findMetric } from "@/lib/studio-inspector";

import { MetricDataFields, MetricGrouping } from "../fields/metric-fields";
import { studioCurrency } from "./context";
import type { FamilyContext, SharedGroup } from "./types";

/*
 * The groups the metric family shares: metric, line, bar and table (one
 * family in the spec, so a tab chosen on one is kept on another). Each
 * type's module (`metric.tsx`, `line.tsx`, `bar.tsx`, `table.tsx`) lists
 * those it draws, and draws its own Style (each type has its own options).
 * A shared group reads only what its types have in common: the grouping
 * sets only `limit`, which bars and tables both have.
 */

type MetricType = "metric" | "line" | "bar" | "table";

/** The binding with its filters. */
export const bindingGroup: SharedGroup<
  Pick<FamilyContext<MetricType>, "widget" | "studio" | "dispatch" | "removed">
> = {
  id: "binding",
  render: ({ widget, studio, dispatch, removed }) => (
    <MetricDataFields
      widget={widget}
      metric={findMetric(studio.pickerMetrics, widget)}
      metrics={studio.pickerMetrics}
      workspaceId={studio.workspaceId}
      currency={studioCurrency(studio)}
      connections={studio.catalogs.connections}
      dispatch={dispatch}
      removed={removed}
    />
  ),
};

/** A bar's or table's grouping: Group by and the number of bars or rows. */
export const groupingGroup: SharedGroup<
  Pick<
    FamilyContext<"bar" | "table">,
    "widget" | "studio" | "slideId" | "dispatch"
  > & { updateOptions(patch: { limit: number }, step?: "typing"): void }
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
