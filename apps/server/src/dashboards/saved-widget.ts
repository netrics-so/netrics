import {
  barWidgetOptionsSchema,
  compareWidgetOptionsSchema,
  dashboardDataFiltersSchema,
  dashboardFilterExclusionSchema,
  reviewWidgetOptionsSchema,
  tableWidgetOptionsSchema,
  type LatestReviewRequestParsed,
  type MetricBreakdownRequest,
  type MetricPeriod,
  type MetricQueryRequest,
} from "@netrics/contracts";
import {
  findDashboard,
  type DashboardWidgetRow,
  type Transaction,
} from "@netrics/database";
import {
  followsSlideScopeResource,
  RESOURCE_DIMENSION,
  slideScopeResource,
  type CompareFormat,
  type DataPolicy,
} from "@netrics/domain";

import { scopeProducts } from "./freshness.js";
import {
  dashboardProductApps,
  mappedModelIds,
  slideScopedWidgets,
  slideScopeOf,
} from "./data.js";

/**
 * A saved dashboard's widget as its viewers read it (#1015, ADR 0022
 * "Authorization and visibility"): a viewer reads only what saved
 * dashboards show, so widgets that read a connection's metrics or reviews,
 * and compare widgets, are read through the dashboard and the widget's id,
 * never through a request the browser composes. The query is the stored
 * widget's, on its slide as screens read it (`slideScopedWidgets`: a
 * widget that follows its slide's scope reads the app the scope names).
 *
 * The dashboard's fixed values and slide scopes are an access boundary: a
 * widget that cannot apply a fixed value, or a slide scope it neither
 * follows nor was saved to exclude, is not read at all
 * (`dashboard_filter_not_applicable`), as a save refuses it.
 */
export type SavedWidgetRead = "metric" | "breakdown" | "compare" | "review";

/** The widget types each read serves. */
const READS: Record<SavedWidgetRead, readonly string[]> = {
  // A compare widget of two connection metrics reads each side here.
  metric: ["metric", "line", "compare"],
  breakdown: ["bar", "table"],
  compare: ["compare"],
  review: ["review"],
};

export type SavedWidgetResult =
  | { ok: true; widget: DashboardWidgetRow }
  | { ok: false; status: 400 | 404; error: string };

export async function findSavedWidget(
  tx: Transaction,
  workspaceId: string,
  dashboardId: string,
  widgetId: string,
  read: SavedWidgetRead,
  inputs: { now?: () => Date; policy?: DataPolicy | undefined } = {},
): Promise<SavedWidgetResult> {
  const dashboard = await findDashboard(tx, workspaceId, dashboardId);
  if (!dashboard)
    return { ok: false, status: 404, error: "dashboard_not_found" };
  const slide = dashboard.slides.find((candidate) =>
    candidate.widgets.some((widget) => widget.id === widgetId),
  );
  const stored = slide?.widgets.find((widget) => widget.id === widgetId);
  // A compare widget is read as measures when it is bound to them (#507),
  // else as its two metrics; never the other way.
  const bound = stored?.type === "compare" && stored.modelBinding !== null;
  if (
    !slide ||
    !stored ||
    !READS[read].includes(stored.type) ||
    (stored.type === "compare" && bound !== (read === "compare"))
  )
    return { ok: false, status: 404, error: "dashboard_widget_not_found" };

  const filters =
    dashboardDataFiltersSchema.safeParse(dashboard.dataFilters ?? []).data ??
    [];
  const scope = slideScopeOf(slide);
  const exclusions =
    dashboardFilterExclusionSchema.array().safeParse(stored.filterExclusions)
      .data ?? [];
  const products = scopeProducts([scope]);
  const apps =
    products.size > 0
      ? await dashboardProductApps(
          tx,
          workspaceId,
          mappedModelIds(filters),
          inputs,
          { only: products },
        )
      : new Map<string, string[]>();
  const follows =
    followsSlideScopeResource(stored.type) && stored.connectionId
      ? slideScopeResource(
          scope,
          stored.connectionId,
          exclusions,
          (stored.dimensions as Record<string, string>)[RESOURCE_DIMENSION],
          apps,
        )
      : { follows: [], conflict: false };
  const refused =
    follows.conflict ||
    filters.some((filter) => filter.fixedValue) ||
    Object.keys(scope).some(
      (filterId) =>
        !follows.follows.includes(filterId) &&
        !exclusions.some((exclusion) => exclusion.filterId === filterId),
    );
  if (refused)
    return {
      ok: false,
      status: 400,
      error: "dashboard_filter_not_applicable",
    };
  const [widget] = slideScopedWidgets({ scope, widgets: [stored] }, apps);
  return { ok: true, widget: widget! };
}

