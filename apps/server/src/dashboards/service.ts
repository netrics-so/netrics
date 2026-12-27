import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";

import {
  dashboardProductApps,
  type ProductScopeInputs,
  mappedModelIds,
  publishedModel,
  slideScopeOf,
  validateDashboardMeasure,
  safeDataError,
  pinnedTableVersion,
  boundTable,
} from "./data.js";
const versionOf = (version: number | undefined) =>
  version === undefined ? {} : { version };
import { tableFields } from "./table-measure.js";
import { scopeProducts } from "./freshness.js";
import { publishedReleases } from "./model-sources.js";
import {
  barWidgetOptionsSchema,
  dashboardDataFiltersSchema,
  slideFilterScopeSchema,
  dashboardWidgetInputSchema,
  itemsWidgetBindingSchema,
  itemsWidgetOptionsSchema,
  stateWidgetBindingSchema,
  stateWidgetOptionsSchema,
  rowsWidgetBindingSchema,
  storedRowsWidgetBindingSchema,
  rowsWidgetOptionsSchema,
  measureWidgetBindingSchema,
  measureWidgetOptionsSchema,
  compareMeasureBindingSchema,
  compareWidgetOptionsSchema,
  gaugeWidgetOptionsSchema,
  tableWidgetOptionsSchema,
  clockWidgetOptionsSchema,
  countdownWidgetOptionsSchema,
  imageWidgetOptionsSchema,
  lineWidgetOptionsSchema,
  metricWidgetOptionsSchema,
  statusWidgetOptionsSchema,
  reviewWidgetOptionsSchema,
  textWidgetOptionsSchema,
  type CreateDashboardRequest,
  type Dashboard as DashboardView,
  type DashboardSettings as DashboardSettingsView,
  type DashboardSettingsInput,
  type DashboardTileInput,
  type DashboardWidget,
  type DashboardWidgetInputParsed,
  type DuplicateDashboardRequest,
  type ReplaceDashboardRequest,
  type ScreenFormatKey,
} from "@netrics/contracts";
import {
  connectionHasResource,
  deleteDashboard,
  findConnection,
  findConnectionMetric,
  findResourceNames,
  findDashboard,
  findGoal,
  findImageIds,
  findProject,
  insertAuditEvent,
  insertDashboard,
  listConnectionIds,
  listDashboards,
  metricWidgets,
  replaceDashboard,
  resourceNameKey,
  hasSqlstate,
  withWorkspace,
  type Dashboard,
  type DashboardSettings,
  type DashboardSlide,
  type DashboardWidgetRow,
  type Database,
  type SlideInput,
  type Transaction,
  type WidgetInput,
  type ProjectFilter,
  rethrowWorkspaceGone,
  schema,
} from "@netrics/database";
import {
  CURRENCY_DIMENSION,
  DEFAULT_DASHBOARD_SETTINGS,
  DEFAULT_LOCALE,
  DEFAULT_THEME_KEY,
  RESOURCE_DIMENSION,
  checkAccentContrast,
  STUDIO_LIMITS,
  compareUnitsProblem,
  compatibleAggregations,
  dataWidgetCost,
  connectorHasReviews,
  followsSlideScopeResource,
  slideScopeResource,
  validateSlideFilterScope,
  isCurrencyCode,
  isDataWidgetType,
  isPerCurrencyUnit,
  legacyLayout,
  reviewWidgetLabel,
  slideLayoutProblem,
  tileLabel,
  type Aggregation,
  type Locale,
  type MetricKind,
  type ScreenFormat,
  type SlideTransition,
  type WidgetType,
  filterMappingDimensions,
  filterMappingSource,
  measureQueryBinding,
  type MeasureWidgetBinding,
  tableBindingRefKind,
  tableRefKey,
} from "@netrics/domain";

import { resolveThemeTokens } from "../themes/service.js";
import {
  lockMappedModels,
  lockPreparationsForTables,
} from "../data/service.js";
import { compareBindingProblem } from "./compare-measure.js";
import { validateDashboardItems } from "./items.js";
import { validateDashboardState } from "./state.js";
import { RowsPersonalFieldError, validateDashboardRows } from "./rows.js";
import { presentSummaries } from "./summaries.js";
import { copyLayouts, rebaseSlides, resolveSlideLayouts } from "./layouts.js";
import {
  canonical,
  normalizeDashboard,
  type NormalizedDashboard,
} from "./store-template-items.js";
import {
  dashboardFormatWarnings,
  loadReadabilityInputs,
  readabilityModelIds,
} from "./readability.js";
import {
  findAllResourcesNames,
  tileAllResourcesName,
} from "../metrics/query.js";

/**
 * Dashboard use cases (#49; slides and widgets since ADR 0015). A data
 * widget (or tile) can only show a metric its connection provides, with an
 * aggregation that fits the metric's kind; widgets lie inside the grid,
 * keep their type's minimum size and do not overlap.
 */

export interface Actor {
  workspaceId: string;
  callerId: string;
  /** The caller's language: labels in responses use it (ADR 0016). */
  locale?: Locale;
}

export type Result<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      status: 400 | 404 | 409;
      error: string;
      /**
       * A rows widget refused for personal fields nobody confirmed (#948
       * review): which widget, its columns and the fields to confirm.
       */
      details?: Record<string, unknown>;
    };

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function fail<T>(status: 400 | 404 | 409, error: string): Result<T> {
  return { ok: false, status, error };
}

const NOT_FOUND = "dashboard_not_found";

type DataWidgetRow = DashboardWidgetRow & {
  connectionId: string;
  metricKey: string;
};

function isDataRow(widget: DashboardWidgetRow): widget is DataWidgetRow {
  return isDataWidgetType(widget.type) && widget.connectionId !== null;
}

/** A latest-review widget with its connection (ADR 0019 section 12). */
type ReviewWidgetRow = DashboardWidgetRow & { connectionId: string };

function isReviewRow(widget: DashboardWidgetRow): widget is ReviewWidgetRow {
  return widget.type === "review" && widget.connectionId !== null;
}

function dimensionsOf(widget: DashboardWidgetRow): Record<string, string> {
  return widget.dimensions as Record<string, string>;
}

/**
 * A compare widget's denominator as a binding row of its own (same id,
 * title and period), so it is named and labelled like any binding; null
 * for every other widget.
 */
function denominatorOf(widget: DashboardWidgetRow): DataWidgetRow | null {
  if (
    widget.denominatorConnectionId === null ||
    widget.denominatorMetricKey === null
  ) {
    return null;
  }
  return {
    ...widget,
    connectionId: widget.denominatorConnectionId,
    metricKey: widget.denominatorMetricKey,
    aggregation: widget.denominatorAggregation,
    dimensions: widget.denominatorDimensions,
    displayCurrency: null,
  };
}

/** Options as stored, with each type's defaults filled in. */
function optionsOf(widget: DashboardWidgetRow) {
  const options = widget.options as Record<string, unknown>;
  switch (widget.type as WidgetType) {
    case "metric":
      return metricWidgetOptionsSchema.parse(options);
    case "line":
      return lineWidgetOptionsSchema.parse(options);
    case "bar":
      return barWidgetOptionsSchema.parse(options);
    case "table":
      return tableWidgetOptionsSchema.parse(options);
    case "compare":
      return compareWidgetOptionsSchema.parse(options);
    case "gauge":
      return gaugeWidgetOptionsSchema.parse(options);
    case "image":
      return imageWidgetOptionsSchema.parse(options);
    case "text":
      return textWidgetOptionsSchema.parse(options);
    case "clock":
      return clockWidgetOptionsSchema.parse(options);
    case "status":
      return statusWidgetOptionsSchema.parse(options);
    case "countdown":
      return countdownWidgetOptionsSchema.parse(options);
    case "review":
      return reviewWidgetOptionsSchema.parse(options);
  }
}

function settingsOf(dashboard: Dashboard): DashboardSettingsView {
  return {
    ...(Array.isArray(dashboard.dataFilters) && dashboard.dataFilters.length
      ? { dataFilters: dashboardDataFiltersSchema.parse(dashboard.dataFilters) }
      : {}),
    showHeader: dashboard.showHeader,
    autoAdvance: dashboard.autoAdvance,
    defaultSlideSeconds: dashboard.defaultSlideSeconds,
    transition: dashboard.transition as SlideTransition,
    themeBuiltin: dashboard.themeBuiltin,
    themeId: dashboard.themeId,
    accentColor: dashboard.accentColor,
    logoImageId: dashboard.logoImageId,
  };
}

/**
 * The dashboard as the API returns it, with the names of the resources its
 * data widgets show (#194, #208), and its metric widgets as `tiles` for the
 * expand/contract window.
 */
