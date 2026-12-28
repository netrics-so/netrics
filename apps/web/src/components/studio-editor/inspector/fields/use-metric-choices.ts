"use client";

import type {
  MetricAggregation,
  MetricPeriod,
  MetricResourcesResponse,
  WorkspaceMetric,
} from "@netrics/contracts";
import { RESOURCE_DIMENSION, type ResourceNoun } from "@netrics/domain";

import {
  listMetricCurrencies,
  listMetricResources,
  queryMetricBreakdown,
} from "@/lib/api";
import { metricIdOf } from "@/lib/studio-inspector";
import { needsCurrency, type CurrencyTotals } from "@/lib/tile-currency";
import { hasResources, type TileResources } from "@/lib/tile-resource";

import {
  useOptionList,
  useOptionListReader,
  type ListState,
  type OptionList,
} from "../../shared/use-option-list";

// What the inspector offers for a data widget's binding, loaded from the
// metric routes: resources with their names (#194), currencies with their
// totals (#191), and the values of other dimensions (#218). Each is an
// option list (`useOptionList`): read once per choice for the session,
// with its status and retry for the control's load error.

/** The API's words for a read that failed, or null. */
function failedWith(list: OptionList<unknown>): string | null {
  return list.status === "failed" ? list.error : null;
}

/** The resources list's key: "" for a metric without resources. */
function resourcesKey(workspaceId: string, metric: WorkspaceMetric): string {
  return hasResources(metric)
    ? `resources|${workspaceId}|${metricIdOf(metric)}`
    : "";
}

/** The resources with their noun, as the one entry of their list. */
async function readResources(
  workspaceId: string,
  metric: WorkspaceMetric,
): Promise<MetricResourcesResponse[]> {
  return [
    await listMetricResources(workspaceId, {
      connectionId: metric.connectionId,
      metricKey: metric.key,
    }),
  ];
}

/**
 * Reads a metric's resources from an event (the session's copy when it
 * is read): with their noun, or null for a metric without resources or
 * a read that failed.
 */
export function useResourcesReader(
  workspaceId: string,
): (
  metric: WorkspaceMetric,
) => Promise<{ resources: TileResources; noun: ResourceNoun | null } | null> {
  const read = useOptionListReader();
  return async (metric) => {
    const key = resourcesKey(workspaceId, metric);
    if (!key) return null;
    const answer = await read(key, () => readResources(workspaceId, metric));
    const first = answer.failed ? undefined : answer.options[0];
    return first
      ? { resources: first.resources, noun: first.resourceNoun ?? null }
      : null;
  };
}

/**
 * The resources a widget of the metric can show (#194), named first; null
 * while loading, after a failure, or for metrics without resources.
 */
export function useResources(
  workspaceId: string,
  metric: WorkspaceMetric | undefined,
): {
  resources: TileResources | null;
  noun: ResourceNoun | null;
  /** Why the read failed (the API's words), or null. */
  error: string | null;
  list: ListState;
} {
  const key = metric ? resourcesKey(workspaceId, metric) : "";
  // The answer is one entry: the resources with their noun.
  const list = useOptionList<MetricResourcesResponse>(key, () =>
    readResources(workspaceId, metric!),
  );
  const answer = list.status === "ready" ? list.options[0] : undefined;
  return {
    resources: answer?.resources ?? null,
    noun: answer?.resourceNoun ?? null,
    error: failedWith(list),
    list,
  };
}

/**
 * The currencies of a per-currency amount metric over a period, largest
 * total first; null while loading, after a failure, or for other metrics.
 */
export function useCurrencies(
  workspaceId: string,
  metric: WorkspaceMetric | undefined,
  period: MetricPeriod,
  /** The widget's resource: its currencies only. */
  resourceId: string | null,
): {
  totals: CurrencyTotals | null;
  error: string | null;
  list: ListState;
} {
  const key =
    metric && needsCurrency(metric)
      ? `currencies|${workspaceId}|${metricIdOf(metric)}|${period}|${resourceId ?? ""}`
      : "";
  const list = useOptionList<CurrencyTotals[number]>(
    key,
    async () =>
      (
        await listMetricCurrencies(workspaceId, {
          connectionId: metric!.connectionId,
          metricKey: metric!.key,
          period,
          ...(resourceId
            ? { dimensions: { [RESOURCE_DIMENSION]: resourceId } }
            : {}),
        })
      ).currencies,
  );
  return {
    totals: key !== "" && list.status === "ready" ? list.options : null,
    error: failedWith(list),
    list,
  };
}

export interface DimensionValue {
  key: string;
  label: string;
}

/**
 * The largest values of one dimension over the widget's period (at most
 * ten, from the breakdown query), for filtering a widget on one of them.
 */
export function useDimensionValues(
  workspaceId: string,
  binding: {
    connectionId: string;
    metricKey: string;
    period: MetricPeriod;
    aggregation: MetricAggregation;
    displayCurrency: string | null;
    /** The widget's other filters; this dimension's own is left out. */
    dimensions: Readonly<Record<string, string>>;
  },
  dimension: string,
): {
  values: DimensionValue[] | null;
  error: string | null;
  list: ListState;
} {
  const { [dimension]: _own, ...others } = binding.dimensions;
  const request = {
    connectionId: binding.connectionId,
    metricKey: binding.metricKey,
    period: binding.period,
    aggregation: binding.aggregation,
    groupBy: dimension,
    limit: 10,
    ...(Object.keys(others).length > 0 ? { dimensions: others } : {}),
    ...(binding.displayCurrency
      ? { displayCurrency: binding.displayCurrency }
      : {}),
  };
  const key = `values|${workspaceId}|${JSON.stringify(request)}`;
  const list = useOptionList<DimensionValue>(key, async () =>
    (await queryMetricBreakdown(workspaceId, request)).groups.map((group) => ({
      key: group.key,
      label: group.label,
    })),
  );
  return {
    values: list.status === "ready" ? list.options : null,
    error: failedWith(list),
    list,
  };
}
