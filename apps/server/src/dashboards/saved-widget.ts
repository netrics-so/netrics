import {
  barWidgetOptionsSchema,
  compareWidgetOptionsSchema,
  dashboardDataFiltersSchema,
  dashboardFilterExclusionSchema,
  lineWidgetOptionsSchema,
  metricWidgetOptionsSchema,
  reviewWidgetOptionsSchema,
  slideFilterScopeSchema,
  tableWidgetOptionsSchema,
  type LatestReviewRequestParsed,
  type MetricBreakdownRequest,
  type MetricPeriod,
  type MetricQueryRequest,
} from "@netrics/contracts";
import { and, eq } from "drizzle-orm";
import {
  findDashboardVersion,
  schema,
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

/**
 * A saved widget whose stored query or options do not parse: refused,
 * never read with defaults in their place (#1018 review).
 */
export const SAVED_WIDGET_INVALID = {
  ok: false,
  status: 400,
  error: "dashboard_widget_invalid",
} as const;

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
  // The widget, its slide's scope and the dashboard's filters in one
  // statement, so one snapshot: a save committed meanwhile gives the old
  // or the new widget with its own slide, never a mix (#1018 review). Only
  // this widget is loaded, on every poll.
  const [row] = await tx
    .select({
      widget: schema.dashboardWidgets,
      scope: schema.dashboardSlides.scope,
      dataFilters: schema.dashboards.dataFilters,
    })
    .from(schema.dashboardWidgets)
    .innerJoin(
      schema.dashboardSlides,
      and(
        eq(schema.dashboardSlides.id, schema.dashboardWidgets.slideId),
        eq(schema.dashboardSlides.workspaceId, workspaceId),
      ),
    )
    .innerJoin(
      schema.dashboards,
      and(
        eq(schema.dashboards.id, schema.dashboardWidgets.dashboardId),
        eq(schema.dashboards.workspaceId, workspaceId),
      ),
    )
    .where(
      and(
        eq(schema.dashboardWidgets.workspaceId, workspaceId),
        eq(schema.dashboardWidgets.dashboardId, dashboardId),
        eq(schema.dashboardWidgets.id, widgetId),
      ),
    )
    .limit(1);
  if (!row)
    return (await findDashboardVersion(tx, workspaceId, dashboardId)) === null
      ? { ok: false, status: 404, error: "dashboard_not_found" }
      : { ok: false, status: 404, error: "dashboard_widget_not_found" };
  const stored = row.widget;
  // A compare widget is read as measures when it is bound to them (#507),
  // else as its two metrics; never the other way.
  const bound = stored.type === "compare" && stored.modelBinding !== null;
  if (
    !READS[read].includes(stored.type) ||
    (stored.type === "compare" && bound !== (read === "compare"))
  )
    return { ok: false, status: 404, error: "dashboard_widget_not_found" };

  // A restriction that does not parse refuses the read: it is never taken
  // for no restriction (#1018 review). Absent ones are stored as empty.
  const notApplicable = {
    ok: false,
    status: 400,
    error: "dashboard_filter_not_applicable",
  } as const;
  const parsedFilters = dashboardDataFiltersSchema.safeParse(row.dataFilters);
  const parsedScope = slideFilterScopeSchema.safeParse(row.scope);
  const parsedExclusions = dashboardFilterExclusionSchema
    .array()
    .safeParse(stored.filterExclusions);
  if (
    !parsedFilters.success ||
    !parsedScope.success ||
    !parsedExclusions.success
  )
    return notApplicable;
  const filters = parsedFilters.data;
  const scope = parsedScope.data;
  const exclusions = parsedExclusions.data;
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
  if (refused) return notApplicable;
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
  // The widget's own options must parse too, as screens and the page read
  // them: a widget whose options do not is refused (#1018 review).
  const optionsSchema = OPTIONS_OF_METRIC_WIDGETS[widget.type];
  if (optionsSchema && !optionsSchema.safeParse(widget.options).success)
    return null;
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

/** The options of the widgets read as one metric (bar and table: below). */
const OPTIONS_OF_METRIC_WIDGETS: Readonly<
  Record<string, { safeParse(value: unknown): { success: boolean } }>
> = {
  metric: metricWidgetOptionsSchema,
  line: lineWidgetOptionsSchema,
  compare: compareWidgetOptionsSchema,
};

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
  if (!options) return null;
  return {
    id: widget.id,
    period: widget.period as MetricPeriod,
    measure: widget.modelBinding,
    format: options.format,
  };
}

/**
 * A latest-review widget's request: its app, on a scoped slide the slide's.
 * Null when its stored options do not parse: the rating filter and "Show
 * author" are never reset to their defaults (#1018 review).
 */
export function savedReviewRequest(
  widget: DashboardWidgetRow,
): LatestReviewRequestParsed | null {
  const options = reviewWidgetOptionsSchema.safeParse(widget.options).data;
  if (!options) return null;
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