export async function presentDashboard(
  tx: Transaction,
  workspaceId: string,
  dashboard: Dashboard,
  locale: Locale = DEFAULT_LOCALE,
  /** The deployment's policy and clock: product scopes (#777). */
  inputs: ProductScopeInputs,
): Promise<DashboardView> {
  const data = dashboard.slides.flatMap((slide) =>
    slide.widgets.filter(isDataRow),
  );
  // A compare widget's denominator is labelled like a binding of its own.
  const denominators = data.flatMap((widget) => {
    const denominator = denominatorOf(widget);
    return denominator ? [denominator] : [];
  });
  // A latest review names its app (ADR 0019 section 12).
  const reviews = dashboard.slides.flatMap((slide) =>
    slide.widgets.filter(isReviewRow),
  );
  // The linked products the slides' scopes name, with their member apps
  // (#777): connection widgets follow such a scope through them. Resolved
  // through the models the dashboard's own filters map to, whose releases
  // are read with the readability checks' in one query (#835).
  const products = scopeProducts(
    dashboard.slides.map((slide) => slideScopeOf(slide)),
  );
  const scopeModels = products.size
    ? mappedModelIds(
        dashboardDataFiltersSchema.safeParse(dashboard.dataFilters ?? [])
          .data ?? [],
      )
    : [];
  const releases = await publishedReleases(tx, workspaceId, [
    ...readabilityModelIds(dashboard),
    ...scopeModels,
  ]);
  const productApps = await dashboardProductApps(
    tx,
    workspaceId,
    scopeModels,
    inputs,
    { only: products, releases },
  );
  const names = await findResourceNames(
    tx,
    workspaceId,
    [...data, ...denominators, ...reviews].flatMap((widget) => {
      const resourceId = dimensionsOf(widget)[RESOURCE_DIMENSION];
      return resourceId === undefined
        ? []
        : [{ connectionId: widget.connectionId, resourceId }];
    }),
  );
  // "Downloads · All apps" for a widget that adds up several (#208), in
  // the caller's language ("Alle Apps", #268).
  const scopes = await findAllResourcesNames(
    tx,
    workspaceId,
    [...data, ...denominators].map((widget) => ({
      connectionId: widget.connectionId,
      metricKey: widget.metricKey,
      dimensions: dimensionsOf(widget),
    })),
    locale,
  );
  const binding = (widget: DataWidgetRow) => {
    const dimensions = dimensionsOf(widget);
    const resourceId = dimensions[RESOURCE_DIMENSION];
    return {
      connectionId: widget.connectionId,
      metricKey: widget.metricKey,
      aggregation: widget.aggregation as Aggregation,
      period: widget.period as DashboardView["tiles"][number]["period"],
      dimensions,
      displayCurrency: widget.displayCurrency,
      resourceName:
        resourceId === undefined
          ? null
          : (names.get(resourceNameKey(widget.connectionId, resourceId)) ??
            null),
      allResourcesName: tileAllResourcesName(scopes, {
        connectionId: widget.connectionId,
        metricKey: widget.metricKey,
        dimensions,
      }),
    };
  };
  const reviewResourceName = (widget: ReviewWidgetRow) => {
    const resourceId = dimensionsOf(widget)[RESOURCE_DIMENSION];
    return resourceId === undefined
      ? null
      : (names.get(resourceNameKey(widget.connectionId, resourceId)) ?? null);
  };
  // Readability per format (ADR 0017 §6, #280), labelled as screens show
  // the widgets, in the reader's language.
  const readability = await loadReadabilityInputs(
    tx,
    workspaceId,
    dashboard,
    locale,
    (widget, metricName) => {
      if (isReviewRow(widget)) {
        return reviewWidgetLabel(
          { title: widget.title, resourceName: reviewResourceName(widget) },
          locale,
        );
      }
      if (!isDataRow(widget)) return null;
      const { dimensions, resourceName, allResourcesName } = binding(widget);
      return tileLabel({
        title: widget.title,
        metricName,
        dimensions,
        resourceName,
        allResourcesName,
      });
    },
    releases,
  );
  const warnings = dashboardFormatWarnings(dashboard, readability);
  const present = (widget: DashboardWidgetRow): DashboardWidget => {
    const base = {
      ...(Array.isArray(widget.filterExclusions) &&
      widget.filterExclusions.length
        ? {
            filterExclusions:
              widget.filterExclusions as import("@netrics/domain").DashboardFilterExclusion[],
          }
        : {}),
      id: widget.id,
      x: widget.x,
      y: widget.y,
      w: widget.w,
      h: widget.h,
      title: widget.title,
    };
    if (widget.type === "measure")
      return {
        ...base,
        type: "measure",
        binding: measureWidgetBindingSchema.parse(widget.modelBinding),
        options: measureWidgetOptionsSchema.parse(widget.options),
      };
    if (widget.type === "items")
      return {
        ...base,
        type: "items",
        binding: itemsWidgetBindingSchema.parse(widget.modelBinding),
        options: itemsWidgetOptionsSchema.parse(widget.options),
      };
    if (widget.type === "state")
      return {
        ...base,
        type: "state",
        binding: stateWidgetBindingSchema.parse(widget.modelBinding),
        options: stateWidgetOptionsSchema.parse(widget.options),
      };
    if (widget.type === "rows")
      return {
        ...base,
        type: "rows",
        binding: storedRowsWidgetBindingSchema.parse(widget.modelBinding),
        options: rowsWidgetOptionsSchema.parse(widget.options),
      };
    if (isDataRow(widget)) {
      const denominator = denominatorOf(widget);
      if (widget.type === "compare" && denominator) {
        const side = binding(denominator);
        return {
          type: "compare",
          ...base,
          ...binding(widget),
          denominator: {
            connectionId: side.connectionId,
            metricKey: side.metricKey,
            aggregation: side.aggregation,
            dimensions: side.dimensions,
            resourceName: side.resourceName,
            allResourcesName: side.allResourcesName,
          },
          ...(widget.modelBinding !== null
            ? {
                measure: compareMeasureBindingSchema.parse(widget.modelBinding),
              }
            : {}),
          options: compareWidgetOptionsSchema.parse(widget.options),
        };
      }
      return {
        type: widget.type,
        ...base,
        ...binding(widget),
        options: optionsOf(widget),
      } as DashboardWidget;
    }
    if (widget.type === "gauge") {
      const goalId =
        widget.goalId !== null && readability.goalNames.has(widget.goalId)
          ? widget.goalId
          : null;
      return {
        type: "gauge",
        ...base,
        goalId,
        goalName: goalId === null ? null : readability.goalNames.get(goalId)!,
        options: gaugeWidgetOptionsSchema.parse(widget.options),
      };
    }
    if (widget.type === "image") {
      return {
        type: "image",
        ...base,
        imageId: widget.imageId!,
        options: imageWidgetOptionsSchema.parse(widget.options),
      };
    }
    if (widget.type === "status") {
      return {
        type: "status",
        ...base,
        options: statusWidgetOptionsSchema.parse(widget.options),
      };
    }
    if (widget.type === "countdown") {
      return {
        type: "countdown",
        ...base,
        options: countdownWidgetOptionsSchema.parse(widget.options),
      };
    }
    if (isReviewRow(widget)) {
      return {
        type: "review",
        ...base,
        connectionId: widget.connectionId,
        dimensions: dimensionsOf(widget),
        imageId: widget.imageId,
        resourceName: reviewResourceName(widget),
        options: reviewWidgetOptionsSchema.parse(widget.options),
      };
    }
    return widget.type === "text"
      ? {
          type: "text",
          ...base,
          text: widget.text ?? "",
          options: textWidgetOptionsSchema.parse(widget.options),
        }
      : {
          type: "clock",
          ...base,
          options: clockWidgetOptionsSchema.parse(widget.options),
        };
  };
  return {
    id: dashboard.id,
    name: dashboard.name,
    projectId: dashboard.projectId,
    version: dashboard.version,
    createdAt: dashboard.createdAt.toISOString(),
    updatedAt: dashboard.updatedAt.toISOString(),
    settings: settingsOf(dashboard),
    primaryFormat: dashboard.primaryFormat as ScreenFormatKey,
    archivedAt: dashboard.archivedAt?.toISOString() ?? null,
    ...(productApps.size
      ? { productApps: presentProductApps(productApps) }
      : {}),
    slides: dashboard.slides.map((slide) => ({
      id: slide.id,
      position: slide.position,
      name: slide.name,
      durationSeconds: slide.durationSeconds,
      enabled: slide.enabled,
      background:
        slide.backgroundImageId === null
          ? null
          : { imageId: slide.backgroundImageId, dim: slide.backgroundDim },
      logoImageId: slide.logoImageId,
      scope: slideScopeOf(slide),
      widgets: slide.widgets.map(present),
      layouts: slide.layouts.map((layout) => ({
        format: layout.format as ScreenFormatKey,
        pages: layout.pages,
        placements: layout.placements.map((placement) => ({
          widgetId: placement.widgetId,
          page: placement.page,
          x: placement.x,
          y: placement.y,
          w: placement.w,
          h: placement.h,
          hidden: placement.hidden,
          autoPlaced: placement.autoPlaced,
        })),
      })),
      formatWarnings: warnings.get(slide.id) ?? [],
    })),
    tiles: metricWidgets(dashboard.slides, { enabledOnly: false })
      .filter(isDataRow)
      .map((widget, position) => {
        const { resourceName, allResourcesName, ...rest } = binding(widget);
        return {
          id: widget.id,
          position,
          ...rest,
          title: widget.title,
          resourceName,
          allResourcesName,
        };
      }),
  };
}

/** Products and their apps as responses carry them, in a stable order. */
export function presentProductApps(
  apps: ReadonlyMap<string, readonly string[]>,
): Record<string, string[]> {
  return Object.fromEntries(
    [...apps]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([product, keys]) => [product, [...keys].sort()]),
  );
}

interface Binding {
  connectionId: string;
  metricKey: string;
  aggregation?: Aggregation | undefined;
  period: string;
  dimensions?: Record<string, string> | undefined;
  displayCurrency?: string | null | undefined;
}

interface ValidBinding {
  connectionId: string;
  metricKey: string;
  aggregation: string;
  period: string;
  dimensions: Record<string, string>;
  displayCurrency: string | null;
  /** The metric's dimension keys. */
  metricDimensions: readonly string[];
  /** The metric's unit ("count", "currency_minor"). */
  unit: string;
}

/**
 * A tile's, data widget's or goal's metric, checked against the workspace.
 */
