"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  CompareMeasureReading,
  ConnectionFreshnessStream,
  GoalReadResponse,
  LatestReviewRequest,
  LatestReviewResponse,
  MetricBreakdownResponse,
  MetricPeriod,
  MetricQueryResponse,
} from "@netrics/contracts";
import type { CompareFormat, CompareMeasureBinding } from "@netrics/domain";

import {
  apiErrorMessage,
  fetchConnectionFreshness,
  fetchGoal,
  queryLatestReview,
  queryMetric,
  queryMetricBreakdown,
  readSavedWidgetBreakdown,
  readSavedWidgetMetric,
  readSavedWidgetReview,
  type SavedWidgetRef,
} from "@/lib/api";
import {
  readCompareMeasures,
  readSavedCompareMeasure,
} from "@/lib/dashboard-data-api";
import type { RefreshCycle } from "@/lib/refresh-countdown";
import type { DataWidget, ReviewWidget } from "@/lib/studio-widgets";
import { useLocale } from "@/lib/i18n/client";

/** How often a widget refreshes its numbers while the page is visible. */
export const WIDGET_REFRESH_MS = 60_000;

/**
 * The refresh cadence of live widgets on a playing screen (TV mode, Play):
 * every widget polls each `WIDGET_REFRESH_MS` from when it mounted, which
 * is when the player started, so the header counts down from then.
 */
export function useWidgetRefreshCycle(): RefreshCycle {
  const [since] = useState(() => Date.now());
  return useMemo(() => ({ since, everyMs: WIDGET_REFRESH_MS }), [since]);
}

export interface WidgetData<T> {
  data: T | null;
  /** Why the last load failed; the last good data stays shown. */
  error: string | null;
  loading: boolean;
}

// ---------------------------------------------------------------------------
// Shared loads. The same widget can be on the page several times at once
// (the Studio's canvas and its previews; "All formats" shows a slide in
// every format, #284): widgets with the same query share one request, and
// a result stays good for a few seconds, so a refresh is not repeated per
// copy.

interface SharedLoad {
  promise: Promise<unknown>;
  startedAt: number;
  /** The result once it arrived (for copies mounted afterwards). */
  data?: unknown;
  settled: boolean;
}

/** How long a load is shared: well under the refresh interval. */
export const SHARED_LOAD_MS = 10_000;

const sharedLoads = new Map<string, SharedLoad>();

/** Forgets every shared load (tests). */
export function clearSharedLoads(): void {
  sharedLoads.clear();
}

/**
 * `load()` once per `key` within `maxAgeMs`: a caller with the same key
 * gets the request in flight, or its result while it is fresh. A failure
 * is not shared beyond the callers already waiting for it.
 */
export function sharedLoad<T>(
  key: string,
  load: () => Promise<T>,
  maxAgeMs = SHARED_LOAD_MS,
  now: () => number = Date.now,
): Promise<T> {
  const at = now();
  for (const [other, entry] of sharedLoads) {
    if (at - entry.startedAt >= maxAgeMs) sharedLoads.delete(other);
  }
  const existing = sharedLoads.get(key);
  if (existing) return existing.promise as Promise<T>;
  const entry: SharedLoad = {
    promise: Promise.resolve(),
    startedAt: at,
    settled: false,
  };
  entry.promise = load().then(
    (data) => {
      entry.data = data;
      entry.settled = true;
      return data;
    },
    (cause: unknown) => {
      if (sharedLoads.get(key) === entry) sharedLoads.delete(key);
      throw cause;
    },
  );
  sharedLoads.set(key, entry);
  return entry.promise as Promise<T>;
}

/** A fresh shared result for `key`, if one arrived. */
function sharedResult<T>(key: string | undefined): T | null {
  if (!key) return null;
  const entry = sharedLoads.get(key);
  return entry?.settled && Date.now() - entry.startedAt < SHARED_LOAD_MS
    ? (entry.data as T)
    : null;
}

/**
 * Loads a widget's numbers and refreshes them every minute while the page
 * is visible. A failure keeps the last good numbers and says why; it never
 * affects the other widgets. With `key`, copies of the same query share
 * their loads (`sharedLoad`).
 */
function usePolled<T>(
  load: () => Promise<T>,
  refreshMs: number,
  key?: string,
): WidgetData<T> {
  const locale = useLocale();
  const [state, setState] = useState<WidgetData<T>>(() => {
    const data = sharedResult<T>(key);
    return { data, error: null, loading: data === null };
  });

  useEffect(() => {
    let current = true;
    const run = () => {
      (key ? sharedLoad(key, load) : load())
        .then((data) => {
          if (current) setState({ data, error: null, loading: false });
        })
        .catch((cause: unknown) => {
          if (current) {
            setState((previous) => ({
              data: previous.data,
              error: apiErrorMessage(cause, locale),
              loading: false,
            }));
          }
        });
    };
    run();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, refreshMs);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [load, refreshMs, key]);

  return state;
}