/** A metric, line or compare widget's metric query; `denominator`: its other side. */
export function savedMetricRequest(
  widget: DashboardWidgetRow,
  side: "numerator" | "denominator" = "numerator",
): MetricQueryRequest | null {
  const denominator = side === "denominator";
  const connectionId = denominator
    ? widget.denominatorConnectionId
    : widget.connectionId;
  const metricKey = denominator
    ? widget.denominatorMetricKey
    : widget.metricKey;
  const aggregation = denominator
    ? widget.denominatorAggregation
    : widget.aggregation;
  if (!connectionId || !metricKey || !widget.period) return null;
  const dimensions = (
    denominator ? widget.denominatorDimensions : widget.dimensions
  ) as Record<string, string>;
  return {
    connectionId,
    metricKey,
    period: widget.period as MetricPeriod,
    ...(aggregation
      ? { aggregation: aggregation as MetricQueryRequest["aggregation"] }
      : {}),
    ...(Object.keys(dimensions).length > 0 ? { dimensions } : {}),
    ...(widget.displayCurrency
      ? { displayCurrency: widget.displayCurrency }
      : {}),
  } as MetricQueryRequest;
}

/** A bar or table widget's breakdown, as its options ask for it. */
export function savedBreakdownRequest(
  widget: DashboardWidgetRow,
): MetricBreakdownRequest | null {
  const metric = savedMetricRequest(widget);
  if (!metric) return null;
  if (widget.type === "table") {
    const options = tableWidgetOptionsSchema.safeParse(widget.options).data;
    if (!options) return null;
    return {
      ...metric,
      groupBy: options.groupBy,
      limit: options.limit,
      ...(options.showChange ? { withPrevious: true } : {}),
      ...(options.groupKeys ? { groups: options.groupKeys } : {}),
    } as MetricBreakdownRequest;
  }
  const options = barWidgetOptionsSchema.safeParse(widget.options).data;
  if (!options) return null;
  return {
    ...metric,
    groupBy: options.groupBy,
    limit: options.limit,
  } as MetricBreakdownRequest;
}

/** A compare widget bound to measures, as `readCompareMeasure` reads it. */
export function savedCompareRequest(widget: DashboardWidgetRow): {
  id: string;
  period: MetricPeriod;
  measure: unknown;
  format: CompareFormat;
} | null {
  if (!widget.period) return null;
  const options = compareWidgetOptionsSchema.safeParse(widget.options).data;
  return {
    id: widget.id,
    period: widget.period as MetricPeriod,
    measure: widget.modelBinding,
    format: options?.format ?? "percent",
  };
}

/** A latest-review widget's request: its app, on a scoped slide the slide's. */
export function savedReviewRequest(
  widget: DashboardWidgetRow,
): LatestReviewRequestParsed {
  const options =
    reviewWidgetOptionsSchema.safeParse(widget.options).data ??
    reviewWidgetOptionsSchema.parse({});
  const resource = (widget.dimensions as Record<string, string>)[
    RESOURCE_DIMENSION
  ];
  return {
    ...(resource ? { resource } : {}),
    minRating: options.minRating,
    requireText: options.requireText,
    showAuthor: options.showAuthor,
  };
}
