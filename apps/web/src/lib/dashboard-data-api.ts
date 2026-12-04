import {
  compareMeasureReadingsResponseSchema,
  dashboardDimensionValuesResponseSchema,
  publishedModelCatalogSchema,
  dashboardDataResponseSchema,
  dashboardProductAppsResponseSchema,
  type ItemsWidgetOptions,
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
  SlideFilterScope,
  StateWidgetBinding,
} from "@netrics/domain";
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

/** Compare widgets bound to published measures (#507), saved or not. */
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
 * A shared filter's choices through one of its mappings: a model's
 * dimension, or a table's field (#947).
 */
export const loadDimensionValues = (
  workspaceId: string,
  mapping: DashboardFilterMapping,
  search: string,
  offset = 0,
) =>
  "modelId" in mapping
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
          table: { ref: mapping.table },
          fieldId: mapping.fieldId,
          search,
          offset,
          limit: 100,
        },
      );
