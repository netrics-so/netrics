"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type { Dashboard } from "@netrics/contracts";
import type { StageSheet } from "@netrics/ui/components/stage-frame";

import { useLocale } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { isDirty } from "@/lib/studio-document";

import type {
  RevealAt,
  RevealPlace,
  StageHandleSlot,
  StudioCatalogs,
  StudioContextValue,
} from "../context/studio-context";
import type { StudioLoad } from "../context/studio-load";
import { useFormatView } from "../context/use-format-view";
import { setIncoming } from "../context/use-pointer-store";
import { useStudioModel } from "../context/use-studio-model";
import { useWidgetClipboard } from "../context/use-widget-clipboard";
import {
  liveUnfinished,
  unfinishedTexts,
  type InspectorTab,
  type UnfinishedText,
} from "./unfinished-texts";
import { useReviewModeValue } from "./use-review-mode";
import { useStudioSave } from "./use-studio-save";

const noItems: readonly UnfinishedText[] = [];

/**
 * Everything the Studio holds above its two trees (the editor and review
 * mode), so the switch between them keeps it: the draft and what derives
 * from it, the session, the format view, the clipboard and the editor's
 * own switches, as the one `StudioContext` value; which tree shows
 * (`reviewMode`) and where a guarded layer tells it holds the switch
 * (`onLayerDirty`).
 */
export function useStudioValue(dashboard: Dashboard, load: StudioLoad) {
  const locale = useLocale();
  const notify = useNotify();
  // An upload or an image's deletion that failed: a notice, not the banner.
  const onError = useCallback(
    (message: string | null) => {
      if (message) notify({ kind: "error", title: message });
    },
    [notify],
  );
  const model = useStudioModel(dashboard, load, onError);
  const { state, dispatch, catalog, tableCatalog } = model;
  const { workspaceId, timeZone, can, connections, themes, storeUpdate } = load;

  const [unfinished] = useState(unfinishedTexts);
  const items = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  // Two sorted-key strings of the document: once per change of the draft
  // or the saved version, not per render.
  const { draft, saved } = state;
  const draftDirty = useMemo(() => isDirty({ draft, saved }), [draft, saved]);
  const dirty =
    draftDirty || liveUnfinished(items, state.draft.slides).length > 0;
  const heading = useRef<HTMLHeadingElement>(null);
  const session = useStudioSave({
    workspaceId,
    state,
    dispatch,
    problems: model.problems,
    unfinished,
    catalog,
    tableCatalog,
    dirty,
    heading,
  });
  const format = useFormatView(model);
  const [playing, setPlaying] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("slide");
  const [sheet, setSheet] = useState<StageSheet>("peek");
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [addWidgetAsked, setAddWidgetAsked] = useState(0);
  const askAddWidget = useCallback(() => {
    setRailCollapsed(false);
    setAddWidgetAsked((count) => count + 1);
  }, []);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  // One way for every link that leads to a widget, a slide or a field.
  const { formatDispatch } = format;
  const onPrimaryCanvas = format.editing && format.customFormat === null;
  const reveal = useCallback(
    (place: RevealPlace, { slideId, widgetId, tab }: RevealAt) => {
      if (slideId) dispatch({ type: "selectSlide", slideId });
      if (widgetId !== undefined) dispatch({ type: "selectWidget", widgetId });
      if (tab) setInspectorTab(tab);
      setSheet((shown) => (shown === "peek" ? "half" : shown));
      if (place === "rail") setRailCollapsed(false);
      if (place === "inspector") setInspectorCollapsed(false);
      if (place === "canvas" && !onPrimaryCanvas)
        formatDispatch({ type: "select", target: model.primaryFormat });
    },
    [dispatch, formatDispatch, onPrimaryCanvas, model.primaryFormat],
  );
  // A guarded layer with typed work in the tree shown holds the switch.
  const [layerDirty, setLayerDirty] = useState(false);
  // Review mode lays nothing out: no widget is copied or pasted there.
  const reviewMode = useReviewModeValue(layerDirty);
  const review = reviewMode === true;
  // Copy, paste and duplicate add widgets: in the primary format only.
  const clipboard = useWidgetClipboard(
    model.widget,
    dispatch,
    !playing && !review && format.editing && format.customFormat === null,
  );

  // A palette drag cut off by the switch into review mode (the rail goes,
  // the Studio stays mounted) or by leaving the Studio: its outline goes
  // with it, not on to the editor shown again or the next Studio.
  useEffect(() => {
    if (review) setIncoming(null);
  }, [review]);
  useEffect(() => () => setIncoming(null), []);
  // Where the stage registers its handle (use-stage-handle.ts).
  const [stage] = useState<StageHandleSlot>(() => ({ current: null }));
  const { projects, devices, currency, goals } = model.degradable;
  const catalogs = useMemo(
    (): StudioCatalogs => ({
      connections,
      themes,
      storeUpdate,
      projects,
      devices,
      currency,
      goals,
    }),
    [connections, themes, storeUpdate, projects, devices, currency, goals],
  );
  // One object literal, always the same keys: StudioProvider keeps the
  // context while none of them changes.
  const studio: StudioContextValue = {
    ...model,
    workspaceId,
    dashboardId: dashboard.id,
    locale,
    timeZone,
    can,
    catalogs,
    inspectorTab,
    setInspectorTab,
    sheet,
    setSheet,
    unfinished,
    stage,
    isDirty: draftDirty,
    dirty,
    format,
    session,
    clipboard,
    playing,
    setPlaying,
    assigning,
    setAssigning,
    heading,
    railCollapsed,
    setRailCollapsed,
    addWidgetAsked,
    askAddWidget,
    inspectorCollapsed,
    setInspectorCollapsed,
    reveal,
  };
  return { studio, reviewMode, onLayerDirty: setLayerDirty };
}
