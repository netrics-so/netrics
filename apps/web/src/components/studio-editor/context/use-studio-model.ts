"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

import type { Dashboard, Goal } from "@netrics/contracts";
import type { DashboardFilterValue } from "@netrics/domain";

import {
  boundMetricKeys,
  pickableMetrics,
  referencedModelIds,
} from "@/lib/project-pickers";
import { pickerQuery, projectScope } from "@/lib/project-scope";
import {
  createStudioReducer,
  documentProblems,
  initialStudioState,
  primaryOf,
  selectedSlide,
  selectedWidget,
} from "@/lib/studio-document";
import { documentFilterTables } from "@/lib/studio-tables";
import { resolveDashboardTheme } from "@/lib/studio-theme";
import { toStudioImage } from "@/lib/studio-widgets";
import { boundTableRefs } from "@/lib/use-bindable-tables";
import { useLocale } from "@/lib/i18n/client";
import { randomUuid } from "@/lib/uuid";

import { useStudioImages } from "../shared/use-studio-images";
import { useUnreadableLabels } from "../shared/use-unreadable-labels";
import type { StudioLoad } from "./studio-load";
import type { PickableImage } from "../shared/studio-types";
import { useDraftProductApps } from "./use-draft-product-apps";
import { useCanvasEnvironment } from "./use-canvas-environment";
import { useBindableTables, usePublishedModels } from "./use-source-catalogs";
import { useStudioCatalogs } from "./use-studio-catalogs";

const reducer = createStudioReducer(randomUuid);

/** No goals (yet, or their list failed): one array, so memos hold. */
const NO_GOALS: Goal[] = [];

/**
 * The Studio's draft and everything derived from it: the reducer,
 * the catalogs the pickers read, the problems, the images, the theme, the
 * canvas environment and the screens that show the dashboard. The regions
 * read it from the one `StudioContext` (studio-context.tsx).
 */
