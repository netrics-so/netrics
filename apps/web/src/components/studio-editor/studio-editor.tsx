"use client";
import { DashboardDataProvider } from "@/components/studio/dashboard-data-provider";
import { usePublishedModels } from "@/lib/use-published-models";
import { boundTableRefs, useBindableTables } from "@/lib/use-bindable-tables";
import { documentFilterTables } from "@/lib/studio-tables";
import {
  boundMetricKeys,
  pickableMetrics,
  referencedModelIds,
} from "@/lib/project-pickers";
import { pickerQuery, projectScope } from "@/lib/project-scope";
import { SharedFilterEditor } from "./shared-filters";
import { DashboardFilters } from "@/components/studio/shared-filters";
import { pinnedTableVersions } from "@/lib/dashboard-data-api";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type {
  Dashboard,
  Goal,
  WorkspaceImage,
  WorkspaceMetric,
} from "@netrics/contracts";
import type { ScreenFormat } from "@netrics/domain";
import {
  createStudioReducer,
  documentProblems,
  formulaDraftKey,
  pendingFormulaDrafts,
  initialStudioState,
  isDirty,
  primaryOf,
  selectedSlide,
  selectedWidget,
} from "@/lib/studio-document";
import { PendingEditsContext } from "@/lib/studio-pending";
import { customLayoutOf, rebaseBlockers } from "@/lib/studio-layouts";
import {
  deviceOf,
  formatRatio,
  formatViewReducer,
  initialFormatView,
  isEditableTarget,
  screensByTarget,
  targetStatuses,
  type PreviewDeviceId,
  type PreviewTarget,
} from "@/lib/studio-formats";
import { resolveDashboardTheme } from "@/lib/studio-theme";
import { workspacePath } from "@/lib/app-nav";
import { toStudioImage, type StudioConnection } from "@/lib/studio-widgets";
import { AddWidgetMenu } from "./add-widget-menu";
import { useCanvasEnvironment } from "./context/use-canvas-environment";
import { AssignTvs } from "./assign-tvs";
import { CustomFormatEditor, MakePrimaryButton } from "./custom-format";
import { WidgetClipboardBar } from "./canvas-extras";
import { useUnreadableLabels } from "./stage/use-unreadable-labels";
import { useWidgetClipboard } from "./stage/use-widget-clipboard";
import { EditorCanvas } from "./editor-canvas";
import { useDraftProductApps } from "./use-draft-product-apps";
import { FormatAttention } from "./format-attention";
import {
  FormatOverview,
  FormatPreview,
  draftSlidePages,
} from "./format-preview";
import { FormatSwitcher, useTargetName } from "./format-switcher";
import { DashboardSettingsPanel, WidgetPanel } from "./inspector";
import { PlayMode } from "./play-mode";
import { SlideRail } from "./slide-rail";
import { SlideSettings } from "./slide-settings";
import {
  CanvasHead,
  LiveIndicator,
  StatusLine,
  StoreUpdateNote,
} from "./studio-status";
import { useLeaveGuard } from "@/lib/leave-guard";
import { reviewConnectionIds } from "./widget-panel";
import type {
  CanvasOutline,
  FormatPlacement,
  PickableImage,
  StudioThemes,
} from "./studio-types";
import { useLocale, useT } from "@/lib/i18n/client";
import { builtinThemeName } from "@/lib/theme-name";
import { randomUuid } from "@/lib/uuid";
import { useStudioImages } from "./inspector/use-image-upload";
import { useStudioSave } from "./session/use-studio-save";
import {
  StudioProvider,
  type StudioContextValue,
  type StudioStoreUpdate,
} from "./context/studio-context";
import {
  useStudioCatalogs,
  type StudioDegradableInitial,
} from "./context/use-studio-catalogs";

const reducer = createStudioReducer(randomUuid);

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/** No goals (yet, or their list failed): one array, so memos hold. */
const NO_GOALS: Goal[] = [];

/**
 * What `(editor)/page.tsx` read for the Studio (spec "States", "The page's
 * reads"): the essential lists as values, the degradable ones in
 * `degradable` (null where a read failed), the role's rights.
 */