export async function validateBinding(
  tx: Transaction,
  workspaceId: string,
  binding: Binding,
): Promise<Result<ValidBinding>> {
  const metric = await findConnectionMetric(
    tx,
    workspaceId,
    binding.connectionId,
    binding.metricKey,
  );
  if (!metric) {
    return fail(400, "tile_metric_not_found");
  }
  const compatible = compatibleAggregations(
    metric.kind as MetricKind,
    metric.aggregations as Aggregation[],
  );
  const aggregation = binding.aggregation ?? compatible[0];
  if (!aggregation || !compatible.includes(aggregation)) {
    return fail(400, "aggregation_not_supported");
  }
  const dimensions = binding.dimensions ?? {};
  if (Object.keys(dimensions).some((key) => !metric.dimensions.includes(key))) {
    return fail(400, "unknown_dimension");
  }
  // A per-currency amount shows one currency exactly (ADR 0014), or is
  // converted into its own display currency, or follows the workspace's
  // (#191): never two of these at once.
  const currency = dimensions[CURRENCY_DIMENSION];
  const perCurrency = isPerCurrencyUnit(metric.unit);
  if (perCurrency && currency !== undefined && !isCurrencyCode(currency)) {
    return fail(400, "currency_required");
  }
  const displayCurrency = binding.displayCurrency ?? null;
  if (displayCurrency !== null && (!perCurrency || currency !== undefined)) {
    return fail(400, "currency_choice_conflict");
  }
  // One resource is a resource of its own connection (#194).
  const resource = dimensions[RESOURCE_DIMENSION];
  if (
    resource !== undefined &&
    !(await connectionHasResource(
      tx,
      workspaceId,
      binding.connectionId,
      resource,
    ))
  ) {
    return fail(400, "unknown_resource");
  }
  return ok({
    connectionId: binding.connectionId,
    metricKey: binding.metricKey,
    aggregation,
    period: binding.period,
    dimensions,
    displayCurrency,
    metricDimensions: metric.dimensions,
    unit: metric.unit,
  });
}

const EMPTY_WIDGET_DATA = {
  connectionId: null,
  metricKey: null,
  aggregation: null,
  period: null,
  dimensions: {},
  displayCurrency: null,
  text: null,
  imageId: null,
  goalId: null,
} as const;

/**
 * What checking a status board's sources needs (ADR 0019 section 7): the
 * workspace's connections, loaded once per save, and the sources the saved
 * dashboard's boards named, so one deleted since drops out instead of
 * failing the save.
 */
interface StatusSources {
  connections(): Promise<ReadonlySet<string>>;
  stored: ReadonlySet<string>;
}

function statusSourcesOf(
  tx: Transaction,
  workspaceId: string,
  stored: Dashboard | null,
): StatusSources {
  let loaded: Promise<ReadonlySet<string>> | null = null;
  const named = new Set<string>();
  for (const slide of stored?.slides ?? []) {
    for (const widget of slide.widgets) {
      if (widget.type !== "status") continue;
      const ids = statusWidgetOptionsSchema.safeParse(widget.options).data
        ?.connectionIds;
      for (const id of ids ?? []) named.add(id);
    }
  }
  return {
    connections() {
      loaded ??= listConnectionIds(tx, workspaceId).then((ids) => new Set(ids));
      return loaded;
    },
    stored: named,
  };
}

/**
 * A status board's sources as stored: each a connection of the workspace.
 * One the saved dashboard named and that is gone since is dropped (all of
 * them gone: every source, null); any other unknown one is refused.
 */
async function validateStatusSources(
  ids: readonly string[] | null,
  sources: StatusSources,
): Promise<Result<string[] | null>> {
  if (ids === null) return ok(null);
  const connections = await sources.connections();
  const kept: string[] = [];
  for (const id of new Set(ids)) {
    if (connections.has(id)) kept.push(id);
    else if (!sources.stored.has(id)) return fail(400, "connection_not_found");
  }
  return ok(kept.length > 0 ? kept : null);
}

async function validateWidget(
  tx: Transaction,
  workspaceId: string,
  widget: DashboardWidgetInputParsed,
  sources: StatusSources,
): Promise<Result<WidgetInput>> {
  const base = {
    filterExclusions: widget.filterExclusions ?? [],
    id: widget.id ?? null,
    type: widget.type,
    x: widget.x,
    y: widget.y,
    w: widget.w,
    h: widget.h,
    title: widget.title ?? null,
  };
  if (
    widget.type === "measure" ||
    widget.type === "items" ||
    widget.type === "state"
  ) {
    return ok({
      ...base,
      ...EMPTY_WIDGET_DATA,
      // A table-bound measure widget (#947) has no model.
      modelId: "modelId" in widget.binding ? widget.binding.modelId : null,
      modelBinding: widget.binding,
      options: widget.options,
    });
  }
  if (widget.type === "rows") {
    // A rows widget (#948) names its model, or a table in its source.
    const { source } = widget.binding;
    return ok({
      ...base,
      ...EMPTY_WIDGET_DATA,
      modelId: "modelId" in source ? source.modelId : null,
      // A model source records no field types: only a table's are saved.
      modelBinding:
        "modelId" in source
          ? (({ fieldTypes: _types, ...rest }) => rest)(widget.binding)
          : widget.binding,
      options: widget.options,
    });
  }
  if (widget.type === "image") {
    // That the image is one of this workspace is checked with the
    // dashboard's other images (checkImages).
    return ok({
      ...base,
      ...EMPTY_WIDGET_DATA,
      imageId: widget.imageId,
      options: widget.options,
    });
  }
  if (widget.type === "status") {
    const connectionIds = await validateStatusSources(
      widget.options.connectionIds,
      sources,
    );
    if (!connectionIds.ok) {
      return connectionIds;
    }
    return ok({
      ...base,
      ...EMPTY_WIDGET_DATA,
      options: { ...widget.options, connectionIds: connectionIds.value },
    });
  }
  if (widget.type === "gauge") {
    // A goal of this workspace, or none: a goal deleted since the client
    // loaded the dashboard is stored as null, so the dashboard still saves
    // and the gauge shows "Goal deleted" (ADR 0019 section 5).
    const goal =
      widget.goalId === null
        ? null
        : await findGoal(tx, workspaceId, widget.goalId);
    return ok({
      ...base,
      ...EMPTY_WIDGET_DATA,
      goalId: goal?.id ?? null,
      options: widget.options,
    });
  }
  // No binding. A countdown's target may have passed: it still saves
  // (ADR 0019 section 8; the Studio shows `countdown_passed`).
  if (
    widget.type === "text" ||
    widget.type === "clock" ||
    widget.type === "countdown"
  ) {
    return ok({
      ...base,
      ...EMPTY_WIDGET_DATA,
      text: widget.type === "text" ? widget.text : null,
      options: widget.options,
    });
  }
  if (widget.type === "compare") {
    return validateCompare(tx, workspaceId, widget, base);
  }
  if (widget.type === "review") {
    return validateReviewWidget(tx, workspaceId, widget, base);
  }
  const binding = await validateBinding(tx, workspaceId, widget);
  if (!binding.ok) {
    return binding;
  }
  const { metricDimensions, unit: _unit, ...valid } = binding.value;
  if (
    widget.type === "bar" &&
    !metricDimensions.includes(widget.options.groupBy)
  ) {
    return fail(400, "unknown_dimension");
  }
  // A table groups like a bar chart, never by currency (ADR 0019 §6).
  if (
    widget.type === "table" &&
    (!metricDimensions.includes(widget.options.groupBy) ||
      widget.options.groupBy === CURRENCY_DIMENSION)
  ) {
    return fail(400, "unknown_dimension");
  }
  return ok({
    ...base,
    ...valid,
    text: null,
    imageId: null,
    goalId: null,
    options: widget.options,
  });
}

/**
 * A compare widget (ADR 0019 section 10): the numerator and the
 * denominator each checked as a binding over the shared period, then the
 * units against the format and the shared display currency
 * (`compareUnitsProblem`: 400 compare_units_incompatible or
 * currency_choice_conflict).
 */
async function validateCompare(
  tx: Transaction,
  workspaceId: string,
  widget: Extract<DashboardWidgetInputParsed, { type: "compare" }>,
  base: Pick<WidgetInput, "id" | "type" | "x" | "y" | "w" | "h" | "title">,
): Promise<Result<WidgetInput>> {
  // The display currency is checked below for both sides together: it
  // converts whichever side is a per-currency amount without a filter.
  const numerator = await validateBinding(tx, workspaceId, {
    ...widget,
    displayCurrency: null,
  });
  if (!numerator.ok) {
    return numerator;
  }
  const denominator = await validateBinding(tx, workspaceId, {
    ...widget.denominator,
    period: widget.period,
    displayCurrency: null,
  });
  if (!denominator.ok) {
    return denominator;
  }
  const displayCurrency = widget.displayCurrency ?? null;
  const problem = compareUnitsProblem({
    numerator: numerator.value,
    denominator: denominator.value,
    displayCurrency,
    format: widget.options.format,
  });
  if (problem) {
    return fail(400, problem);
  }
  // The measures it reads instead (#507): the workspace's model and its
  // own measures. The metrics above stay as they are: the binding does not
  // replace them, and removing it shows them again.
  const measure = widget.measure ?? null;
  if (measure) {
    const unbound = await compareBindingProblem(tx, workspaceId, measure);
    if (unbound) return fail(400, unbound);
  }
  const {
    metricDimensions: _numeratorDimensions,
    unit: _numeratorUnit,
    ...valid
  } = numerator.value;
  return ok({
    ...base,
    ...valid,
    displayCurrency,
    text: null,
    imageId: null,
    goalId: null,
    options: widget.options,
    modelId: measure?.modelId ?? null,
    modelBinding: measure,
    denominator: {
      connectionId: denominator.value.connectionId,
      metricKey: denominator.value.metricKey,
      aggregation: denominator.value.aggregation,
      dimensions: denominator.value.dimensions,
    },
  });
}

/**
 * A latest-review widget (ADR 0019 section 12): a connection of this
 * workspace whose connector keeps review text (else 400
 * reviews_not_supported), optionally one of its apps; its icon is checked
 * with the dashboard's other images (checkImages).
 */
async function validateReviewWidget(
  tx: Transaction,
  workspaceId: string,
  widget: Extract<DashboardWidgetInputParsed, { type: "review" }>,
  base: Pick<WidgetInput, "id" | "type" | "x" | "y" | "w" | "h" | "title">,
): Promise<Result<WidgetInput>> {
  const connection = await findConnection(tx, workspaceId, widget.connectionId);
  if (!connection) {
    return fail(400, "connection_not_found");
  }
  if (!connectorHasReviews(connection.row.connectorId)) {
    return fail(400, "reviews_not_supported");
  }
  const resource = widget.dimensions?.resource;
  if (
    resource !== undefined &&
    !(await connectionHasResource(
      tx,
      workspaceId,
      widget.connectionId,
      resource,
    ))
  ) {
    return fail(400, "unknown_resource");
  }
  return ok({
    ...base,
    ...EMPTY_WIDGET_DATA,
    connectionId: widget.connectionId,
    dimensions: (resource !== undefined
      ? { [RESOURCE_DIMENSION]: resource }
      : {}) as Record<string, string>,
    imageId: widget.imageId ?? null,
    options: widget.options,
  });
}

