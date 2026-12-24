"use client";

import { useCallback, useMemo } from "react";

import type { Locale } from "@netrics/domain";

import type { PendingEdits } from "@/lib/studio-pending";

import type { StudioLoad } from "../studio-editor";
import type { StudioContextValue } from "./studio-context";
import type { StudioModel } from "./use-studio-model";

/** What `StudioContext` adds beyond the load and the model (Task 8). */
type StudioView = Pick<
  StudioContextValue,
  | "incoming"
  | "setIncoming"
  | "inspectorTab"
  | "setInspectorTab"
  | "sheet"
  | "setSheet"
  | "unfinished"
>;

/**
 * The value of `StudioContext` (spec "Architecture"): the ids, rights,
 * dispatch, the catalogs with their load errors and retries, the pending
 * edits' tracker and the editor's view state; a new value only when one
 * of its parts changes, so a region that reads it re-renders with what it
 * reads.
 */
export function useStudioContextValue({
  load,
  dashboardId,
  locale,
  model,
  pending,
  view,
}: {
  load: StudioLoad;
  dashboardId: string;
  locale: Locale;
  model: StudioModel;
  pending: PendingEdits;
  view: StudioView;
}): StudioContextValue {
  const { workspaceId, timeZone, metrics, connections, themes, can } = load;
  const { dispatch, catalog, tableCatalog, products, degradable, images } =
    model;
  const trackEdit = useCallback(
    <T>(work: Promise<T>, isCurrent?: () => boolean): Promise<T> =>
      pending.track(work, isCurrent),
    [pending],
  );
  const { manageDevices, createGoals, publishData } = can;
  const { models, error: modelsError, retry: retryModels } = catalog;
  const { tables, error: tablesError, retry: retryTables } = tableCatalog;
  const { apps: productApps, known: knownProductApps } = products;
  const {
    projects: projectsCatalog,
    devices: devicesCatalog,
    currency: currencyCatalog,
    goals: goalsCatalog,
  } = degradable;
  const storeUpdate = load.storeUpdate;
  const {
    incoming,
    setIncoming,
    inspectorTab,
    setInspectorTab,
    sheet,
    setSheet,
    unfinished,
  } = view;
  return useMemo(
    (): StudioContextValue => ({
      workspaceId,
      dashboardId,
      locale,
      timeZone,
      can: { manageDevices, createGoals, publishData },
      dispatch,
      trackEdit,
      catalogs: {
        metrics,
        connections,
        themes,
        images,
        models: { models, error: modelsError, retry: retryModels },
        tables: { tables, error: tablesError, retry: retryTables },
        productApps: { apps: productApps, known: knownProductApps },
        storeUpdate,
        projects: projectsCatalog,
        devices: devicesCatalog,
        currency: currencyCatalog,
        goals: goalsCatalog,
      },
      incoming,
      setIncoming,
      inspectorTab,
      setInspectorTab,
      sheet,
      setSheet,
      unfinished,
    }),
    [
      workspaceId,
      dashboardId,
      locale,
      timeZone,
      manageDevices,
      createGoals,
      publishData,
      dispatch,
      trackEdit,
      metrics,
      connections,
      themes,
      images,
      models,
      modelsError,
      retryModels,
      tables,
      tablesError,
      retryTables,
      productApps,
      knownProductApps,
      storeUpdate,
      projectsCatalog,
      devicesCatalog,
      currencyCatalog,
      goalsCatalog,
      incoming,
      setIncoming,
      inspectorTab,
      setInspectorTab,
      sheet,
      setSheet,
      unfinished,
    ],
  );
}
