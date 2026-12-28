"use client";

import { useMemo } from "react";

import type {
  MetricResourcesResponse,
  WorkspaceMetric,
} from "@netrics/contracts";
import {
  RESOURCE_DIMENSION,
  allResourcesName,
  type ResourceNoun,
} from "@netrics/domain";

import { listMetricResources } from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { findMetric, metricIdOf } from "@/lib/studio-inspector";
import { useTrackEdit } from "@/lib/studio-pending";
import { hasResources, type TileResources } from "@/lib/tile-resource";

import { useOptionListReader } from "./use-option-list";

/*
 * The name of a data widget's scope (#194, #208): a widget of all of its
 * metric's resources is named by them ("Downloads · All apps"), in the
 * Studio's language, once the resources are read. Written in the action
 * that binds the metric (a new widget, a type change) or, when the read
 * answers after a pick, into the pick's own undo step (`nameScope`).
 * Never by an effect.
 */

/**
 * How long a read of a metric's resources holds Save up; after it, the
 * widget is made, or Save goes on, without the name (a valid save).
 */
export const SCOPE_WAIT_MS = 4000;

/** What a metric's resources read answered. */
export type KnownResources = {
  resources: TileResources;
  noun: ResourceNoun | null;
};

/** The resources list's key: "" for a metric without resources. */
export function resourcesKey(
  workspaceId: string,
  metric: WorkspaceMetric,
): string {
  return hasResources(metric)
    ? `resources|${workspaceId}|${metricIdOf(metric)}`
    : "";
}

/** The resources with their noun, as the one entry of their list. */
export async function readResources(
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

const knownOf = (
  entry: MetricResourcesResponse | undefined,
): KnownResources | null =>
  entry
    ? { resources: entry.resources, noun: entry.resourceNoun ?? null }
    : null;

/**
 * A metric's resources from an event, in the session's cache: `peek` the
 * answer already read (undefined while none is), `read` the answer once
 * read (null for none or a failed read, which the next call reads again).
 */
export function useResourcesReader(workspaceId: string): {
  peek(metric: WorkspaceMetric): KnownResources | null | undefined;
  read(metric: WorkspaceMetric): Promise<KnownResources | null>;
} {
  const lists = useOptionListReader();
  return useMemo(
    () => ({
      peek(metric) {
        const key = resourcesKey(workspaceId, metric);
        if (!key) return null;
        const known = lists.peek<MetricResourcesResponse>(key);
        return known ? knownOf(known.options[0]) : undefined;
      },
      async read(metric) {
        const key = resourcesKey(workspaceId, metric);
        if (!key) return null;
        const answer = await lists.read(key, () =>
          readResources(workspaceId, metric),
        );
        return answer.failed ? null : knownOf(answer.options[0]);
      },
    }),
    [lists, workspaceId],
  );
}

/** `work`, or `fallback` once `ms` have passed without its answer. */
export function within<T>(work: Promise<T>, ms: number, fallback: T) {
  return Promise.race([
    work,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

/** One metric binding of a widget: the widget itself, or a compare's denominator. */
type Binding = {
  connectionId: string;
  metricKey: string;
  dimensions: Record<string, string>;
  allResourcesName: string | null;
};

/** The binding's name for all of `known`'s resources, or null for none to write. */
export function scopeNameFor(
  binding: Binding,
  known: KnownResources | null,
  locale: Parameters<typeof allResourcesName>[2],
): string | null {
  if (
    !known ||
    binding.dimensions[RESOURCE_DIMENSION] !== undefined ||
    binding.allResourcesName !== null
  )
    return null;
  return allResourcesName(known.noun, known.resources.length, locale);
}

/**
 * Names a widget about to be made (from the add menu, by a type change)
 * by its scope, in the same action that makes it: its metric's resources
 * are read first (at once when the session has them; Save waits, at most
 * `SCOPE_WAIT_MS`, then the widget is made without the name).
 */
export function useNewWidgetScope(
  workspaceId: string | undefined,
  metrics: readonly WorkspaceMetric[],
): <W extends { type: string }>(widget: W) => Promise<W> {
  const reader = useResourcesReader(workspaceId ?? "");
  const track = useTrackEdit();
  const locale = useLocale();
  return async <W extends { type: string }>(widget: W): Promise<W> => {
    if (!workspaceId) return widget;
    const own = widget as unknown as Partial<Binding> & {
      denominator?: Binding;
    };
    const sides: { binding: Binding; side: "own" | "denominator" }[] = [];
    if (
      typeof own.connectionId === "string" &&
      typeof own.metricKey === "string" &&
      own.dimensions &&
      own.allResourcesName !== undefined
    )
      sides.push({ binding: own as Binding, side: "own" });
    if (own.denominator)
      sides.push({ binding: own.denominator, side: "denominator" });
    const named = await Promise.all(
      sides.map(async ({ binding, side }) => {
        const metric = findMetric(metrics, binding);
        if (!metric || !hasResources(metric)) return null;
        if (binding.allResourcesName !== null) return null;
        const peeked = reader.peek(metric);
        const known =
          peeked !== undefined
            ? peeked
            : await track(within(reader.read(metric), SCOPE_WAIT_MS, null));
        const name = scopeNameFor(binding, known, locale);
        return name === null ? null : { side, name };
      }),
    );
    let result = widget as W & Partial<Binding> & { denominator?: Binding };
    for (const entry of named) {
      if (!entry) continue;
      result =
        entry.side === "own"
          ? { ...result, allResourcesName: entry.name }
          : {
              ...result,
              denominator: {
                ...result.denominator!,
                allResourcesName: entry.name,
              },
            };
    }
    return result;
  };
}