/**
 * Slides as sent, checked: limits, layout in the primary format's grid,
 * every data widget's metric, and the custom layouts (ADR 0017), completed
 * against the widgets. `stored` is the saved dashboard on replace: a slide
 * sent without `layouts` keeps its stored ones.
 */
async function validateSlides(
  tx: Transaction,
  workspaceId: string,
  slides: NonNullable<ReplaceDashboardRequest["slides"]>,
  primary: ScreenFormat,
  stored: Dashboard | null = null,
): Promise<Result<SlideInput[]>> {
  // A compare widget runs two metric queries and counts twice; a goal
  // widget once (ADR 0019 section 2).
  const dataWidgets = slides
    .flatMap((slide) => slide.widgets)
    .reduce((sum, widget) => sum + dataWidgetCost(widget.type), 0);
  if (dataWidgets > STUDIO_LIMITS.dataWidgets) {
    return fail(400, "too_many_data_widgets");
  }
  const valid: SlideInput[] = [];
  const storedSlides = new Map(
    (stored?.slides ?? []).map((slide) => [slide.id, slide]),
  );
  const sources = statusSourcesOf(tx, workspaceId, stored);
  for (const slide of slides) {
    const problem = slideLayoutProblem(slide.widgets, primary);
    if (problem) {
      return fail(400, problem);
    }
    const widgets: WidgetInput[] = [];
    for (const widget of slide.widgets) {
      const checked = await validateWidget(tx, workspaceId, widget, sources);
      if (!checked.ok) {
        return checked;
      }
      widgets.push(checked.value);
    }
    // The first slide with a stored id keeps it, and its layouts.
    const own = slide.id ? storedSlides.get(slide.id) : undefined;
    if (slide.id) {
      storedSlides.delete(slide.id);
    }
    const layouts = resolveSlideLayouts({
      widgets,
      requested: slide.layouts,
      stored: own ?? null,
      primary,
    });
    if (!layouts.ok) {
      return layouts;
    }
    valid.push({
      id: slide.id ?? null,
      name: slide.name ?? null,
      durationSeconds: slide.durationSeconds ?? null,
      enabled: slide.enabled ?? true,
      backgroundImageId: slide.background?.imageId ?? null,
      backgroundDim: slide.background?.dim ?? 0,
      // Missing: a stored slide keeps its logo and scope (#707), as its
      // layouts, so a client from before them cannot clear them.
      logoImageId:
        slide.logoImageId !== undefined
          ? slide.logoImageId
          : (own?.logoImageId ?? null),
      scope: slide.scope ?? (own ? slideScopeOf(own) : {}),
      widgets,
      layouts: layouts.value,
    });
  }
  return ok(valid);
}

const DEFAULT_METRIC_OPTIONS = metricWidgetOptionsSchema.parse({});

/**
 * The automatic layout of `count` tiles (legacyLayout, #215) as one list in
 * reading order, and how many slides it takes (at least one).
 */
function automaticLayout(count: number) {
  const slides = legacyLayout(count);
  return {
    slideCount: slides.length,
    placements: slides.flatMap((placements, slide) =>
      placements.map((placement) => ({ slide, ...placement })),
    ),
  };
}

/**
 * Tiles as slides: metric widgets in the automatic layout (legacyLayout),
 * reusing the given slide ids by position.
 */
async function tilesToSlides(
  tx: Transaction,
  workspaceId: string,
  tiles: readonly DashboardTileInput[],
  slideIds: readonly string[] = [],
): Promise<Result<SlideInput[]>> {
  const { placements, slideCount } = automaticLayout(tiles.length);
  const slides: SlideInput[] = [];
  for (let slide = 0; slide < slideCount; slide++) {
    slides.push({
      id: slideIds[slide] ?? null,
      name: null,
      durationSeconds: null,
      enabled: true,
      backgroundImageId: null,
      backgroundDim: 0,
      widgets: [],
    });
  }
  for (const [index, tile] of tiles.entries()) {
    const binding = await validateBinding(tx, workspaceId, tile);
    if (!binding.ok) {
      return binding;
    }
    const { metricDimensions: _, unit: _unit, ...valid } = binding.value;
    const { slide, x, y, w, h } = placements[index]!;
    slides[slide]!.widgets.push({
      type: "metric",
      x,
      y,
      w,
      h,
      title: tile.title ?? null,
      ...valid,
      text: null,
      imageId: null,
      goalId: null,
      options: { ...DEFAULT_METRIC_OPTIONS },
    });
  }
  return ok(slides);
}

/**
 * Whether the dashboard is still a tile dashboard: metric widgets with
 * default options in the automatic layout, on plain slides. Only then may
 * a legacy `tiles` save replace it without losing anything.
 */
function isTileDashboard(slides: readonly DashboardSlide[]): boolean {
  const widgets = slides.flatMap((slide) =>
    slide.widgets.map((widget) => ({ slide: slide.position, widget })),
  );
  const { placements, slideCount } = automaticLayout(widgets.length);
  if (
    slides.length !== slideCount ||
    slides.some(
      (slide, index) =>
        slide.position !== index ||
        slide.name !== null ||
        slide.durationSeconds !== null ||
        slide.backgroundImageId !== null ||
        slide.logoImageId !== null ||
        Object.keys(slideScopeOf(slide)).length > 0 ||
        !slide.enabled,
    )
  ) {
    return false;
  }
  return widgets.every(({ slide, widget }, index) => {
    const place = placements[index]!;
    const options = metricWidgetOptionsSchema.safeParse(widget.options);
    return (
      widget.type === "metric" &&
      options.success &&
      options.data.showSparkline === DEFAULT_METRIC_OPTIONS.showSparkline &&
      options.data.showChange === DEFAULT_METRIC_OPTIONS.showChange &&
      Object.keys(widget.options as object).every(
        (key) => key in DEFAULT_METRIC_OPTIONS,
      ) &&
      slide === place.slide &&
      widget.x === place.x &&
      widget.y === place.y &&
      widget.w === place.w &&
      widget.h === place.h
    );
  });
}

const EMPTY_SLIDE: SlideInput = {
  name: null,
  durationSeconds: null,
  enabled: true,
  backgroundImageId: null,
  backgroundDim: 0,
  widgets: [],
};

type ThemeSettings = Pick<
  DashboardSettings,
  "themeBuiltin" | "themeId" | "accentColor"
>;

/** Splits the theme fields off the settings a request sends. */
function splitSettings(input: DashboardSettingsInput | undefined): {
  rest: Partial<DashboardSettings>;
  theme: Partial<ThemeSettings>;
} {
  const { themeBuiltin, themeId, accentColor, ...rest } = input ?? {};
  return { rest, theme: { themeBuiltin, themeId, accentColor } };
}

/**
 * The theme and accent a request sets (#216): a custom theme must be the
 * workspace's, and a brand accent must stay readable on the theme's surface
 * (ADR 0015, section 6). `current` is the saved dashboard, whose choice
 * applies where the request leaves something out; null on create.
 */
async function chooseTheme(
  tx: Transaction,
  workspaceId: string,
  request: Partial<ThemeSettings>,
  current: ThemeSettings | null,
): Promise<Result<Partial<ThemeSettings>>> {
  const choice: Partial<ThemeSettings> = {};
  if (request.themeBuiltin != null) {
    choice.themeBuiltin = request.themeBuiltin;
    choice.themeId = null;
  } else if (request.themeId != null) {
    choice.themeBuiltin = null;
    choice.themeId = request.themeId;
  }
  if (request.accentColor !== undefined) {
    choice.accentColor = request.accentColor;
  }
  const changesTheme = choice.themeId !== undefined;
  const ref = changesTheme
    ? { themeBuiltin: choice.themeBuiltin!, themeId: choice.themeId! }
    : {
        themeBuiltin: current ? current.themeBuiltin : DEFAULT_THEME_KEY,
        themeId: current ? current.themeId : null,
      };
  const accent =
    choice.accentColor !== undefined
      ? choice.accentColor
      : (current?.accentColor ?? null);
  if (!changesTheme && accent === null) {
    return ok(choice);
  }
  const tokens = await resolveThemeTokens(tx, workspaceId, ref);
  if (!tokens) {
    return fail(404, "theme_not_found");
  }
  if (accent !== null && checkAccentContrast(accent, tokens).level === "fail") {
    return fail(400, "contrast_too_low");
  }
  return ok(choice);
}

const IMAGE_REFERENCE_KEYS = [
  "dashboards_logo_image_fk",
  "dashboard_slides_background_image_fk",
  "dashboard_widgets_image_fk",
];

/** A foreign key violation on one of the image references. */
function isImageReferenceError(error: unknown): boolean {
  return isReferenceError(error, IMAGE_REFERENCE_KEYS);
}

/** A foreign key violation on one of `keys`. */
function isReferenceError(error: unknown, keys: readonly string[]): boolean {
  if (!hasSqlstate(error, "23503")) {
    return false;
  }
  let current: unknown = error;
  for (let depth = 0; current instanceof Error && depth < 8; depth += 1) {
    const constraint = (current as { constraint_name?: unknown })
      .constraint_name;
    if (
      (typeof constraint === "string" && keys.includes(constraint)) ||
      keys.some(
        (key) => current instanceof Error && current.message.includes(key),
      )
    ) {
      return true;
    }
    current = current.cause;
  }
  return false;
}

/**
 * Whether every image a dashboard uses (logo, slide backgrounds, image
 * widgets) is an image of this workspace (#217). The composite foreign keys
 * enforce the same; this answers 400 image_not_found instead of failing.
 */
