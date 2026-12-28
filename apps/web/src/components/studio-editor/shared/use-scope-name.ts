"use client";

import { useEffect, useMemo, useRef } from "react";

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
import type { StudioAction } from "@/lib/studio-document";
import { findMetric, metricIdOf } from "@/lib/studio-inspector";
import { useTrackEdit } from "@/lib/studio-pending";
import { hasResources, type TileResources } from "@/lib/tile-resource";

import { useOptionListReader } from "./use-option-list";

/*
 * The name of a data widget's scope (#194, #208): a widget of all of its
 * metric's resources is named by them ("Downloads · All apps"), in the
 * Studio's language, once the resources are read: in the action that
 * binds the metric when the session has read them, else, once they are
 * read, into that action's own undo step (`nameScope`). Never by an
 * effect, and never holding the action back.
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

/** A binding of a widget to name: the widget itself, or its denominator. */
type Side = { binding: Binding; side?: "denominator" };

/** The metric bindings of a widget (a compare has two). */
function sidesOf(widget: unknown): Side[] {
  const own = widget as Partial<Binding> & { denominator?: Binding };
  const sides: Side[] = [];
  if (
    typeof own.connectionId === "string" &&
    typeof own.metricKey === "string" &&
    own.dimensions &&
    own.allResourcesName !== undefined
  )
    sides.push({ binding: own as Binding });
  if (own.denominator)
    sides.push({ binding: own.denominator, side: "denominator" });
  return sides;
}

/**
 * Names a widget made from the add menu or by a type change by its
 * scope. `named` before it is made, at once, with what the session has
 * read; `later` after it is made, for what is still to be read: each
 * answer is a `nameScope` into the step that made it (nothing when the
 * widget no longer shows that metric). The widget is never held back for
 * a read; Save waits for one at most `SCOPE_WAIT_MS`.
 */
export function useScopeNaming(
  workspaceId: string | undefined,
  metrics: readonly WorkspaceMetric[],
  dispatch: (action: StudioAction) => void,
): {
  named<W>(widget: W): W;
  later(widgetId: string, widget: unknown): void;
} {
  const reader = useResourcesReader(workspaceId ?? "");
  const track = useTrackEdit();
  const locale = useLocale();
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const toName = ({ binding }: Side) => {
    const metric = findMetric(metrics, binding);
    return workspaceId &&
      metric &&
      hasResources(metric) &&
      binding.allResourcesName === null &&
      binding.dimensions[RESOURCE_DIMENSION] === undefined
      ? metric
      : null;
  };
  return {
    named<W>(widget: W): W {
      let result = widget as W & Partial<Binding> & { denominator?: Binding };
      for (const side of sidesOf(widget)) {
        const metric = toName(side);
        if (!metric) continue;
        const name = scopeNameFor(
          side.binding,
          reader.peek(metric) ?? null,
          locale,
        );
        if (name === null) continue;
        result = side.side
          ? {
              ...result,
              denominator: { ...result.denominator!, allResourcesName: name },
            }
          : { ...result, allResourcesName: name };
      }
      return result;
    },
    later(widgetId, widget) {
      for (const side of sidesOf(widget)) {
        const metric = toName(side);
        if (!metric || reader.peek(metric) !== undefined) continue;
        const read = reader.read(metric).then((known) => {
          const name = scopeNameFor(side.binding, known, locale);
          if (name === null || !shown.current) return;
          dispatch({
            type: "nameScope",
            widgetId,
            ...(side.side ? { side: side.side } : {}),
            connectionId: metric.connectionId,
            metricKey: metric.key,
            name,
          });
        });
        void track(within(read, SCOPE_WAIT_MS, undefined), () => shown.current);
      }
    },
  };
}
