"use client";
import { useMemo } from "react";

import type {
  DashboardWidget,
  PublishedModelCatalog,
  WorkspaceMetric,
} from "@netrics/contracts";
import {
  isDataWidgetType,
  measureQueryBinding,
  measureSampleSuffix,
  sourcesLabel,
  type DashboardFilterValue,
  type FormatWarningItem,
  type Locale,
  type ProductApps,
  type ScreenFormat,
} from "@netrics/domain";

import { dataWidgetLabel } from "@/components/studio/metric-widget";
import type { SlideLayouts } from "@/lib/screen-view";
import type { StudioDocument } from "@/lib/studio-document";
import { draftFormatWarnings } from "@/lib/studio-formats";
import { gaugeLabel } from "@/lib/studio-gauge";
import {
  findTable,
  tableCatalogModel,
  type BindableTable,
} from "@/lib/studio-tables";
import type { ResolvedTheme } from "@/lib/studio-theme";
import {
  metricKeyOf,
  type DataWidget,
  type StudioConnection,
  type StudioEnv,
  type StudioImages,
} from "@/lib/studio-widgets";

import type { PreviewContext } from "../stage/format-preview";

/**
 * What the canvas environment reads: the draft and its theme, and the
 * catalogs the Studio holds, by the names `StudioEditor` gives them.
 */
export type CanvasEnvironmentInput = {
  workspaceId: string;
  draft: StudioDocument;
  primaryFormat: ScreenFormat;
  theme: ResolvedTheme;
  timeZone: string;
  locale: Locale;
  filterValues: Record<string, DashboardFilterValue>;
  catalogs: {
    /** Metrics by `${connectionId}|${metricKey}`. */
    metricsById: ReadonlyMap<string, WorkspaceMetric>;
    connections: Record<string, StudioConnection>;
    studioImages: StudioImages;
    /** The draft filters' linked products (`useDraftProductApps`). */
    products: { apps: ProductApps };
    /** The published models (`usePublishedModels`). */
    catalog: { models: readonly PublishedModelCatalog["models"][number][] };
    /** The bindable tables (`useBindableTables`). */
    tableCatalog: { tables: readonly BindableTable[] };
  };
};

/**
 * The environment the Studio's canvas, previews, Play and the format
 * warnings render with: the widgets' environment, the draft's layouts, its
 * readability warnings per slide (ADR 0017 section 6) and the previews'
 * context. Moved unchanged out of `StudioEditor` (web UI redesign, stage 5,
 * Task 1), with the memo dependencies it had there.
 */
export function useCanvasEnvironment(input: CanvasEnvironmentInput): {
  env: StudioEnv;
  draftLayouts: ReadonlyMap<string, SlideLayouts>;
  draftWarnings: Map<string, FormatWarningItem[]>;
  previewContext: PreviewContext;
} {
  const {
    workspaceId,
    draft,
    primaryFormat,
    theme,
    timeZone,
    locale,
    filterValues,
    catalogs: {
      metricsById,
      connections,
      studioImages,
      products,
      catalog,
      tableCatalog,
    },
  } = input;
  const env: StudioEnv = useMemo(
    () => ({
      workspaceId,
      dataFilters: draft.settings.dataFilters ?? [],
      filterValues,
      timeZone,
      fontScale: theme.tokens.fontScale,
      showHeader: draft.settings.showHeader,
      metrics: metricsById,
      connections,
      images: studioImages,
      productApps: products.apps,
    }),
    [
      workspaceId,
      timeZone,
      theme.tokens.fontScale,
      draft.settings.showHeader,
      draft.settings.dataFilters,
      products.apps,
      filterValues,
      metricsById,
      connections,
      studioImages,
    ],
  );
  // The draft's custom layouts (ADR 0017 section 4, #284): Play, the
  // previews and the warnings complete them against the draft's widgets.
  const draftLayouts: ReadonlyMap<string, SlideLayouts> = useMemo(
    () => new Map(draft.slides.map((entry) => [entry.id, entry.layouts ?? []])),
    [draft.slides],
  );

  // Readability per format of the draft (ADR 0017 section 6), as the
  // server computes it on save, so the switcher shows unsaved changes.
  const logoImage = draft.settings.logoImageId
    ? studioImages.get(draft.settings.logoImageId)
    : undefined;
  const draftWarnings = useMemo(() => {
    const context = {
      primaryFormat,
      fontScale: theme.tokens.fontScale,
      showHeader: draft.settings.showHeader,
      dashboardName: draft.name.trim(),
      logoAspect:
        logoImage && logoImage.width > 0 && logoImage.height > 0
          ? logoImage.width / logoImage.height
          : null,
      logoAspectOf: (imageId: string) => {
        const image = studioImages.get(imageId);
        return image && image.width > 0 && image.height > 0
          ? image.width / image.height
          : null;
      },
      timeZone,
      locale,
      labelOf: (entry: DashboardWidget) =>
        entry.type === "gauge"
          ? gaugeLabel(entry, locale)
          : isDataWidgetType(entry.type)
            ? dataWidgetLabel(
                entry as DataWidget,
                metricsById.get(metricKeyOf(entry as DataWidget)),
              )
            : entry.type === "status"
              ? (entry.title ?? sourcesLabel(locale))
              : null,
      sourceCount: Object.keys(connections).length,
      columnsOf: (entry: DashboardWidget) => {
        if (entry.type !== "measure") return null;
        // A table-bound widget (#947) reads its table as a model.
        const binding = measureQueryBinding(entry.binding);
        const table =
          "table" in entry.binding
            ? findTable(tableCatalog.tables, entry.binding.table.ref)
            : undefined;
        const model =
          "modelId" in binding
            ? catalog.models.find(
                (candidate) => candidate.modelId === binding.modelId,
              )
            : table && "values" in entry.binding
              ? tableCatalogModel(table, entry.binding)
              : undefined;
        if (!model) return null;
        const names = new Map(
          [...model.dimensions, ...model.measures].map((field) => [
            field.id,
            field.name,
          ]),
        );
        return [...binding.groupBy, ...binding.measureIds].map(
          (id) => entry.options.labels?.[id] ?? names.get(id) ?? id,
        );
      },
      valueSuffixOf: (entry: DashboardWidget) => {
        if (entry.type !== "measure") return "";
        const binding = measureQueryBinding(entry.binding);
        const unit = catalog.models
          .find(
            (candidate) =>
              "modelId" in binding && candidate.modelId === binding.modelId,
          )
          ?.measures.find(
            (measure) => measure.id === binding.measureIds[0],
          )?.unit;
        return measureSampleSuffix(unit, locale);
      },
    };
    return new Map(
      draft.slides.map((entry) => [
        entry.id,
        draftFormatWarnings(
          { ...entry, layouts: draftLayouts.get(entry.id) ?? null },
          context,
        ),
      ]),
    );
  }, [
    draft,
    primaryFormat,
    theme.tokens.fontScale,
    logoImage,
    metricsById,
    draftLayouts,
    timeZone,
    connections,
    locale,
    catalog.models,
    tableCatalog.tables,
  ]);
  const previewContext: PreviewContext = useMemo(
    () => ({
      document: draft,
      primaryFormat,
      layouts: draftLayouts,
      tokens: theme.tokens,
      env,
    }),
    [draft, primaryFormat, draftLayouts, theme.tokens, env],
  );
  return { env, draftLayouts, draftWarnings, previewContext };
}