async function checkImages(
  tx: Transaction,
  workspaceId: string,
  logoImageId: string | null | undefined,
  slides: readonly SlideInput[],
): Promise<boolean> {
  const wanted = new Set<string>();
  if (logoImageId) {
    wanted.add(logoImageId);
  }
  for (const slide of slides) {
    if (slide.backgroundImageId) {
      wanted.add(slide.backgroundImageId);
    }
    if (slide.logoImageId) {
      wanted.add(slide.logoImageId);
    }
    for (const widget of slide.widgets) {
      if (widget.imageId) {
        wanted.add(widget.imageId);
      }
    }
  }
  if (wanted.size === 0) {
    return true;
  }
  const found = await findImageIds(tx, workspaceId, [...wanted]);
  return [...wanted].every((id) => found.has(id));
}

/**
 * Whether a dashboard may be in `projectId`: none, the project it is in
 * already (even if archived since, so saves keep working), or one of this
 * workspace's unarchived projects (#572).
 */
async function checkProject(
  tx: Transaction,
  workspaceId: string,
  projectId: string | null | undefined,
  currentProjectId: string | null = null,
): Promise<boolean> {
  if (!projectId || projectId === currentProjectId) return true;
  const project = await findProject(tx, workspaceId, projectId);
  return project !== null && project.archivedAt === null;
}

/** A stored compare widget's denominator, to copy it; else null. */
function denominatorInputOf(
  widget: DashboardWidgetRow,
): WidgetInput["denominator"] {
  const denominator = denominatorOf(widget);
  return denominator
    ? {
        connectionId: denominator.connectionId,
        metricKey: denominator.metricKey,
        aggregation: denominator.aggregation!,
        dimensions: dimensionsOf(denominator),
      }
    : null;
}

/**
 * Whether every preparation a dashboard's table-bound widgets (measure,
 * #947; rows, #948) and table filter mappings read still exists: what a
 * copy checks under lockPreparationsForTables, since table refs have no
 * foreign key.
 */
async function tablePreparationsExist(
  tx: Transaction,
  workspaceId: string,
  slides: readonly {
    widgets: readonly { type: string; modelBinding?: unknown }[];
  }[],
  rawFilters: unknown,
): Promise<boolean> {
  const refs = [
    ...slides.flatMap((slide) =>
      slide.widgets.flatMap((widget) => {
        const table = boundTable(widget);
        return table ? [table.ref] : [];
      }),
    ),
    ...(dashboardDataFiltersSchema.safeParse(rawFilters ?? []).data ?? [])
      .flatMap((filter) => filter.mappings)
      .flatMap((mapping) => ("table" in mapping ? [mapping.table] : [])),
  ];
  const ids = [
    ...new Set(
      refs.flatMap((ref) =>
        tableBindingRefKind(ref) === "prepared"
          ? [tableRefKey(ref).split(":")[1]!]
          : [],
      ),
    ),
  ];
  if (!ids.length) return true;
  const found = await tx
    .select({ id: schema.dataPreparations.id })
    .from(schema.dataPreparations)
    .where(
      and(
        eq(schema.dataPreparations.workspaceId, workspaceId),
        inArray(schema.dataPreparations.id, ids),
      ),
    );
  return found.length === ids.length;
}

/**
 * Validates the data bindings a save introduces or changes against the
 * current published models. Bindings stored unchanged are left as they are:
 * a later model change must not block unrelated edits (layout, other widgets);
 * a stale binding reports its problem when it is queried.
 */
async function validateDataBindings(
  tx: Transaction,
  workspaceId: string,
  slides: readonly SlideInput[],
  filters: import("@netrics/domain").DashboardDataFilter[],
  stored: Dashboard | null,
  /** The deployment's policy and clock: product scopes (#777). */
  inputs: ProductScopeInputs,
): Promise<Result<null>> {
  try {
    const ids = new Set(filters.map((filter) => filter.id));
    if (ids.size !== filters.length)
      return fail(400, "dashboard_filter_ids_not_unique");
    // Mappings name models without a foreign key: the mapped models are
    // locked as a key would lock them, so a model delete runs entirely
    // before or after these checks (#671, #1146).
    await lockMappedModels(tx, workspaceId, mappedModelIds(filters));
    // Table bindings and table mappings name preparations' outputs without
    // a foreign key: a preparation delete likewise runs entirely before or
    // after this save (#947).
    if (
      filters.some((filter) =>
        filter.mappings.some((mapping) => "table" in mapping),
      ) ||
      slides.some((slide) =>
        slide.widgets.some((widget) => boundTable(widget) !== undefined),
      )
    )
      await lockPreparationsForTables(tx);
    const storedFilters = new Map(
      (stored ? dashboardDataFiltersSchema.parse(stored.dataFilters) : []).map(
        (filter) => [filter.id, filter],
      ),
    );
    const storedWidgets = new Map(
      (stored?.slides ?? [])
        .flatMap((slide) => slide.widgets)
        .map((widget) => [widget.id, widget]),
    );
    // The scope each stored widget's slide had (#707).
    const storedScopes = new Map(
      (stored?.slides ?? []).flatMap((slide) =>
        slide.widgets.map((widget) => [
          widget.id,
          JSON.stringify(slideScopeOf(slide)),
        ]),
      ),
    );
    // Filters added, removed or edited by this save; widgets of an affected
    // model are re-validated against them.
    const changedFilters = [
      ...filters.filter(
        (filter) =>
          JSON.stringify(storedFilters.get(filter.id)) !==
          JSON.stringify(filter),
      ),
      ...[...storedFilters.values()].filter((filter) => !ids.has(filter.id)),
    ];
    for (const filter of filters) {
      if (
        !filter.mappings.length ||
        new Set(filter.mappings.map(filterMappingSource)).size !==
          filter.mappings.length
      )
        return fail(400, "dashboard_filter_mapping_invalid");
      const previous = storedFilters.get(filter.id);
      for (const mapping of filter.mappings) {
        if (
          previous?.type === filter.type &&
          previous.mappings.some(
            (old) => JSON.stringify(old) === JSON.stringify(mapping),
          ) &&
          // A table mapping read at another pinned version is new (#947).
          ("modelId" in mapping ||
            pinnedTableVersion(stored?.slides ?? [], mapping.table) ===
              pinnedTableVersion(slides, mapping.table))
        )
          continue;
        // A table's field (#947), as its schema declares it.
        const type =
          "modelId" in mapping
            ? (
                await publishedModel(tx, workspaceId, mapping.modelId)
              ).metadata.dimensions.find(
                (dimension) => dimension.id === mapping.dimensionId,
              )?.type
            : (
                await tableFields(tx, workspaceId, {
                  ref: mapping.table,
                  // At the version the submitted widgets pin (#947 review).
                  ...versionOf(pinnedTableVersion(slides, mapping.table)),
                })
              ).find((field) => field.id === mapping.fieldId)?.type;
        if (type !== filter.type)
          return fail(400, "dashboard_filter_type_changed");
      }
    }
    // A slide's scope names the dashboard's filters and restricts something
    // with each (#707).
    for (const slide of slides) {
      // Parsed, not compared as JSON: a scope from a template-update copy
      // has its keys in another order (#707).
      const scope = slideFilterScopeSchema.safeParse(slide.scope ?? {});
      if (!scope.success) return fail(400, "slide_scope_value_invalid");
      validateSlideFilterScope(filters, scope.data);
    }
    // A slide scoped to a linked product: connection widgets follow it
    // through the product's app of their connection (#777).
    const productApps = await dashboardProductApps(
      tx,
      workspaceId,
      mappedModelIds(filters),
      inputs,
      { only: scopeProducts(slides.map((slide) => slideScopeOf(slide))) },
    );
    for (const { widget, scope, slideIndex, widgetIndex } of slides.flatMap(
      (slide, slideIndex) =>
        slide.widgets.map((widget, widgetIndex) => ({
          widget,
          scope: slideScopeOf(slide),
          slideIndex,
          widgetIndex,
        })),
    )) {
      if (widget.type === "measure") {
        const binding = measureWidgetBindingSchema.parse(widget.modelBinding);
        // A format override names one of the widget's measures (#959): one
        // for a measure it does not show is dropped, and stored so.
        const options = shownFormats(
          measureWidgetOptionsSchema.parse(widget.options),
          binding,
        );
        widget.options = options;
        const previous = widget.id ? storedWidgets.get(widget.id) : undefined;
        const unchanged =
          previous?.type === "measure" &&
          JSON.stringify(
            measureWidgetBindingSchema.safeParse(previous.modelBinding).data,
          ) === JSON.stringify(binding) &&
          // Both sides as stored now: an override an earlier save kept for
          // a measure the widget no longer shows makes no change.
          JSON.stringify(shownFormatsOf(previous.options, binding)) ===
            JSON.stringify(options) &&
          storedScopes.get(previous.id) === JSON.stringify(scope) &&
          !changedFilters.some(
            (filter) =>
              !storedFilters.has(filter.id) ||
              !ids.has(filter.id) ||
              binding.interaction?.filterId === filter.id ||
              binding.exclusions.some(
                (exclusion) => exclusion.filterId === filter.id,
              ) ||
              [filter, storedFilters.get(filter.id)!].some(
                (version) =>
                  filterMappingDimensions(version, binding).length > 0,
              ),
          );
        if (!unchanged)
          try {
            // Stored in its one form (#838): "day" on a date is no grain.
            widget.modelBinding = (
              await validateDashboardMeasure(
                tx,
                workspaceId,
                filters,
                binding,
                options,
                scope,
                inputs,
              )
            ).binding;
          } catch (error) {
            // With its saved defaults this comparison has no period: ask the
            // editor for a range filter with a default range. A viewer who
            // later clears that range gets a per-widget state instead.
            if (safeDataError(error) === "model_window_time_range_required")
              return fail(400, "dashboard_measure_window_range_required");
            throw error;
          }
      } else if (widget.type === "items") {
        // A latest-items widget (#810): validated like a measure widget,
        // again whenever its binding, slide scope or a filter of its model
        // changed.
        const binding = itemsWidgetBindingSchema.parse(widget.modelBinding);
        const previous = widget.id ? storedWidgets.get(widget.id) : undefined;
        const unchanged =
          previous?.type === "items" &&
          JSON.stringify(
            itemsWidgetBindingSchema.safeParse(previous.modelBinding).data,
          ) === JSON.stringify(binding) &&
          storedScopes.get(previous.id) === JSON.stringify(scope) &&
          !changedFilters.some(
            (filter) =>
              !storedFilters.has(filter.id) ||
              !ids.has(filter.id) ||
              binding.exclusions.some(
                (exclusion) => exclusion.filterId === filter.id,
              ) ||
              [filter, storedFilters.get(filter.id)!].some(
                (version) =>
                  filterMappingDimensions(version, binding).length > 0,
              ),
          );
        if (!unchanged)
          await validateDashboardItems(
            tx,
            workspaceId,
            filters,
            binding,
            scope,
          );
      } else if (widget.type === "state") {
        // A state widget (#875): validated like a latest-items widget,
        // again whenever its binding, slide scope or a filter of its model
        // changed.
        const binding = stateWidgetBindingSchema.parse(widget.modelBinding);
        const previous = widget.id ? storedWidgets.get(widget.id) : undefined;
        const unchanged =
          previous?.type === "state" &&
          JSON.stringify(
            stateWidgetBindingSchema.safeParse(previous.modelBinding).data,
          ) === JSON.stringify(binding) &&
          storedScopes.get(previous.id) === JSON.stringify(scope) &&
          !changedFilters.some(
            (filter) =>
              !storedFilters.has(filter.id) ||
              !ids.has(filter.id) ||
              binding.exclusions.some(
                (exclusion) => exclusion.filterId === filter.id,
              ) ||
              [filter, storedFilters.get(filter.id)!].some(
                (version) =>
                  filterMappingDimensions(version, binding).length > 0,
              ),
          );
        if (!unchanged)
          await validateDashboardState(
            tx,
            workspaceId,
            filters,
            binding,
            scope,
          );
      } else if (widget.type === "rows") {
        // A rows widget (#948): validated like a state widget, again
        // whenever its binding, slide scope or a filter of its source
        // changed; a table source is stored with its field types.
        const binding = rowsWidgetBindingSchema.parse(widget.modelBinding);
        const previous = widget.id ? storedWidgets.get(widget.id) : undefined;
        // R1's `allowPersonal` as stored is no confirmation (#948 review):
        // the save that drops it is a change of the binding, checked like
        // one, so it says which fields to confirm (#1022).
        const legacy =
          previous?.modelBinding !== null &&
          typeof previous?.modelBinding === "object" &&
          "allowPersonal" in previous.modelBinding;
        const unchanged =
          previous?.type === "rows" &&
          !legacy &&
          JSON.stringify(
            storedRowsWidgetBindingSchema.safeParse(previous.modelBinding).data,
          ) === JSON.stringify(binding) &&
          storedScopes.get(previous.id) === JSON.stringify(scope) &&
          !changedFilters.some(
            (filter) =>
              !storedFilters.has(filter.id) ||
              !ids.has(filter.id) ||
              binding.exclusions.some(
                (exclusion) => exclusion.filterId === filter.id,
              ) ||
              [filter, storedFilters.get(filter.id)!].some(
                (version) =>
                  filterMappingDimensions(version, binding.source).length > 0,
              ),
          );
        if (!unchanged)
          try {
            widget.modelBinding = await validateDashboardRows(
              tx,
              workspaceId,
              filters,
              binding,
              scope,
              inputs,
            );
          } catch (error) {
            // Which widget, and what to confirm (#948 review).
            if (error instanceof RowsPersonalFieldError)
              return {
                ok: false,
                status: 400,
                error: error.code,
                details: {
                  ...(widget.id ? { widgetId: widget.id } : {}),
                  slideIndex,
                  widgetIndex,
                  ...error.details(),
                },
              };
            throw error;
          }
      } else if (dataWidgetCost(widget.type) > 0) {
        const exclusions = widget.filterExclusions ?? [];
        if (
          new Set(exclusions.map((exclusion) => exclusion.filterId)).size !==
            exclusions.length ||
          exclusions.some((exclusion) => !ids.has(exclusion.filterId))
        )
          return fail(400, "dashboard_filter_exclusion_invalid");
        // A filter the slide scopes to the widget's own app needs no
        // exclusion: the widget follows it through its resource (#707).
        const scoped =
          followsSlideScopeResource(widget.type) && widget.connectionId
            ? slideScopeResource(
                scope,
                widget.connectionId,
                exclusions,
                widget.dimensions[RESOURCE_DIMENSION],
                productApps,
              )
            : { follows: [], conflict: false };
        if (scoped.conflict) return fail(400, "slide_scope_resource_conflict");
        for (const filter of filters) {
          if (
            filter.fixedValue ||
            (!scoped.follows.includes(filter.id) &&
              !exclusions.some(
                (exclusion) =>
                  exclusion.filterId === filter.id && exclusion.reason.trim(),
              ))
          )
            return fail(400, "dashboard_filter_not_applicable");
        }
      }
    }
    return ok(null);
  } catch (error) {
    rethrowWorkspaceGone(error);
    return fail(400, safeDataError(error));
  }
}

