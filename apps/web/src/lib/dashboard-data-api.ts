import {
  compareMeasureReadingsResponseSchema,
  dashboardDimensionValuesResponseSchema,
  publishedModelCatalogSchema,
  dashboardDataResponseSchema,
  dashboardProductAppsResponseSchema,
  type ItemsWidgetOptions,
  type RowsWidgetOptions,
  type StateWidgetOptions,
  type MetricPeriod,
  type ProjectFilterQuery,
} from "@netrics/contracts";
import type {
  CompareFormat,
  CompareMeasureBinding,
  DashboardDataFilter,
  DashboardFilterMapping,
  DashboardFilterValue,
  ItemsWidgetBinding,
  MeasureWidgetBinding,
  RowsWidgetBinding,
  SlideFilterScope,
  StateWidgetBinding,
} from "@netrics/domain";
import { tableRefKey } from "@netrics/domain";
import { browserSend } from "./api";
import { projectQueryString } from "./project-scope";
/** Published models for bindings; all, or those of a project scope (#573). */
export const loadPublishedModels = (
  workspaceId: string,
  query?: ProjectFilterQuery,
) =>
  browserSend(
    publishedModelCatalogSchema,
    "GET",
    `/v1/workspaces/${workspaceId}/dashboards/published-models${projectQueryString(query)}`,
  );
/**
 * A saved dashboard's widget data with the viewer's filter choices: what
 * viewers read, under `data:query` (#947 review). Unsaved widgets go
 * through `previewDashboardMeasures`, which a table binding needs
 * `data:preview` for.
 */
export const loadSavedDashboardData = (
  workspaceId: string,
  dashboardId: string,
  values: Record<string, DashboardFilterValue>,
) =>
  browserSend(
    dashboardDataResponseSchema,
    "POST",
    `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}/data`,
    { values },
  );
export const previewDashboardMeasures = (
  workspaceId: string,
  filters: DashboardDataFilter[],
  values: Record<string, DashboardFilterValue>,
  widgets: Array<{
    id: string;
    binding: MeasureWidgetBinding;
    options: { view: "value" | "table" | "bar" | "line"; limit: number };
    /** The widget's slide's scope (#707). */
    scope?: SlideFilterScope;
  }>,
  /** Latest-items widgets (#810). */
  items: Array<{
    id: string;
    binding: ItemsWidgetBinding;
    options: ItemsWidgetOptions;
    scope?: SlideFilterScope;
  }> = [],
  /** State widgets (#875). */
  states: Array<{
    id: string;
    binding: StateWidgetBinding;
    options: StateWidgetOptions;
    scope?: SlideFilterScope;
  }> = [],
  /** Rows widgets (#948). */
  rows: Array<{
    id: string;
    binding: RowsWidgetBinding;
    options: RowsWidgetOptions;
    scope?: SlideFilterScope;
  }> = [],
) =>
  browserSend(
    dashboardDataResponseSchema,
    "POST",
    `/v1/workspaces/${workspaceId}/dashboards/data/preview`,
    {
      filters,
      values,
      widgets,
      ...(items.length ? { items } : {}),
      ...(states.length ? { states } : {}),
      ...(rows.length ? { rows } : {}),
    },
  );

/**
 * The linked products of the models a draft's shared filters map to, with
 * their member apps (#777): what a save validates connection widgets on a
 * product slide against.
 */
export const loadProductApps = (workspaceId: string, modelIds: string[]) =>
  browserSend(
    dashboardProductAppsResponseSchema,
    "POST",
    `/v1/workspaces/${workspaceId}/dashboards/product-apps`,
    { modelIds },
  );

/**
 * A saved compare widget bound to published measures (#1015): what the
 * dashboard page and the signed-in TV mode read, for every role.
 */
export const readSavedCompareMeasure = (
  workspaceId: string,
  dashboardId: string,
  widgetId: string,
) =>
  browserSend(
    compareMeasureReadingsResponseSchema,
    "GET",
    `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}/widgets/${widgetId}/compare`,
  );

/**
 * Compare widgets bound to published measures (#507), saved or not: the
 * Studio's (`data:preview`, #1015).
 */
export const readCompareMeasures = (
  workspaceId: string,
  widgets: Array<{
    id: string;
    period: MetricPeriod;
    measure: CompareMeasureBinding;
    format: CompareFormat;
  }>,
) =>
  browserSend(
    compareMeasureReadingsResponseSchema,
    "POST",
    `/v1/workspaces/${workspaceId}/dashboards/data/compare`,
    { widgets },
  );

/**
 * A shared filter's choices: a saved dashboard's filter, only what its
 * widgets show under their saved scopes (`from.dashboardId`; what viewers
 * may read, #1007), else through one of its mappings, a model's dimension
 * or a table's field (#947; editors: `data:preview`).
 */
export const loadDimensionValues = (
  workspaceId: string,
  mapping: DashboardFilterMapping,
  search: string,
  offset = 0,
  /** Where the values come from (#947 review, #1007). */
  from?: FilterValuesFrom,
) =>
  from?.dashboardId !== undefined
    ? browserSend(
        dashboardDimensionValuesResponseSchema,
        "POST",
        `/v1/workspaces/${workspaceId}/dashboards/${from.dashboardId}/filters/${encodeURIComponent(from.filterId)}/values`,
        { search, offset, limit: 100 },
      )
    : "modelId" in mapping
      ? browserSend(
          dashboardDimensionValuesResponseSchema,
          "POST",
          `/v1/workspaces/${workspaceId}/dashboards/models/${mapping.modelId}/dimensions/${mapping.dimensionId}/values`,
          { search, offset, limit: 100 },
        )
      : browserSend(
          dashboardDimensionValuesResponseSchema,
          "POST",
          `/v1/workspaces/${workspaceId}/dashboards/tables/values`,
          {
            table: {
              ref: mapping.table,
              ...(from?.versions?.[tableRefKey(mapping.table)] !== undefined
                ? { version: from.versions[tableRefKey(mapping.table)] }
                : {}),
            },
            fieldId: mapping.fieldId,
            search,
            offset,
            limit: 100,
          },
        );

/**
 * Where a shared filter's values are read (#947 review, #1007): a saved
 * dashboard's filter (`dashboardId`; viewers may), else the model or table
 * itself (editors), a table at the version a widget of the document pins
 * (`versions`, by table ref).
 */
export interface FilterValuesFrom {
  dashboardId?: string;
  filterId: string;
  versions?: Readonly<Record<string, number>>;
}
/** The preparation versions the document's table-bound widgets pin, by ref. */
export function pinnedTableVersions(
  slides: readonly { widgets: readonly unknown[] }[],
): Record<string, number> {
  const versions: Record<string, number> = {};
  for (const widget of slides.flatMap((slide) => slide.widgets)) {
    const binding = (widget as { type?: string; binding?: unknown }).binding;
    if (
      (widget as { type?: string }).type !== "measure" ||
      !binding ||
      typeof binding !== "object" ||
      !("table" in binding)
    )
      continue;
    const { ref, version } = (
      binding as { table: { ref: string; version?: number } }
    ).table;
    // By one spelling of the ref, as lookups read it (#947 review).
    const key = tableRefKey(ref);
    if (version !== undefined && !Object.hasOwn(versions, key))
      versions[key] = version;
  }
  return versions;
}