/** The binding of a data widget as a metric query. */
export function metricRequest(widget: DataWidget) {
  return {
    connectionId: widget.connectionId,
    metricKey: widget.metricKey,
    period: widget.period,
    aggregation: widget.aggregation,
    ...(Object.keys(widget.dimensions).length > 0
      ? { dimensions: widget.dimensions }
      : {}),
    ...(widget.displayCurrency
      ? { displayCurrency: widget.displayCurrency }
      : {}),
  };
}

/**
 * Where a live widget's numbers come from (#1015): with a saved dashboard
 * (`StudioEnv.dashboardId`, the dashboard page and the signed-in TV mode)
 * the server reads the stored widget by its id, on its slide's scope, so
 * viewers read only what the dashboard shows; without one (the Studio's
 * unsaved widgets) the widget's own query, which needs `data:explore`.
 */
function savedRef(
  dashboardId: string | undefined,
  widgetId: string,
): SavedWidgetRef | null {
  return dashboardId ? { dashboardId, widgetId } : null;
}

/**
 * A metric or line widget's numbers (value, series, previous series).
 * Disabled (a compare widget bound to measures, #507): no query, no data.
 * `side`: which of a compare widget's metrics, when read as saved.
 */
export function useMetricData(
  workspaceId: string,
  widget: DataWidget,
  refreshMs = WIDGET_REFRESH_MS,
  enabled = true,
  dashboardId?: string,
  side: "numerator" | "denominator" = "numerator",
): WidgetData<MetricQueryResponse> {
  const key = JSON.stringify(metricRequest(widget));
  const saved = savedRef(dashboardId, widget.id);
  const savedKey = saved ? JSON.stringify({ ...saved, side }) : null;
  const load = useCallback(
    () =>
      !enabled
        ? Promise.resolve(null)
        : savedKey !== null
          ? readSavedWidgetMetric(
              workspaceId,
              JSON.parse(savedKey) as SavedWidgetRef,
              side,
            )
          : queryMetric(workspaceId, JSON.parse(key)),
    [workspaceId, key, enabled, savedKey, side],
  );
  return usePolled(
    load,
    refreshMs,
    enabled
      ? savedKey !== null
        ? `saved-metric|${workspaceId}|${savedKey}|${key}`
        : `metric|${workspaceId}|${key}`
      : undefined,
  ) as WidgetData<MetricQueryResponse>;
}

/**
 * A compare widget's numbers from the measures it is bound to (#507); no
 * query and no data without a binding.
 */
export function useCompareMeasureData(
  workspaceId: string,
  widget: {
    id: string;
    period: MetricPeriod;
    measure?: CompareMeasureBinding;
    options: { format: CompareFormat };
  },
  refreshMs = WIDGET_REFRESH_MS,
  /** A saved dashboard's widget, read by its id (#1015). */
  dashboardId?: string,
): WidgetData<CompareMeasureReading> {
  const key = widget.measure
    ? JSON.stringify({
        period: widget.period,
        measure: widget.measure,
        format: widget.options.format,
      })
    : null;
  const id = widget.id;
  const load = useCallback(
    () =>
      key === null
        ? Promise.resolve(null)
        : (dashboardId
            ? readSavedCompareMeasure(workspaceId, dashboardId, id)
            : readCompareMeasures(workspaceId, [{ id, ...JSON.parse(key) }])
          ).then((response) => response.widgets[0] ?? null),
    [workspaceId, key, id, dashboardId],
  );
  return usePolled(
    load,
    refreshMs,
    key === null
      ? undefined
      : `${dashboardId ? `saved-compare|${dashboardId}` : "compare-measure"}|${workspaceId}|${id}|${key}`,
  ) as WidgetData<CompareMeasureReading>;
}

/**
 * A bar widget's groups, or a table's rows: with the Δ column, each with
 * its value over the previous window (ADR 0019 section 6).
 */
export function useBreakdownData(
  workspaceId: string,
  widget: Extract<DataWidget, { type: "bar" | "table" }>,
  refreshMs = WIDGET_REFRESH_MS,
  /** A saved dashboard's widget, read by its id (#1015). */
  dashboardId?: string,
): WidgetData<MetricBreakdownResponse> {
  const key = JSON.stringify({
    ...metricRequest(widget),
    groupBy: widget.options.groupBy,
    limit: widget.options.limit,
    ...(widget.type === "table" && widget.options.showChange
      ? { withPrevious: true }
      : {}),
    ...(widget.type === "table" && widget.options.groupKeys
      ? { groups: widget.options.groupKeys }
      : {}),
  });
  const saved = savedRef(dashboardId, widget.id);
  const savedKey = saved ? JSON.stringify(saved) : null;
  const load = useCallback(
    () =>
      savedKey !== null
        ? readSavedWidgetBreakdown(
            workspaceId,
            JSON.parse(savedKey) as SavedWidgetRef,
          )
        : queryMetricBreakdown(workspaceId, JSON.parse(key)),
    [workspaceId, key, savedKey],
  );
  return usePolled(
    load,
    refreshMs,
    savedKey !== null
      ? `saved-breakdown|${workspaceId}|${savedKey}|${key}`
      : `breakdown|${workspaceId}|${key}`,
  );
}