/**
 * Whether the dashboard is archived and a store-template update can swap
 * back to it (its original or copy, 11E): kept as it is, read-only, so
 * the rollback restores what was there. Duplicating it stays allowed.
 */
async function isRollbackTarget(
  tx: Transaction,
  workspaceId: string,
  dashboardId: string,
): Promise<boolean> {
  // Locked first: a concurrent swap archiving or unarchiving it goes
  // before or after this save or delete, never in between.
  const [row] = await tx.execute(
    sql`select archived_at from dashboards
        where workspace_id = ${workspaceId} and id = ${dashboardId} for update`,
  );
  if (!row?.archived_at) return false;
  // Only entries that can still swap back to it: not superseded, and the
  // original while its copy is swapped in, or the copy after a swap back.
  const rows = await tx.execute(
    sql`select 1 from data_template_updates u,
          jsonb_array_elements(u.dashboards) entry
        where u.workspace_id = ${workspaceId}
          and coalesce(entry ->> 'superseded', 'false') <> 'true'
          and ((entry ->> 'originalId' = ${dashboardId}
                and entry ->> 'swappedAt' is not null
                and entry ->> 'swappedBackAt' is null)
            or (entry ->> 'copyId' = ${dashboardId}
                and entry ->> 'swappedBackAt' is not null))
        limit 1`,
  );
  return rows.length > 0;
}

/** A stored widget as the input to write it again (duplicate, copies). */
function widgetInputOf(widget: DashboardWidgetRow): WidgetInput {
  return {
    type: widget.type,
    modelId: widget.modelId,
    // A rows widget as stored: R1's `allowPersonal` is ignored (#948
    // review), so a template update does not trip over it.
    modelBinding: (widget.type === "rows"
      ? (storedRowsWidgetBindingSchema.safeParse(widget.modelBinding).data ??
        widget.modelBinding)
      : widget.modelBinding) as
      | import("@netrics/domain").MeasureWidgetBinding
      | import("@netrics/domain").ItemsWidgetBinding
      | import("@netrics/domain").StateWidgetBinding
      | import("@netrics/domain").RowsWidgetBinding
      | null,
    filterExclusions:
      widget.filterExclusions as import("@netrics/domain").DashboardFilterExclusion[],
    x: widget.x,
    y: widget.y,
    w: widget.w,
    h: widget.h,
    title: widget.title,
    connectionId: widget.connectionId,
    metricKey: widget.metricKey,
    aggregation: widget.aggregation,
    period: widget.period,
    dimensions: dimensionsOf(widget),
    displayCurrency: widget.displayCurrency,
    text: widget.text,
    imageId: widget.imageId,
    goalId: widget.goalId,
    options: widget.options as Record<string, unknown>,
    denominator: denominatorInputOf(widget),
  };
}

/**
 * A widget in comparison form (normalizeDashboard's value, real ids) as a
 * request widget, to validate it like a Studio save does.
 */
function requestWidgetOf(value: unknown): unknown {
  const v = value as Record<string, unknown>;
  const type = String(v.type);
  return {
    type,
    x: v.x,
    y: v.y,
    w: v.w,
    h: v.h,
    title: v.title ?? null,
    filterExclusions: v.filterExclusions ?? [],
    options: v.options ?? {},
    ...(type === "measure" ||
    type === "items" ||
    type === "state" ||
    type === "rows"
      ? { binding: v.binding }
      : {}),
    ...(type === "compare"
      ? {
          measure: v.binding ?? null,
          denominator: {
            connectionId: v.denominatorConnectionId,
            metricKey: v.denominatorMetricKey,
            aggregation: v.denominatorAggregation,
            dimensions: v.denominatorDimensions ?? {},
          },
        }
      : {}),
    connectionId: v.connectionId,
    metricKey: v.metricKey,
    aggregation: v.aggregation,
    period: v.period,
    dimensions: v.dimensions ?? {},
    displayCurrency: v.displayCurrency ?? null,
    text: v.text,
    imageId: v.imageId ?? null,
    goalId: v.goalId ?? null,
  };
}

/**
 * The widgets of one slide of an updated copy do not fit together (out of
 * the grid, too small, overlapping): the template's widgets meet the
 * customer's layout. Names the slide and the widgets the update placed.
 */
export class DashboardCopyUnfit extends Error {
  constructor(
    readonly problem: string,
    readonly widgetKeys: string[],
  ) {
    super(problem);
  }
}

/**
 * The updated copy of a store-template dashboard (template updates, 11E),
 * unassigned from screens. Starts from the source dashboard as duplicate
 * does (project unless archived, theme, primary format, slides, the
 * customer's widgets and custom layouts), then applies `merged`: settings,
 * filters and slides take its values and order; a widget it leaves as it
 * is stays as stored with its custom layouts; a changed or added widget is
 * validated like a Studio save and placed automatically in custom layouts;
 * a widget it leaves out is not copied. Bindings are validated against the
 * published models. `widgetKeys` are the source's (widget or slide id →
 * template key); the result's are the copy's.
 */