export type StudioLoad = {
  workspaceId: string;
  timeZone: string;
  /** The user's active project: pickers offer its items (#573). */
  activeProjectId: string | null;
  can: StudioContextValue["can"];
  metrics: WorkspaceMetric[];
  connections: Record<string, StudioConnection>;
  themes: StudioThemes;
  images: WorkspaceImage[];
  /** The workspace's display currency (#191). */
  displayCurrency: string | null;
  degradable: StudioDegradableInitial;
  storeUpdate: StudioStoreUpdate | null;
  /** Every dashboard of the workspace by id (what TVs show now). */
  dashboardNames: Record<string, string>;
};

/**
 * The Studio (ADR 0015, section 9; #223): slide rail, canvas and inspector
 * around one draft of the dashboard. Nothing reaches the TVs until Save,
 * which sends the whole document with its version; a conflict offers the
 * saved version or a copy. The canvas (#224) and the widget inspector
 * (#225) plug into this shell through the same reducer.
 */
export function StudioEditor({
  dashboard,
  load,
}: {
  /** The saved dashboard the draft starts from. */
  dashboard: Dashboard;
  /** What the page read for it (`(editor)/page.tsx`). */
  load: StudioLoad;
}) {
  const {
    workspaceId,
    timeZone,
    metrics,
    connections,
    themes,
    images: initialImages,
    activeProjectId,
    can,
    storeUpdate,
    dashboardNames,
  } = load;
  const locale = useLocale();
  const dataText = useT("data.dashboard");
  const degradable = useStudioCatalogs({
    workspaceId,
    initial: load.degradable,
    canManageDevices: can.manageDevices,
    displayCurrency: load.displayCurrency,
  });
  const projects = degradable.projects.value;
  const scope = useMemo(
    () => projectScope(activeProjectId, projects ?? []),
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
    Record<string, import("@netrics/domain").DashboardFilterValue>
  >({});
  const t = useT("studio.editor");
  const formatsT = useT("studio.formats");
  const targetName = useTargetName();
  const common = useT("common");
  const [formulaDrafts, setFormulaDrafts] = useState<Record<string, string>>(
    {},
  );
  // Readability per format of the saved version (ADR 0017 §6, #280).
  const [savedSlides, setSavedSlides] = useState(dashboard.slides);
  // The format widgets are placed in; a save can re-base it (#284).
  const primaryFormat = primaryOf(state.draft);
  // The format switcher (ADR 0017 section 10, #283): the primary format
  // and formats the slide is arranged by hand in are edited (#284); the
  // others are device-frame previews.
  const [formatView, formatDispatch] = useReducer(
    formatViewReducer,
    primaryFormat,
    initialFormatView,
  );
  const stagePanelId = useId();
  const goals = degradable.goals.value ?? NO_GOALS;
  const { setGoals, setDevices } = degradable;
  const onGoalCreated = useCallback(
    (goal: Goal) =>
      setGoals((list) =>
        [...(list ?? []).filter((entry) => entry.id !== goal.id), goal].sort(
          (a, b) => a.name.localeCompare(b.name, locale),
        ),
      ),
    [locale, setGoals],
  );
  const devices = degradable.devices.value;
  const [playing, setPlaying] = useState(false);
  const [assigning, setAssigning] = useState(false);
  /** The slide waiting for the delete confirmation in the inspector. */
  const [confirmDeleteSlide, setConfirmDeleteSlide] = useState<string | null>(
    null,
  );
  const stopPlaying = useCallback(() => setPlaying(false), []);
  /** A new widget dragged from the add menu over the canvas (#241). */
  const [incoming, setIncoming] = useState<CanvasOutline | null>(null);

  const pendingFormulaIds = pendingFormulaDrafts(
    formulaDrafts,
    state.draft.slides,
  );
  const dirty = isDirty(state) || pendingFormulaIds.length > 0;
  const leaveDialog = useLeaveGuard(dirty);
  const heading = useRef<HTMLHeadingElement>(null);

  const { draft } = state;
  const slide = selectedSlide(state);
  const slideId = slide?.id;
  const slideIndex = Math.max(
    0,
    draft.slides.findIndex((entry) => entry.id === slideId),
  );
  // Another slide starts on its first page.
  useEffect(() => {
    formatDispatch({ type: "slideChanged" });
  }, [slideId]);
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
  const {
    saving,
    error,
    setError,
    conflict,
    showProblems,
    pending,
    showPendingNote,
    confirmation,
    save,
    saveAsCopy,
    loadTheirs,
    discard,
  } = useStudioSave({
    workspaceId,
    state,
    dispatch,
    problems,
    formulaDrafts,
    setFormulaDrafts,
    setSavedSlides,
    catalog,
    tableCatalog,
    dirty,
    heading,
  });
  const { images, onUploadImage, imagesInUse, onDeleteImage } = useStudioImages(
    {
      workspaceId,
      initialImages,
      draft,
      dispatch,
      setError,
    },
  );

  const customTheme = draft.settings.themeId
    ? (themes.custom.find((theme) => theme.id === draft.settings.themeId) ??
      null)
    : null;
  const theme = resolveDashboardTheme(draft.settings, customTheme);
  const baseTheme = resolveDashboardTheme(
    { ...draft.settings, accentColor: null },
    customTheme,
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
  const editing =
    !formatView.overview &&
    isEditableTarget(formatView.target, primaryFormat, slide);
  /** A format other than the primary, arranged by hand for this slide. */
  const customFormat: ScreenFormat | null =
    editing &&
    formatView.target !== primaryFormat &&
    formatView.target !== "scroll"
      ? formatView.target
      : null;
  // The inspector's position line follows the format being edited (#298).
  const formatPlacement = useMemo((): FormatPlacement | undefined => {
    if (!customFormat || !slide || !widget) return undefined;
    const custom = customLayoutOf(slide, primaryFormat, customFormat);
    const placement = custom?.placements.find(
      (entry) => entry.id === widget.id,
    );
    if (!custom || !placement) return undefined;
    return {
      x: placement.x,
      y: placement.y,
      w: placement.w,
      h: placement.h,
      page: placement.page,
      pages: custom.pages,
      hidden: placement.hidden,
      ratio: formatRatio(customFormat),
    };
  }, [customFormat, slide, widget, primaryFormat]);
  // Copy, paste and duplicate add widgets: in the primary format only.
  const widgetClipboard = useWidgetClipboard(
    widget,
    dispatch,
    !playing && editing && customFormat === null,
  );
  const { env, draftLayouts, draftWarnings, previewContext } =
    useCanvasEnvironment({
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

  // Keyboard: Ctrl/Cmd+S saves; Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z undo and
  // redo outside text fields (which keep their own undo).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (playing || !(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        void save();
      } else if (key === "z" && !isTyping(event.target)) {
        event.preventDefault();
        dispatch({ type: event.shiftKey ? "redo" : "undo" });
      } else if (key === "y" && !isTyping(event.target)) {
        event.preventDefault();
        dispatch({ type: "redo" });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playing, save]);

  const dashboardProblems = problems.filter((p) => p.slideId === null);
  const widgetProblems = widget
    ? problems.filter((p) => p.widgetId === widget.id)
    : [];
  const activeDevices = devices?.filter((device) => !device.revokedAt) ?? null;
  // The screens that show this dashboard, from the devices the page loads
  // anyway; null when the role cannot see them.
  const liveScreens =
    activeDevices
      ?.filter((device) => device.dashboardId === state.dashboardId)
      .map((device) => device.name) ?? null;
  const assignedCount = liveScreens?.length ?? 0;
  const blockers = useMemo(
    () =>
      formatView.target === "scroll" || formatView.overview
        ? []
        : rebaseBlockers(draft.slides, primaryFormat, formatView.target),
    [draft.slides, primaryFormat, formatView.target, formatView.overview],
  );
  const makePrimary =
    formatView.target === "scroll" ||
    formatView.target === primaryFormat ? null : (
      <MakePrimaryButton
        key={formatView.target}
        format={formatView.target}
        primaryFormat={primaryFormat}
        document={draft}
        blockers={blockers}
        disabled={saving}
        onMake={() => void save(formatView.target as ScreenFormat)}
        onMoveOverflow={() =>
          dispatch({
            type: "moveOverflowToSlides",
            format: formatView.target as ScreenFormat,
          })
        }
      />
    );
  const statuses = targetStatuses({
    primaryFormat,
    slides: draft.slides.map((entry) => ({
      layouts: draftLayouts.get(entry.id) ?? null,
    })),
    warnings: [...draftWarnings.values()].flat(),
    screens: screensByTarget(activeDevices),
  });
  const currentStatus =
    statuses.find((status) => status.target === formatView.target) ??
    statuses[0]!;

  function announceTarget(target: PreviewTarget, page = 0) {
    const { name, ratio } = targetName(target);
    if (target === "scroll") {
      const device = deviceOf(formatView, target);
      dispatch({
        type: "announce",
        text: formatsT("announceScroll", {
          device: formatsT(`device.${device.id}`),
        }),
      });
      return;
    }
    const pages = slide
      ? draftSlidePages(previewContext, slide.id, target).length
      : 1;
    dispatch({
      type: "announce",
      text: formatsT("announce", { name, ratio, page: page + 1, pages }),
    });
  }

  function selectTarget(target: PreviewTarget) {
    formatDispatch({ type: "select", target });
    announceTarget(target);
  }

  function showWarning(slideId: string, widgetId: string | null) {
    formatDispatch({ type: "select", target: primaryFormat });
    dispatch({ type: "selectSlide", slideId });
    dispatch({ type: "selectWidget", widgetId });
  }

  // What the regions work with (spec "Architecture", StudioContext): a new
  // value only when one of its parts changes, so a region that reads it
  // re-renders with what it reads.
  const trackEdit = useCallback(
    <T,>(work: Promise<T>, isCurrent?: () => boolean): Promise<T> =>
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
  const studio = useMemo(
    (): StudioContextValue => ({
      workspaceId,
      dashboardId: dashboard.id,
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
    }),
    [
      workspaceId,
      dashboard.id,
      locale,
      timeZone,
      manageDevices,
      createGoals,
      publishData,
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
    ],
  );

  // Checks whose answer changes the draft count as pending edits (#1022).
  const editor = (
    <DashboardDataProvider
      workspaceId={workspaceId}
      slides={draft.slides}
      filters={draft.settings.dataFilters ?? []}
      values={filterValues}
    >
      <div className="studio">
        <header className="studio-toolbar" data-testid="studio-bar">
          <div className="studio-title">
            <nav className="studio-breadcrumb" aria-label={t("breadcrumb")}>
              <Link href={workspacePath(workspaceId, "dashboards")}>
                {t("dashboards")}
              </Link>
            </nav>
            <h1 ref={heading} tabIndex={-1}>
              {draft.name.trim() || t("untitled")}
            </h1>
            <span
              className={
                dirty ? "studio-state studio-state--dirty" : "studio-state"
              }
            >
              {saving ? common("saving") : dirty ? t("unsaved") : t("saved")}
            </span>
            {dirty ? null : <FormatAttention slides={savedSlides} />}
          </div>
          <div className="studio-actions">
            {liveScreens ? <LiveIndicator screens={liveScreens} /> : null}
            <div
              className="studio-history"
              role="group"
              aria-label={t("history")}
            >
              <button
                type="button"
                className="icon-button"
                onClick={() => dispatch({ type: "undo" })}
                disabled={state.past.length === 0 || saving}
                aria-keyshortcuts="Control+Z Meta+Z"
                aria-label={t("undo")}
                title={t("undo")}
              >
                ↶
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => dispatch({ type: "redo" })}
                disabled={state.future.length === 0 || saving}
                aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
                aria-label={t("redo")}
                title={t("redo")}
              >
                ↷
              </button>
              <button
                type="button"
                className="studio-discard"
                onClick={() => void discard()}
                disabled={!dirty || saving}
              >
                {t("discard")}
              </button>
            </div>
            <button type="button" onClick={() => setPlaying(true)}>
              ▶ {t("play")}
            </button>
            {can.manageDevices ? (
              <button type="button" onClick={() => setAssigning(true)}>
                {assignedCount > 0
                  ? t("showOnTvsCount", { count: assignedCount })
                  : t("showOnTvs")}
              </button>
            ) : null}
            <button
              type="button"
              className="primary"
              onClick={() => void save()}
              disabled={!dirty || saving}
              aria-keyshortcuts="Control+S Meta+S"
            >
              {saving ? common("saving") : common("save")}
            </button>
          </div>
        </header>

        {storeUpdate ? (
          <StoreUpdateNote kind={storeUpdate.kind} href={storeUpdate.href} />
        ) : null}

        {conflict ? (
          <div className="error studio-banner" role="alert">
            <p>{t("conflict")}</p>
            <div className="actions">
              <button
                type="button"
                onClick={() => void loadTheirs()}
                disabled={saving}
              >
                {t("loadTheirs")}
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => void saveAsCopy()}
                disabled={saving}
              >
                {t("saveCopy")}
              </button>
            </div>
          </div>
        ) : null}
        {showPendingNote ? (
          <div className="error studio-banner" role="alert">
            <p>{t("editsPending")}</p>
          </div>
        ) : null}
        {error ? (
          <div className="error studio-banner" role="alert">
            <p>{error}</p>
            {showProblems && problems.length > 0 ? (
              <ul>
                {problems.map((problem, index) => (
                  <li key={index}>
                    {problem.slideId ? (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => {
                          dispatch({
                            type: "selectSlide",
                            slideId: problem.slideId!,
                          });
                          if (problem.widgetId) {
                            dispatch({
                              type: "selectWidget",
                              widgetId: problem.widgetId,
                            });
                          }
                        }}
                      >
                        {problem.message}
                      </button>
                    ) : (
                      problem.message
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {catalog.error ? (
          <p className="error" role="status">
            {dataText("catalogFailed")}{" "}
            <button type="button" onClick={catalog.retry}>
              {dataText("retry")}
            </button>
          </p>
        ) : null}
        <DashboardFilters
          workspaceId={workspaceId}
          valuesFrom={{ versions: pinnedTableVersions(draft.slides) }}
          filters={draft.settings.dataFilters ?? []}
          values={filterValues}
          onChange={setFilterValues}
        />
        <div className="studio-body" inert={saving}>
          <SlideRail
            slides={draft.slides}
            primaryFormat={primaryFormat}
            selectedSlideId={slide?.id ?? ""}
            tokens={theme.tokens}
            defaultSeconds={draft.settings.defaultSlideSeconds}
            slidesWithProblems={slidesWithProblems}
            unreadableCounts={unreadable.perSlide}
            dispatch={dispatch}
            onRequestDelete={setConfirmDeleteSlide}
          >
            {slide && editing && customFormat === null ? (
              <AddWidgetMenu
                models={catalog.models}
                tables={tableCatalog.tables}
                document={draft}
                slide={slide}
                metrics={pickerMetrics}
                imageIds={images.map((image) => image.id)}
                goals={goals}
                reviewConnectionIds={reviewConnectionIds(connections)}
                dispatch={dispatch}
                showHeader={draft.settings.showHeader}
                primaryFormat={primaryFormat}
                onDragNew={setIncoming}
                workspaceId={workspaceId}
              />
            ) : null}
          </SlideRail>
          <section
            className="studio-stage"
            data-testid="studio-stage"
            aria-label={t("stage")}
          >
            {slide ? (
              <>
                <FormatSwitcher
                  statuses={statuses}
                  selected={formatView.target}
                  overview={formatView.overview}
                  panelId={stagePanelId}
                  onSelect={selectTarget}
                  onOverview={(on) => {
                    formatDispatch({ type: "overview", on });
                    if (on) {
                      dispatch({
                        type: "announce",
                        text: formatsT("announceOverview"),
                      });
                    } else {
                      announceTarget(formatView.target);
                    }
                  }}
                />
                {formatView.overview ? (
                  <FormatOverview
                    context={previewContext}
                    view={formatView}
                    statuses={statuses}
                    slideId={slide.id}
                    panelId={stagePanelId}
                    onOpen={selectTarget}
                  />
                ) : customFormat ? (
                  <CustomFormatEditor
                    slide={slide}
                    format={customFormat}
                    primaryFormat={primaryFormat}
                    page={formatView.page}
                    document={draft}
                    settings={draft.settings}
                    tokens={theme.tokens}
                    env={env}
                    selectedWidgetId={state.selectedWidgetId}
                    widgetsWithProblems={widgetsWithProblems}
                    warnings={draftWarnings}
                    panelId={stagePanelId}
                    dispatch={dispatch}
                    onPage={(page) => {
                      formatDispatch({ type: "page", page });
                      announceTarget(formatView.target, page);
                    }}
                    makePrimary={makePrimary}
                  />
                ) : editing ? (
                  <div
                    id={stagePanelId}
                    role="tabpanel"
                    aria-labelledby={`${stagePanelId}-tab-${formatView.target}`}
                    className="format-editor"
                  >
                    <CanvasHead
                      number={slideIndex + 1}
                      name={slide.name?.trim() || null}
                      format={primaryFormat}
                      hasProblems={slidesWithProblems.has(slide.id)}
                      cutOff={unreadable.perSlide.get(slide.id) ?? 0}
                    />
                    <EditorCanvas
                      slide={slide}
                      dashboardName={draft.name}
                      settings={draft.settings}
                      tokens={theme.tokens}
                      env={env}
                      selectedWidgetId={state.selectedWidgetId}
                      widgetsWithProblems={widgetsWithProblems}
                      dispatch={dispatch}
                      unreadable={unreadable.byWidget}
                      incoming={incoming}
                      primaryFormat={primaryFormat}
                      format={primaryFormat}
                    />
                    <StatusLine
                      themeName={
                        theme.builtin
                          ? builtinThemeName(theme.builtin, locale)
                          : theme.name
                      }
                      accent={theme.tokens.accent}
                      showHeader={draft.settings.showHeader}
                    >
                      <WidgetClipboardBar
                        selected={widget}
                        clipboard={widgetClipboard.clipboard}
                        onCopy={widgetClipboard.copy}
                        onPaste={widgetClipboard.paste}
                        onDuplicate={widgetClipboard.duplicate}
                      />
                    </StatusLine>
                  </div>
                ) : (
                  <FormatPreview
                    context={previewContext}
                    view={formatView}
                    status={currentStatus}
                    slideId={slide.id}
                    warnings={draftWarnings}
                    panelId={stagePanelId}
                    onDevice={(device: PreviewDeviceId) => {
                      formatDispatch({ type: "device", device });
                      if (formatView.target === "scroll") {
                        dispatch({
                          type: "announce",
                          text: formatsT("announceScroll", {
                            device: formatsT(`device.${device}`),
                          }),
                        });
                      }
                    }}
                    onPage={(page) => {
                      formatDispatch({ type: "page", page });
                      announceTarget(formatView.target, page);
                    }}
                    onShowWarning={showWarning}
                    actions={
                      formatView.target === "scroll" ? null : (
                        <>
                          <button
                            type="button"
                            title={formatsT("customizeHelp", {
                              ratio: formatRatio(formatView.target),
                              primary: formatRatio(primaryFormat),
                            })}
                            onClick={() => {
                              dispatch({
                                type: "customizeFormat",
                                slideId: slide.id,
                                format: formatView.target as ScreenFormat,
                              });
                              formatDispatch({ type: "page", page: 0 });
                            }}
                          >
                            {formatsT("customize")}
                          </button>
                          {makePrimary}
                        </>
                      )
                    }
                  />
                )}
              </>
            ) : null}
          </section>
          <aside
            className="studio-inspector"
            data-testid="studio-inspector"
            aria-label={t("inspector")}
          >
            {widget && customFormat ? (
              <p className="help format-scope-note">
                {formatsT("contentEverywhere", {
                  ratio: formatRatio(customFormat),
                })}
              </p>
            ) : null}
            {widget ? (
              <WidgetPanel
                widget={widget}
                filterDraft={formulaDrafts[formulaDraftKey(widget)]}
                onFilterDraftChange={(value) => {
                  if (value === undefined) setError(null);
                  setFormulaDrafts((drafts) => {
                    const next = { ...drafts };
                    // Kept per widget and type: another type's editor
                    // never reads it (#948 review).
                    const key = formulaDraftKey(widget);
                    if (value === undefined) delete next[key];
                    else next[key] = value;
                    return next;
                  });
                }}
                models={catalog.models}
                tables={tableCatalog.tables}
                tablesFailed={tableCatalog.error}
                dataFilters={draft.settings.dataFilters ?? []}
                workspaceId={workspaceId}
                metrics={pickerMetrics}
                images={pickable}
                imagesInUse={imagesInUse}
                problems={widgetProblems}
                timeZone={timeZone}
                fontScale={theme.tokens.fontScale}
                showHeader={draft.settings.showHeader}
                placement={formatPlacement}
                unreadable={unreadable.byWidget.get(widget.id)}
                currency={
                  degradable.currency.value ?? {
                    displayCurrency: load.displayCurrency,
                    convertible: [],
                  }
                }
                connections={connections}
                {...(slide?.scope ? { slideScope: slide.scope } : {})}
                productApps={products.apps}
                dispatch={dispatch}
                onUploadImage={onUploadImage}
                onDeleteImage={onDeleteImage}
                goals={goals}
                canCreateGoals={can.createGoals}
                onGoalCreated={onGoalCreated}
                canPublishData={can.publishData}
                onRefreshModels={catalog.retry}
              />
            ) : (
              <>
                {slide ? (
                  <SlideSettings
                    slides={draft.slides}
                    selectedSlideId={slide.id}
                    defaultSeconds={draft.settings.defaultSlideSeconds}
                    images={pickable}
                    dispatch={dispatch}
                    onUploadImage={onUploadImage}
                    confirmDelete={confirmDeleteSlide}
                    onConfirmDelete={setConfirmDeleteSlide}
                    filters={draft.settings.dataFilters ?? []}
                    workspaceId={workspaceId}
                  />
                ) : null}
                <SharedFilterEditor
                  workspaceId={workspaceId}
                  valuesFrom={{ versions: pinnedTableVersions(draft.slides) }}
                  filters={draft.settings.dataFilters ?? []}
                  models={catalog.models}
                  tables={documentTables}
                  onChange={(dataFilters) => {
                    setFilterValues({});
                    dispatch({
                      type: "updateSettings",
                      patch: { dataFilters },
                    });
                  }}
                />
                <DashboardSettingsPanel
                  document={draft}
                  themes={themes}
                  baseTokens={baseTheme.tokens}
                  projects={projects}
                  images={pickable}
                  problems={dashboardProblems}
                  themesHref={`/workspaces/${workspaceId}/settings/themes`}
                  dispatch={dispatch}
                  onUploadImage={onUploadImage}
                />
              </>
            )}
          </aside>
        </div>

        <div className="visually-hidden" aria-live="polite" aria-atomic="true">
          {state.announcement ? (
            <span key={state.announcement.id}>{state.announcement.text}</span>
          ) : null}
        </div>

        {playing && slide ? (
          <PlayMode
            document={draft}
            tokens={theme.tokens}
            env={env}
            primaryFormat={primaryFormat}
            layouts={draftLayouts}
            startSlideId={slide.id}
            onClose={stopPlaying}
          />
        ) : null}
        {can.manageDevices ? (
          <AssignTvs
            open={assigning}
            workspaceId={workspaceId}
            dashboardId={state.dashboardId}
            dashboardName={state.saved.name}
            devices={activeDevices}
            dashboardNames={new Map(Object.entries(dashboardNames))}
            unsaved={dirty}
            onClose={() => setAssigning(false)}
            onAssigned={(updated) =>
              setDevices((current) =>
                current
                  ? current.map(
                      (device) =>
                        updated.find((other) => other.id === device.id) ??
                        device,
                    )
                  : current,
              )
            }
          />
        ) : null}
        {leaveDialog}
        {confirmation.dialog}
      </div>
    </DashboardDataProvider>
  );
  return (
    <PendingEditsContext.Provider value={pending}>
      <StudioProvider value={studio}>{editor}</StudioProvider>
    </PendingEditsContext.Provider>
  );
}
