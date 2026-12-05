"use client";
import { DashboardDataProvider } from "@/components/studio/dashboard-data-provider";
import { usePublishedModels } from "@/lib/use-published-models";
import { boundTableRefs, useBindableTables } from "@/lib/use-bindable-tables";
import {
  documentFilterTables,
  findTable,
  tableCatalogModel,
} from "@/lib/studio-tables";
import {
  boundMetricKeys,
  pickableMetrics,
  referencedModelIds,
} from "@/lib/project-pickers";
import { pickerQuery, projectScope } from "@/lib/project-scope";
import { SharedFilterEditor } from "./shared-filters";
import { useConfirmation } from "@/components/confirm-dialog";
import { DashboardFilters } from "@/components/studio/shared-filters";
import { pinnedTableVersions } from "@/lib/dashboard-data-api";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  Dashboard,
  DashboardWidget,
  Device,
  Goal,
  ImageContentType,
  WorkspaceImage,
  WorkspaceMetric,
} from "@netrics/contracts";
import {
  isDataWidgetType,
  measureSampleSuffix,
  sourcesLabel,
  type ScreenFormat,
  measureQueryBinding,
} from "@netrics/domain";

import {
  ApiError,
  apiErrorMessage,
  createDashboard,
  deleteImage,
  loadDashboard,
  saveDashboard,
  uploadImage,
} from "@/lib/api";
import {
  copyName,
  createStudioReducer,
  documentProblems,
  formulaDraftKey,
  pendingFormulaDrafts,
  personalConfirmationApplies,
  initialStudioState,
  isDirty,
  primaryOf,
  selectedSlide,
  selectedWidget,
  toCopyRequest,
  toReplaceRequest,
} from "@/lib/studio-document";
import {
  refusedRowsWidget,
  rememberRowsAttribution,
  rowsRefusalConsent,
} from "@/lib/studio-rows";
import { PendingEditsContext, pendingEdits } from "@/lib/studio-pending";
import { personalQuestion } from "./rows-fields";
import { dataWidgetLabel } from "@/components/studio/metric-widget";
import { gaugeLabel } from "@/lib/studio-gauge";
import type { SlideLayouts } from "@/lib/screen-view";
import { customLayoutOf, rebaseBlockers } from "@/lib/studio-layouts";
import {
  deviceOf,
  draftFormatWarnings,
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
import {
  metricKeyOf,
  referencedImageIds,
  toStudioImage,
  type DataWidget,
  type StudioConnection,
  type StudioEnv,
} from "@/lib/studio-widgets";

import { AddWidgetMenu } from "./add-widget-menu";
import { AssignTvs } from "./assign-tvs";
import { CustomFormatEditor, MakePrimaryButton } from "./custom-format";
import {
  WidgetClipboardBar,
  useUnreadableLabels,
  useWidgetClipboard,
} from "./canvas-extras";
import { EditorCanvas, type CanvasOutline } from "./editor-canvas";
import { useDraftProductApps } from "./use-draft-product-apps";
import { FormatAttention, formatRatio } from "./format-attention";
import {
  FormatOverview,
  FormatPreview,
  draftSlidePages,
  type PreviewContext,
} from "./format-preview";
import { FormatSwitcher, useTargetName } from "./format-switcher";
import { useResourceIcons, type PickableImage } from "./image-picker";
import {
  DashboardSettingsPanel,
  WidgetPanel,
  type StudioThemes,
} from "./inspector";
import { PlayMode } from "./play-mode";
import { SlideRail } from "./slide-rail";
import { SlideSettings } from "./slide-settings";
import {
  CanvasHead,
  LiveIndicator,
  StatusLine,
  StoreUpdateNote,
} from "./studio-status";
import { useLeaveGuard } from "./use-leave-guard";
import {
  reviewConnectionIds,
  type FormatPlacement,
  type StudioCurrency,
} from "./widget-panel";
import { reportInvalidFormat } from "@/components/data/format-editor";
import { useLocale, useT } from "@/lib/i18n/client";
import { builtinThemeName } from "@/lib/theme-name";
import { randomUuid } from "@/lib/uuid";

const reducer = createStudioReducer(randomUuid);

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The Studio (ADR 0015, section 9; #223): slide rail, canvas and inspector
 * around one draft of the dashboard. Nothing reaches the TVs until Save,
 * which sends the whole document with its version; a conflict offers the
 * saved version or a copy. The canvas (#224) and the widget inspector
 * (#225) plug into this shell through the same reducer.
 */
export function StudioEditor({
  workspaceId,
  dashboard,
  timeZone,
  metrics,
  connections,
  themes,
  images: initialImages,
  projects,
  activeProjectId = null,
  devices: initialDevices,
  dashboardNames,
  currency,
  goals: initialGoals = [],
  canCreateGoals = false,
  canPublishData = false,
  storeUpdate = null,
}: {
  workspaceId: string;
  dashboard: Dashboard;
  timeZone: string;
  metrics: WorkspaceMetric[];
  connections: Record<string, StudioConnection>;
  themes: StudioThemes;
  images: WorkspaceImage[];
  /** The workspace's projects, archived ones included (#573). */
  projects: Array<{ id: string; name: string; archivedAt: string | null }>;
  /** The user's active project: pickers offer its items (#573). */
  activeProjectId?: string | null;
  /** Active TVs, or null when the role cannot assign them. */
  devices: Device[] | null;
  /** Every dashboard of the workspace by id (what TVs show now). */
  dashboardNames: Record<string, string>;
  /** Display currency and convertible currencies for amounts (#191). */
  currency?: StudioCurrency;
  /** The workspace's goals with their progress (goal widgets, #339). */
  goals?: Goal[];
  /** Whether the inspector's "New goal…" may create one. */
  canCreateGoals?: boolean;
  /** Whether a compare widget may be saved as a measure (data:publish). */
  canPublishData?: boolean;
  /** A store-template update concerning this dashboard (11E), and its page. */
  storeUpdate?: {
    kind: "available" | "copy" | "archived" | "archivedCopy";
    href: string;
  } | null;
}) {
  const locale = useLocale();
  const dataText = useT("data.dashboard");
  const scope = useMemo(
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
  const rowsText = useT("data.dashboard.rows");
  const formatsT = useT("studio.formats");
  const targetName = useTargetName();
  const common = useT("common");
  const router = useRouter();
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
  const [images, setImages] = useState(initialImages);
  const [goals, setGoals] = useState(initialGoals);
  const onGoalCreated = useCallback(
    (goal: Goal) =>
      setGoals((list) =>
        [...list.filter((entry) => entry.id !== goal.id), goal].sort((a, b) =>
          a.name.localeCompare(b.name, locale),
        ),
      ),
    [locale],
  );
  const [devices, setDevices] = useState(initialDevices);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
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
  const confirmation = useConfirmation();
  // Checks and questions whose answer changes the draft (#1022): saving,
  // saving a copy, discarding and loading the saved version wait for them.
  const [pending] = useState(pendingEdits);
  // The draft as it is now, for answers that come after a request.
  const latestDraft = useRef(state.draft);
  useEffect(() => {
    latestDraft.current = state.draft;
  });
  // The "still being checked" note, shown while something is pending and
  // gone when nothing is left, beside any other error (#1022).
  const [pendingNote, setPendingNote] = useState(false);
  const pendingCount = useSyncExternalStore(
    pending.subscribe,
    () => pending.count,
    () => 0,
  );
  const showPendingNote = pendingNote && pendingCount > 0;
  useEffect(() => {
    if (pendingNote && pendingCount === 0) setPendingNote(false);
  }, [pendingNote, pendingCount]);
  const editsPending = useCallback(() => {
    if (pending.count === 0) return false;
    setPendingNote(true);
    return true;
  }, [pending]);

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

  const onUploadImage = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        const { image } = await uploadImage(workspaceId, {
          name: file.name,
          type: file.type as ImageContentType,
          body: file,
        });
        setImages((current) => [image, ...current]);
        dispatch({
          type: "announce",
          text: t("imageUploaded", { name: image.name }),
        });
        return image.id;
      } catch (cause) {
        setError(apiErrorMessage(cause, locale));
        return null;
      }
    },
    [workspaceId, locale, t],
  );

  // "Use app icon" in the pickers (#226): an icon the server stored joins
  // the editor's images like an upload.
  const onIconImage = useCallback(
    (image: WorkspaceImage) => {
      setImages((current) => [
        image,
        ...current.filter((entry) => entry.id !== image.id),
      ]);
      dispatch({
        type: "announce",
        text: t("iconAdded", { name: image.name }),
      });
    },
    [t],
  );
  useResourceIcons(workspaceId, onIconImage);

  const imagesInUse = useMemo(
    () => new Set(referencedImageIds(draft)),
    [draft],
  );
  const onDeleteImage = useCallback(
    async (imageId: string): Promise<string | null> => {
      try {
        await deleteImage(workspaceId, imageId);
        setImages((current) => current.filter((image) => image.id !== imageId));
        dispatch({ type: "announce", text: t("imageDeleted") });
        return null;
      } catch (cause) {
        return apiErrorMessage(cause, locale);
      }
    },
    [workspaceId, locale, t],
  );

  /**
   * A save or a copy refused for a rows widget's personal fields (#948
   * review), for either request (#1022): the widget the server refused is
   * shown and what to confirm asked; confirmed, the fields join its
   * binding as it is now, and the next save goes through. False when the
   * refusal is another one, or names no widget of `sent`, the draft the
   * request was made from.
   */
  const onPersonalRefusal = useCallback(
    async (cause: unknown, sent: typeof state.draft): Promise<boolean> => {
      if (
        !(cause instanceof ApiError) ||
        cause.code !== "rows_personal_field_unconfirmed"
      )
        return false;
      const refused = refusedRowsWidget(sent.slides, cause.details);
      if (!refused) return false;
      const { widget, server, slideId } = refused;
      // Its slide first, then the widget, then the question.
      if (slideId) dispatch({ type: "selectSlide", slideId });
      dispatch({ type: "selectWidget", widgetId: widget.id });
      // A pinned version is told by the refusal, not by the latest
      // output's classification (#1022).
      const consent = rowsRefusalConsent(
        widget,
        tableCatalog.tables,
        catalog.models,
        server,
      );
      // What the server refused: field ids are not qualified by their
      // table, so the answer counts only while the widget still shows
      // this source and these columns (#1022).
      const refusal = {
        source: widget.binding.source,
        columns: widget.binding.columns.map((column) => column.id),
      };
      if (
        !consent.confirm ||
        !(await confirmation.ask(personalQuestion(consent.confirm, locale))) ||
        !personalConfirmationApplies(latestDraft.current, widget.id, refusal)
      )
        return false;
      rememberRowsAttribution(
        widget.id,
        widget.binding.columns,
        consent.fields,
        server,
      );
      // Only what this question confirmed.
      const before = new Set(widget.binding.personalFields ?? []);
      dispatch({
        type: "confirmPersonalFields",
        widgetId: widget.id,
        fields: consent.personalFields.filter((id) => !before.has(id)),
        refused: refusal,
      });
      setError(rowsText("personalSaveAgain"));
      return true;
    },
    [tableCatalog.tables, catalog.models, confirmation, locale, rowsText],
  );

  /**
   * Saves the draft; with `rebaseTo`, also makes that format the primary
   * (ADR 0017 section 4), which the server refuses with 409
   * format_has_overflow or format_has_hidden_widgets.
   */
  const save = useCallback(
    async (rebaseTo?: ScreenFormat) => {
      if (saving) return;
      // A check of a rows widget's columns still running: its answer would
      // land on the draft the save replaces (#1022).
      if (editsPending()) return;
      // A partial currency code is no format yet (review of #1019).
      if (reportInvalidFormat(document)) return;
      if (
        pendingFormulaDrafts(formulaDrafts, state.draft.slides).some(() => true)
      ) {
        setError(dataText("applyBeforeSave"));
        return;
      }
      if (problems.length > 0) {
        setShowProblems(true);
        setError(t("fixProblems"));
        return;
      }
      setSaving(true);
      setError(null);
      setConflict(false);
      const sent = state.draft;
      // The draft waits for the answer: the server's copy (its ids, the
      // field types it recorded, a re-based primary) replaces it, and no
      // edit made meanwhile is lost to it (#1022).
      dispatch({ type: "freeze", frozen: true });
      try {
        const { dashboard: saved } = await saveDashboard(
          workspaceId,
          state.dashboardId,
          toReplaceRequest(state, rebaseTo ? { primaryFormat: rebaseTo } : {}),
        );
        dispatch({ type: "saved", dashboard: saved });
        setSavedSlides(saved.slides);
        setShowProblems(false);
        if (rebaseTo && saved.primaryFormat === rebaseTo) {
          dispatch({
            type: "announce",
            text: formatsT("primaryChanged", { ratio: formatRatio(rebaseTo) }),
          });
        }
      } catch (cause) {
        // Refused: the draft is the user's again, and the answer to a
        // question may change it.
        dispatch({ type: "freeze", frozen: false });
        if (cause instanceof ApiError && cause.code === "version_conflict") {
          setConflict(true);
        } else if (!(await onPersonalRefusal(cause, sent))) {
          setError(apiErrorMessage(cause, locale));
        }
      } finally {
        dispatch({ type: "freeze", frozen: false });
        setSaving(false);
      }
    },
    [
      formulaDrafts,
      dataText,
      saving,
      editsPending,
      problems,
      workspaceId,
      state,
      locale,
      t,
      formatsT,
      onPersonalRefusal,
    ],
  );

  async function reloadSaved() {
    if (editsPending()) return;
    setSaving(true);
    try {
      const { dashboard: current } = await loadDashboard(
        workspaceId,
        state.dashboardId,
      );
      dispatch({ type: "reload", dashboard: current });
      setFormulaDrafts({});
      setSavedSlides(current.slides);
      setConflict(false);
      setError(null);
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setSaving(false);
    }
  }

  async function saveAsCopy() {
    if (saving || editsPending()) return;
    if (pendingFormulaIds.length) {
      setError(dataText("applyBeforeSave"));
      return;
    }
    setSaving(true);
    setError(null);
    const sent = draft;
    // As for a save: the copy is made of the draft as sent (#1022).
    dispatch({ type: "freeze", frozen: true });
    try {
      const { dashboard: copy } = await createDashboard(
        workspaceId,
        toCopyRequest(sent, copyName(sent.name, locale)),
      );
      router.push(`/workspaces/${workspaceId}/dashboards/${copy.id}/studio`);
    } catch (cause) {
      dispatch({ type: "freeze", frozen: false });
      // The copy is checked like a save: a rows widget's personal fields
      // are asked for here too (#1022).
      if (!(await onPersonalRefusal(cause, sent)))
        setError(apiErrorMessage(cause, locale));
      setSaving(false);
    }
  }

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

  // Checks whose answer changes the draft count as pending edits (#1022).
  const editor = (
    <DashboardDataProvider
      workspaceId={workspaceId}
      slides={draft.slides}
      filters={draft.settings.dataFilters ?? []}
      values={filterValues}
    >
      <div className="studio">
        <header className="studio-toolbar">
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
                onClick={async () => {
                  if (editsPending()) return;
                  const confirmed = await confirmation.ask({
                    title: t("discardConfirm"),
                    confirm: t("discard"),
                    cancel: common("cancel"),
                    destructive: true,
                  });
                  if (confirmed) {
                    dispatch({ type: "discard" });
                    setFormulaDrafts({});
                    setError(null);
                    setShowProblems(false);
                    // This button is disabled now: the focus goes to the
                    // heading instead of being lost.
                    setTimeout(() => heading.current?.focus(), 0);
                  }
                }}
                disabled={!dirty || saving}
              >
                {t("discard")}
              </button>
            </div>
            <button type="button" onClick={() => setPlaying(true)}>
              ▶ {t("play")}
            </button>
            {activeDevices ? (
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
                onClick={async () => {
                  const confirmed =
                    !dirty ||
                    (await confirmation.ask({
                      title: t("loadTheirsConfirm"),
                      text: t("loadTheirsConfirmText"),
                      confirm: t("loadTheirs"),
                      cancel: common("cancel"),
                      destructive: true,
                    }));
                  if (confirmed) void reloadSaved();
                }}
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
          <section className="studio-stage" aria-label={t("stage")}>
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
          <aside className="studio-inspector" aria-label={t("inspector")}>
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
                currency={currency}
                connections={connections}
                {...(slide?.scope ? { slideScope: slide.scope } : {})}
                productApps={products.apps}
                dispatch={dispatch}
                onUploadImage={onUploadImage}
                onDeleteImage={onDeleteImage}
                goals={goals}
                canCreateGoals={canCreateGoals}
                onGoalCreated={onGoalCreated}
                canPublishData={canPublishData}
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
        {activeDevices ? (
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
                (current ?? []).map(
                  (device) =>
                    updated.find((other) => other.id === device.id) ?? device,
                ),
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
      {editor}
    </PendingEditsContext.Provider>
  );
}