export async function createUpdatedDashboardCopy(
  tx: Transaction,
  actor: Actor,
  input: {
    sourceId: string;
    name: string;
    merged: NormalizedDashboard; // merged items, refs unsymbolized
    widgetKeys: Record<string, string>;
  },
  /** The deployment's policy and clock: product scopes (#777). */
  inputs: ProductScopeInputs,
): Promise<
  Result<{ dashboard: DashboardView; widgetKeys: Record<string, string> }>
> {
  const { workspaceId } = actor;
  const source = await findDashboard(tx, workspaceId, input.sourceId);
  if (!source) return fail(404, NOT_FOUND);
  const { merged } = input;
  const keyOf = (id: string) => input.widgetKeys[id] ?? `custom:${id}`;
  // The source in comparison form with real ids, to tell what changed.
  const current = normalizeDashboard(source, input.widgetKeys, new Map());
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  const sourceSlides = new Map(source.slides.map((s) => [keyOf(s.id), s]));
  const sourceWidgets = new Map(
    source.slides.flatMap((slide) =>
      slide.widgets.map((widget) => [keyOf(widget.id), widget] as const),
    ),
  );
  const settings = merged.settings as Record<string, unknown>;
  const primary = String(
    settings.primaryFormat ?? source.primaryFormat,
  ) as ScreenFormat;
  const sameFormat = primary === source.primaryFormat;

  const slideKeys = [...Object.keys(merged.slides)];
  for (const { slide } of Object.values(merged.widgets))
    if (!slideKeys.includes(slide)) slideKeys.push(slide);
  const sources = statusSourcesOf(tx, workspaceId, source);
  const slides: SlideInput[] = [];
  /** Per slide: the fresh id of each widget, to know which is which. */
  const written: { slideKey: string; widgetKeys: string[] }[] = [];
  for (const slideKey of slideKeys) {
    const value = (merged.slides[slideKey] ?? {}) as Record<string, unknown>;
    const stored = sourceSlides.get(slideKey) ?? null;
    const widgets: WidgetInput[] = [];
    const keys: string[] = [];
    const placed: string[] = [];
    for (const [widgetKey, entry] of Object.entries(merged.widgets)) {
      if (entry.slide !== slideKey) continue;
      const row = sourceWidgets.get(widgetKey);
      const before = current.widgets[widgetKey];
      if (
        row &&
        before &&
        before.slide === slideKey &&
        same(before.value, entry.value)
      ) {
        // As stored, keeping its id until the layouts are resolved.
        widgets.push({ ...widgetInputOf(row), id: row.id });
      } else {
        const parsed = dashboardWidgetInputSchema.safeParse(
          requestWidgetOf(entry.value),
        );
        if (!parsed.success) return fail(400, "invalid_widget");
        const checked = await validateWidget(
          tx,
          workspaceId,
          parsed.data,
          sources,
        );
        if (!checked.ok) return checked;
        widgets.push({ ...checked.value, id: null });
        placed.push(widgetKey);
      }
      keys.push(widgetKey);
    }
    const problem = slideLayoutProblem(
      widgets.map((widget) => ({
        ...widget,
        type: widget.type as WidgetType,
      })),
      primary,
    );
    if (problem) throw new DashboardCopyUnfit(problem, placed);
    const layouts = resolveSlideLayouts({
      widgets,
      requested: undefined,
      stored: sameFormat ? stored : null,
      primary,
    });
    if (!layouts.ok) return layouts;
    slides.push({
      id: randomUUID(),
      name: (value.name as string | undefined) ?? null,
      durationSeconds: (value.durationSeconds as number | undefined) ?? null,
      enabled: (value.enabled as boolean | undefined) ?? true,
      backgroundImageId:
        (value.backgroundImageId as string | undefined) ?? null,
      backgroundDim: (value.backgroundDim as number | undefined) ?? 0,
      // The slide's own logo and scope (#707), checked with the images and
      // the bindings below.
      logoImageId: (value.logoImageId as string | undefined) ?? null,
      scope: (value.scope as Record<string, unknown> | undefined) ?? {},
      widgets: widgets.map((widget) => ({ ...widget, id: randomUUID() })),
      layouts: layouts.value,
    });
    written.push({ slideKey, widgetKeys: keys });
  }
  if (slides.length === 0) slides.push({ ...EMPTY_SLIDE, id: randomUUID() });
  // The Studio's limit on data widgets (a compare counts twice).
  if (
    slides
      .flatMap((slide) => slide.widgets)
      .reduce((sum, widget) => sum + dataWidgetCost(widget.type), 0) >
    STUDIO_LIMITS.dataWidgets
  )
    return fail(400, "too_many_data_widgets");

  const filters: unknown[] = [];
  for (const [id, filter] of Object.entries(merged.filters)) {
    if (id === "app.fixedValue") continue;
    const fixed = id === "app" ? merged.filters["app.fixedValue"] : undefined;
    filters.push(
      fixed === undefined
        ? filter
        : { ...(filter as object), fixedValue: fixed },
    );
  }
  const dataFilters = dashboardDataFiltersSchema.safeParse(filters);
  if (!dataFilters.success)
    return fail(400, "dashboard_filter_mapping_invalid");
  const bindings = await validateDataBindings(
    tx,
    workspaceId,
    slides,
    dataFilters.data,
    null,
    inputs,
  );
  if (!bindings.ok) return bindings;
  const themeId = (settings.themeId as string | undefined) ?? null;
  const logoImageId = (settings.logoImageId as string | undefined) ?? null;
  if (!(await checkImages(tx, workspaceId, logoImageId, slides)))
    return fail(400, "image_not_found");
  // Like duplicate: a copy of an archived project's dashboard starts
  // unassigned (#572).
  const projectId =
    source.projectId && (await checkProject(tx, workspaceId, source.projectId))
      ? source.projectId
      : null;
  const copy = await insertDashboard(
    tx,
    workspaceId,
    {
      name: input.name.slice(0, 100),
      projectId,
      settings: {
        dataFilters: dataFilters.data,
        showHeader:
          (settings.showHeader as boolean | undefined) ??
          DEFAULT_DASHBOARD_SETTINGS.showHeader,
        autoAdvance:
          (settings.autoAdvance as boolean | undefined) ??
          DEFAULT_DASHBOARD_SETTINGS.autoAdvance,
        defaultSlideSeconds:
          (settings.defaultSlideSeconds as number | undefined) ??
          DEFAULT_DASHBOARD_SETTINGS.defaultSlideSeconds,
        transition:
          (settings.transition as string | undefined) ??
          DEFAULT_DASHBOARD_SETTINGS.transition,
        themeId,
        themeBuiltin: themeId
          ? null
          : ((settings.themeBuiltin as string | undefined) ??
            DEFAULT_THEME_KEY),
        accentColor: (settings.accentColor as string | undefined) ?? null,
        logoImageId,
      },
      primaryFormat: primary,
      slides,
    },
    { ids: true },
  );
  const copyKeys: Record<string, string> = {};
  slides.forEach((slide, index) => {
    const { slideKey, widgetKeys } = written[index] ?? {
      slideKey: "",
      widgetKeys: [],
    };
    if (slideKey.startsWith("slide:")) copyKeys[slide.id!] = slideKey;
    slide.widgets.forEach((widget, at) => {
      const widgetKey = widgetKeys[at]!;
      if (widgetKey.startsWith("widget:")) copyKeys[widget.id!] = widgetKey;
    });
  });
  return ok({
    dashboard: await presentDashboard(
      tx,
      workspaceId,
      copy,
      actor.locale,
      inputs,
    ),
    widgetKeys: copyKeys,
  });
}

function counts(dashboard: Dashboard) {
  return {
    tileCount: metricWidgets(dashboard.slides, { enabledOnly: false }).length,
    slideCount: dashboard.slides.length,
    widgetCount: dashboard.slides.reduce(
      (sum, slide) => sum + slide.widgets.length,
      0,
    ),
  };
}