export function useStudioModel(
  dashboard: Dashboard,
  load: StudioLoad,
  onError: (message: string | null) => void,
) {
  const {
    workspaceId,
    timeZone,
    metrics,
    connections,
    themes,
    images: initialImages,
    activeProjectId,
    can,
  } = load;
  const locale = useLocale();
  const degradable = useStudioCatalogs({
    workspaceId,
    initial: load.degradable,
    canManageDevices: can.manageDevices,
    displayCurrency: load.displayCurrency,
  });
  const projects = degradable.projects.value;
  const scope = useMemo(
    // null while the projects list is unknown (its read failed).
    () => projectScope(activeProjectId, projects),
    [activeProjectId, projects],
  );
  const [state, dispatch] = useReducer(reducer, dashboard, (initial) =>
    initialStudioState(initial, locale),
  );
  // Pickers offer the active project's and unassigned models and metrics,
  // keeping what the draft binds already (#573).
  const boundModels = useMemo(
    () => referencedModelIds(state.draft),
    [state.draft],
  );
  const catalog = usePublishedModels(workspaceId, {
    query: pickerQuery(scope),
    keep: boundModels,
  });
  // Whether the catalog lists a model's measure now: a held text of a
  // field drawn only for a listed measure (a measure's currency box) is
  // live only while it is, as the inspector draws it, so Save never waits
  // on a box no link can reach. Read at the time of asking.
  const latestModels = useRef(catalog.models);
  useEffect(() => {
    latestModels.current = catalog.models;
  });
  const modelLists = useCallback(
    (modelId: string, measureId: string) =>
      latestModels.current.some(
        (model) =>
          model.modelId === modelId &&
          model.measures.some((measure) => measure.id === measureId),
      ),
    [],
  );
  // Tables a measure widget binds directly (#947), kept like models.
  const boundTables = useMemo(
    () => boundTableRefs(state.draft.slides),
    [state.draft.slides],
  );
  const tableCatalog = useBindableTables(workspaceId, {
    query: pickerQuery(scope),
    keep: boundTables,
  });
  // Bound tables and those a saved filter mapping names, so an orphaned
  // mapping can be removed (#947 review).
  const documentTables = useMemo(
    () =>
      documentFilterTables(
        tableCatalog.tables,
        boundTables,
        state.draft.settings.dataFilters ?? [],
      ),
    [tableCatalog.tables, boundTables, state.draft.settings.dataFilters],
  );
  const pickerMetrics = useMemo(
    () =>
      pickableMetrics(
        metrics,
        (connectionId) => connections[connectionId]?.projectId ?? null,
        scope,
        boundMetricKeys(state.draft),
      ),
    [metrics, connections, scope, state.draft],
  );
  const [filterValues, setFilterValues] = useState<
    Record<string, DashboardFilterValue>
  >({});
  // The format widgets are placed in; a save can re-base it (#284).
  const primaryFormat = primaryOf(state.draft);
  const goals = degradable.goals.value ?? NO_GOALS;
  const { setGoals } = degradable;
  const onGoalCreated = useCallback(
    (goal: Goal) =>
      setGoals((list) =>
        [...(list ?? []).filter((entry) => entry.id !== goal.id), goal].sort(
          (a, b) => a.name.localeCompare(b.name, locale),
        ),
      ),
    [locale, setGoals],
  );
  // The draft as it stands now, for answers that come later: a goal made
  // from a gauge binds it only while that widget is still a gauge, also
  // after an Undo or a redo that raced with the save (#1035 item 3).
  const latestDraft = useRef(state.draft);
  useEffect(() => {
    latestDraft.current = state.draft;
  });
  const isGauge = useCallback(
    (widgetId: string) =>
      latestDraft.current.slides.some((slide) =>
        slide.widgets.some(
          (widget) => widget.id === widgetId && widget.type === "gauge",
        ),
      ),
    [],
  );
  /**
   * A goal saved from a gauge's flyout: it joins the list (or replaces
   * its old copy there); a new one binds `gaugeId` while that is still a
   * gauge (a liveness check apart from the creation, #1035 item 3).
   */
  const onGoalSaved = useCallback(
    (goal: Goal, gaugeId: string | null) => {
      onGoalCreated(goal);
      if (gaugeId !== null && isGauge(gaugeId))
        dispatch({
          type: "updateWidget",
          widgetId: gaugeId,
          patch: { goalId: goal.id, goalName: goal.name },
        });
    },
    [onGoalCreated, isGauge],
  );
  const { draft } = state;
  const slide = selectedSlide(state);
  const slideIndex = Math.max(
    0,
    draft.slides.findIndex((entry) => entry.id === slide?.id),
  );
  const widget = selectedWidget(state);
  // The draft filters' linked products (#777); unknown while they load.
  const products = useDraftProductApps(
    workspaceId,
    draft.settings.dataFilters,
    state.version,
    dashboard.productApps,
  );
  const problems = useMemo(
    () => documentProblems(draft, locale, products.known),
    [draft, locale, products.known],
  );
  const slidesWithProblems = useMemo(
    () => new Set(problems.flatMap((p) => (p.slideId ? [p.slideId] : []))),
    [problems],
  );
  const widgetsWithProblems = useMemo(
    () => new Set(problems.flatMap((p) => (p.widgetId ? [p.widgetId] : []))),
    [problems],
  );
  const { images, onUploadImage, imagesInUse, imagesInHistory, onDeleteImage } =
    useStudioImages({
      workspaceId,
      initialImages,
      draft,
      history: { past: state.past, future: state.future },
      dispatch,
      setError: onError,
    });

  const { settings } = draft;
  const customTheme = settings.themeId
    ? (themes.custom.find((theme) => theme.id === settings.themeId) ?? null)
    : null;
  // Once per change of the settings or the theme, so what holds the theme
  // (the Studio's context, the canvas environment) stays the same.
  const theme = useMemo(
    () => resolveDashboardTheme(settings, customTheme),
    [settings, customTheme],
  );
  const baseTheme = useMemo(
    () =>
      resolveDashboardTheme({ ...settings, accentColor: null }, customTheme),
    [settings, customTheme],
  );

  const studioImages = useMemo(
    () =>
      new Map(
        images.map((image) => [image.id, toStudioImage(workspaceId, image)]),
      ),
    [images, workspaceId],
  );
  const pickable: PickableImage[] = useMemo(
    () =>
      images.map((image) => ({
        ...studioImages.get(image.id)!,
        name: image.name,
      })),
    [images, studioImages],
  );
  const metricsById = useMemo(
    () =>
      new Map(
        metrics.map((metric) => [
          `${metric.connectionId}|${metric.key}`,
          metric,
        ]),
      ),
    [metrics],
  );
  const unreadable = useUnreadableLabels(
    draft,
    metricsById,
    theme.tokens.fontScale,
  );
  const canvas = useCanvasEnvironment({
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
  });
  const devices = degradable.devices.value;
  const activeDevices = useMemo(
    () => devices?.filter((device) => !device.revokedAt) ?? null,
    [devices],
  );
  // The screens that show this dashboard, from the devices the page loads
  // anyway; null when the role cannot see them.
  const { dashboardId } = state;
  const liveScreens = useMemo(
    () =>
      activeDevices
        ?.filter((device) => device.dashboardId === dashboardId)
        .map((device) => device.name) ?? null,
    [activeDevices, dashboardId],
  );

  return {
    load,
    state,
    dispatch,
    degradable,
    projects,
    catalog,
    tableCatalog,
    documentTables,
    pickerMetrics,
    filterValues,
    setFilterValues,
    primaryFormat,
    goals,
    onGoalSaved,
    isGauge,
    modelLists,
    draft,
    slide,
    slideIndex,
    widget,
    products,
    problems,
    slidesWithProblems,
    widgetsWithProblems,
    images,
    onUploadImage,
    imagesInUse,
    imagesInHistory,
    onDeleteImage,
    theme,
    baseTheme,
    pickable,
    unreadable,
    ...canvas,
    activeDevices,
    liveScreens,
  };
}

export type StudioModel = ReturnType<typeof useStudioModel>;