/**
 * A goal widget's goal with its current progress (ADR 0019 section 5),
 * and its metric's freshness (#727); null when it has none or it was
 * deleted. Copies of one goal share loads.
 */
export function useGoalData(
  workspaceId: string,
  goalId: string | null,
  refreshMs = WIDGET_REFRESH_MS,
): WidgetData<GoalReadResponse | null> {
  const load = useCallback(
    () =>
      goalId === null ? Promise.resolve(null) : fetchGoal(workspaceId, goalId),
    [workspaceId, goalId],
  );
  return usePolled(load, refreshMs, `goal|${workspaceId}|${goalId}`);
}

// "Hide this review" changes what every review widget on the page shows:
// a generation counter that their loads include, so all of them reload.
let reviewGeneration = 0;
const reviewListeners = new Set<() => void>();

/** After a review was hidden: every review widget loads its review anew. */
export function reloadReviews(): void {
  reviewGeneration += 1;
  for (const listener of reviewListeners) listener();
}

function subscribeReviews(listener: () => void): () => void {
  reviewListeners.add(listener);
  return () => reviewListeners.delete(listener);
}

/**
 * What a latest-review widget asks for. Its `resource` is the widget's app,
 * which on a scoped slide is the app the slide names (`scopedSlide`, #707):
 * the route resolves the review and its freshness (ADR 0025) for that app
 * only, and for every app without one.
 */
export function latestReviewRequest(widget: ReviewWidget): LatestReviewRequest {
  return {
    ...(widget.dimensions.resource
      ? { resource: widget.dimensions.resource }
      : {}),
    minRating: widget.options.minRating,
    requireText: widget.options.requireText,
    showAuthor: widget.options.showAuthor,
  };
}

/**
 * A latest-review widget's review (ADR 0019 section 12): the newest that
 * matches its options and is not hidden, with the id "Hide this review"
 * takes. `reloadReviews` reloads every one at once.
 */
export function useLatestReviewData(
  workspaceId: string,
  widget: ReviewWidget,
  refreshMs = WIDGET_REFRESH_MS,
  /** A saved dashboard's widget, read by its id (#1015). */
  dashboardId?: string,
): WidgetData<LatestReviewResponse> {
  const version = useSyncExternalStore(
    subscribeReviews,
    () => reviewGeneration,
    () => 0,
  );
  const key = JSON.stringify({
    connectionId: widget.connectionId,
    request: latestReviewRequest(widget),
    version,
    saved: savedRef(dashboardId, widget.id),
  });
  const load = useCallback(() => {
    const { connectionId, request, saved } = JSON.parse(key) as {
      connectionId: string;
      request: LatestReviewRequest;
      saved: SavedWidgetRef | null;
    };
    return saved
      ? readSavedWidgetReview(workspaceId, saved)
      : queryLatestReview(workspaceId, connectionId, request);
  }, [workspaceId, key]);
  return usePolled(load, refreshMs, `review|${workspaceId}|${key}`);
}

/** A status board's sources' freshness streams, by connection id. */
export type ConnectionStreams = Readonly<
  Record<string, ConnectionFreshnessStream[]>
>;

/**
 * The freshness streams of a status board's sources (ADR 0025), from each
 * connection's detail; refreshed with the other widgets. A connection
 * whose detail fails to load lists no streams; the board stays as it is.
 */
export function useConnectionStreams(
  workspaceId: string,
  connectionIds: readonly string[],
  refreshMs = WIDGET_REFRESH_MS,
): WidgetData<ConnectionStreams> {
  const key = JSON.stringify([...connectionIds].sort());
  const load = useCallback(async () => {
    const ids = JSON.parse(key) as string[];
    const streams = await Promise.all(
      ids.map((id) =>
        fetchConnectionFreshness(workspaceId, id).catch(
          () => [] as ConnectionFreshnessStream[],
        ),
      ),
    );
    return Object.fromEntries(ids.map((id, index) => [id, streams[index]!]));
  }, [workspaceId, key]);
  return usePolled(load, refreshMs, `streams|${workspaceId}|${key}`);
}