export function createDashboardService(deps: {
  db: Pick<Database, "transaction">;
  /** The deployment's data policy (NETRICS_DATA_POLICY). */
  policy?: ProductScopeInputs["policy"];
  now?: ProductScopeInputs["now"];
}) {
  // What product scopes resolve with (#777), as the Studio's route and
  // the device payload resolve them.
  const inputs: ProductScopeInputs = { policy: deps.policy, now: deps.now };
  /**
   * `within`: a transaction of the caller's that the work joins (as a
   * savepoint) instead of a transaction of its own (the demo content,
   * #1397).
   */
  const inWorkspace = <T>(
    actor: Actor,
    run: (tx: Transaction) => Promise<T>,
    within?: Transaction,
  ) =>
    withWorkspace(
      within ?? deps.db,
      { workspaceId: actor.workspaceId, userId: actor.callerId },
      run,
    );

  /**
   * A dashboard write. An image it uses may be deleted by a concurrent
   * request after checkImages; the deferred image keys then refuse the
   * commit (23503), which is answered like a missing image (#217).
   */
  const writeInWorkspace = async (
    actor: Actor,
    run: (tx: Transaction) => Promise<Result<DashboardView>>,
    within?: Transaction,
  ): Promise<Result<DashboardView>> => {
    try {
      return await inWorkspace(actor, run, within);
    } catch (error) {
      if (isImageReferenceError(error)) {
        return fail<DashboardView>(400, "image_not_found");
      }
      // A model deleted while the save ran (#671): its widgets cannot be
      // kept; the next save reads the model as gone.
      if (isReferenceError(error, ["dashboard_widgets_model_fk"])) {
        return fail<DashboardView>(409, "dashboard_model_deleted");
      }
      throw error;
    }
  };

  return {
    list(actor: Actor, filter: ProjectFilter & { archived?: "include" } = {}) {
      return inWorkspace(actor, async (tx) =>
        presentSummaries(
          tx,
          actor.workspaceId,
          await listDashboards(tx, actor.workspaceId, filter),
        ),
      );
    },

    get(actor: Actor, dashboardId: string) {
      return inWorkspace(actor, async (tx) => {
        const dashboard = await findDashboard(
          tx,
          actor.workspaceId,
          dashboardId,
        );
        return dashboard
          ? ok(
              await presentDashboard(
                tx,
                actor.workspaceId,
                dashboard,
                actor.locale,
                inputs,
              ),
            )
          : fail<DashboardView>(404, NOT_FOUND);
      });
    },

    /** `within`: a transaction of the caller's to join (see inWorkspace). */
    create(actor: Actor, body: CreateDashboardRequest, within?: Transaction) {
      const write = (
        run: (tx: Transaction) => Promise<Result<DashboardView>>,
      ) => writeInWorkspace(actor, run, within);
      return write(async (tx) => {
        if (!(await checkProject(tx, actor.workspaceId, body.projectId))) {
          return fail<DashboardView>(404, "project_not_found");
        }
        const primary = (body.primaryFormat ?? "16x9") as ScreenFormat;
        if (body.tiles && primary !== "16x9") {
          // Tiles are laid out on the 16x9 grid (legacyLayout).
          return fail<DashboardView>(400, "tiles_primary_format");
        }
        const slides = body.slides
          ? await validateSlides(tx, actor.workspaceId, body.slides, primary)
          : body.tiles
            ? await tilesToSlides(tx, actor.workspaceId, body.tiles)
            : ok([EMPTY_SLIDE]);
        if (!slides.ok) {
          return slides;
        }
        const bindings = await validateDataBindings(
          tx,
          actor.workspaceId,
          slides.value,
          body.settings?.dataFilters ?? [],
          null,
          inputs,
        );
        if (!bindings.ok) return bindings;
        const { rest, theme: themeRequest } = splitSettings(body.settings);
        const theme = await chooseTheme(
          tx,
          actor.workspaceId,
          themeRequest,
          null,
        );
        if (!theme.ok) {
          return theme;
        }
        if (
          !(await checkImages(
            tx,
            actor.workspaceId,
            body.settings?.logoImageId,
            slides.value,
          ))
        ) {
          return fail<DashboardView>(400, "image_not_found");
        }
        const dashboard = await insertDashboard(tx, actor.workspaceId, {
          name: body.name,
          projectId: body.projectId ?? null,
          settings: {
            ...DEFAULT_DASHBOARD_SETTINGS,
            ...rest,
            ...theme.value,
          },
          primaryFormat: primary,
          slides: slides.value.length > 0 ? slides.value : [EMPTY_SLIDE],
        });
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "dashboard.created",
          target: dashboard.id,
          metadata: { name: dashboard.name },
        });
        return ok(
          await presentDashboard(
            tx,
            actor.workspaceId,
            dashboard,
            actor.locale,
            inputs,
          ),
        );
      });
    },

    replace(actor: Actor, dashboardId: string, body: ReplaceDashboardRequest) {
      return writeInWorkspace(actor, async (tx) => {
        const current = await findDashboard(tx, actor.workspaceId, dashboardId);
        if (!current) {
          return fail<DashboardView>(404, NOT_FOUND);
        }
        if (await isRollbackTarget(tx, actor.workspaceId, dashboardId)) {
          return fail<DashboardView>(409, "dashboard_archived");
        }
        if (
          !(await checkProject(
            tx,
            actor.workspaceId,
            body.projectId,
            current.projectId,
          ))
        ) {
          return fail<DashboardView>(404, "project_not_found");
        }
        const primary = current.primaryFormat as ScreenFormat;
        let slides: Result<SlideInput[]>;
        if (body.tiles) {
          // Legacy save: only over a tile dashboard, so a stale tab of the
          // tile editor cannot flatten a studio dashboard (ADR 0015).
          if (current.version !== body.version) {
            return fail<DashboardView>(409, "version_conflict");
          }
          if (
            primary !== "16x9" ||
            body.primaryFormat !== undefined ||
            !isTileDashboard(current.slides)
          ) {
            return fail<DashboardView>(409, "studio_dashboard");
          }
          slides = await tilesToSlides(
            tx,
            actor.workspaceId,
            body.tiles,
            current.slides.map((slide) => slide.id),
          );
        } else {
          slides = await validateSlides(
            tx,
            actor.workspaceId,
            body.slides ?? [],
            primary,
            current,
          );
          // A new primary format re-bases the slides (ADR 0017 section 4).
          const target = body.primaryFormat as ScreenFormat | undefined;
          if (slides.ok && target !== undefined && target !== primary) {
            slides = rebaseSlides(slides.value, primary, target);
          }
        }
        if (!slides.ok) {
          return slides;
        }
        const bindings = await validateDataBindings(
          tx,
          actor.workspaceId,
          slides.value,
          body.settings?.dataFilters ??
            dashboardDataFiltersSchema.parse(current.dataFilters),
          current,
          inputs,
        );
        if (!bindings.ok) return bindings;
        const { rest, theme: themeRequest } = splitSettings(body.settings);
        let themeSettings: Partial<ThemeSettings> = {};
        if (Object.values(themeRequest).some((value) => value !== undefined)) {
          const theme = await chooseTheme(
            tx,
            actor.workspaceId,
            themeRequest,
            current,
          );
          if (!theme.ok) {
            return theme;
          }
          themeSettings = theme.value;
        }
        if (
          !(await checkImages(
            tx,
            actor.workspaceId,
            body.settings?.logoImageId,
            slides.value,
          ))
        ) {
          return fail<DashboardView>(400, "image_not_found");
        }
        const result = await replaceDashboard(
          tx,
          actor.workspaceId,
          dashboardId,
          body.version,
          {
            name: body.name,
            projectId: body.projectId,
            ...(body.settings
              ? { settings: { ...rest, ...themeSettings } }
              : {}),
            ...(body.primaryFormat
              ? { primaryFormat: body.primaryFormat }
              : {}),
            slides: slides.value.length > 0 ? slides.value : [EMPTY_SLIDE],
          },
        );
        if (result.status === "not_found") {
          return fail<DashboardView>(404, NOT_FOUND);
        }
        if (result.status === "version_conflict") {
          return fail<DashboardView>(409, "version_conflict");
        }
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "dashboard.updated",
          target: dashboardId,
          metadata: {
            name: result.dashboard.name,
            version: result.dashboard.version,
            ...counts(result.dashboard),
            ...(result.dashboard.primaryFormat !== primary
              ? {
                  primaryFormat: {
                    from: primary,
                    to: result.dashboard.primaryFormat,
                  },
                }
              : {}),
          },
        });
        return ok(
          await presentDashboard(
            tx,
            actor.workspaceId,
            result.dashboard,
            actor.locale,
            inputs,
          ),
        );
      });
    },

    duplicate(
      actor: Actor,
      dashboardId: string,
      body: DuplicateDashboardRequest,
    ) {
      return writeInWorkspace(actor, async (tx) => {
        // Table bindings and mappings name preparations without a foreign
        // key (#947): the copy holds off a preparation delete before it
        // reads them, and refuses those a delete has already removed.
        await lockPreparationsForTables(tx);
        const source = await findDashboard(tx, actor.workspaceId, dashboardId);
        if (!source) {
          return fail<DashboardView>(404, NOT_FOUND);
        }
        if (
          !(await tablePreparationsExist(
            tx,
            actor.workspaceId,
            source.slides,
            source.dataFilters,
          ))
        )
          return fail<DashboardView>(409, "dashboard_table_deleted");
        const name = body.name ?? `${source.name} (copy)`.slice(0, 100);
        // A copy of an archived project's dashboard starts unassigned, so it
        // shows up in navigation (#572).
        const projectId =
          source.projectId &&
          (await checkProject(tx, actor.workspaceId, source.projectId))
            ? source.projectId
            : null;
        const copy = await insertDashboard(tx, actor.workspaceId, {
          name,
          projectId,
          settings: settingsOf(source),
          primaryFormat: source.primaryFormat,
          slides: source.slides.map((slide) => ({
            name: slide.name,
            durationSeconds: slide.durationSeconds,
            enabled: slide.enabled,
            backgroundImageId: slide.backgroundImageId,
            backgroundDim: slide.backgroundDim,
            logoImageId: slide.logoImageId,
            scope: slideScopeOf(slide),
            widgets: slide.widgets.map(widgetInputOf),
            layouts: copyLayouts(slide),
          })),
        });
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "dashboard.duplicated",
          target: copy.id,
          metadata: { name, sourceId: dashboardId },
        });
        return ok(
          await presentDashboard(
            tx,
            actor.workspaceId,
            copy,
            actor.locale,
            inputs,
          ),
        );
      });
    },

    remove(actor: Actor, dashboardId: string) {
      return inWorkspace(actor, async (tx) => {
        const existing = await findDashboard(
          tx,
          actor.workspaceId,
          dashboardId,
        );
        if (!existing) {
          return fail<null>(404, NOT_FOUND);
        }
        if (await isRollbackTarget(tx, actor.workspaceId, dashboardId)) {
          return fail<null>(409, "dashboard_archived");
        }
        await deleteDashboard(tx, actor.workspaceId, dashboardId);
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "dashboard.deleted",
          target: dashboardId,
          metadata: { name: existing.name },
        });
        return ok(null);
      });
    },
  };
}

/**
 * A measure widget's options with only the format overrides of measures it
 * shows (#959): positional table values and model measures alike.
 */
function shownFormats<
  O extends { formats?: Record<string, unknown> | undefined },
>(options: O, binding: MeasureWidgetBinding): O {
  if (!options.formats) return options;
  const shown = new Set(measureQueryBinding(binding).measureIds);
  const { formats, ...rest } = options;
  const kept = Object.entries(formats).filter(([id]) => shown.has(id));
  return {
    ...rest,
    ...(kept.length ? { formats: Object.fromEntries(kept) } : {}),
  } as O;
}

/** Stored options as `shownFormats` keeps them; undefined when invalid. */
function shownFormatsOf(stored: unknown, binding: MeasureWidgetBinding) {
  const parsed = measureWidgetOptionsSchema.safeParse(stored);
  return parsed.success ? shownFormats(parsed.data, binding) : undefined;
}
