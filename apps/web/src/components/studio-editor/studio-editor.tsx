"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  Dashboard,
  WorkspaceImage,
  WorkspaceMetric,
} from "@netrics/contracts";
import {
  StageFrame,
  type StageSheet,
} from "@netrics/ui/components/stage-frame";

import { DashboardDataProvider } from "@/components/studio/dashboard-data-provider";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { STUDIO_INSPECTOR, studioInspectorCookie } from "@/lib/preferences";
import { UnsavedWorkScope } from "@/lib/leave-guard";
import { isDirty } from "@/lib/studio-document";
import { PendingEditsContext } from "@/lib/studio-pending";
import type { StudioConnection } from "@/lib/studio-widgets";

import { StudioBar, StudioLayers } from "./bar/studio-bar";
import {
  StudioProvider,
  useStudio,
  type StudioContextValue,
  type StudioStoreUpdate,
} from "./context/studio-context";
import {
  StudioModelProvider,
  useStudioModelContext,
  type RevealAt,
  type RevealPlace,
} from "./context/studio-model";
import type { StudioDegradableInitial } from "./context/use-studio-catalogs";
import { useStudioContextValue } from "./context/use-studio-context-value";
import { useStudioModel } from "./context/use-studio-model";
import { InspectorRegion, useInspectorTitle } from "./inspector/inspector";
import { ReviewMode } from "./phone/review-mode";
import { RailRegion } from "./rail/slide-rail";
import { useStudioBanner } from "./session/studio-banner";
import {
  liveUnfinished,
  unfinishedTexts,
  type InspectorTab,
  type UnfinishedText,
} from "./session/unfinished-texts";
import {
  ReviewModeProvider,
  useReviewModeState,
  useReviewModeValue,
} from "./session/use-review-mode";
import { useSheetFollow } from "./session/use-sheet-follow";
import { useStudioSave } from "./session/use-studio-save";
import { useStudioShortcuts } from "./session/use-studio-shortcuts";
import { useUnsavedWork } from "./session/use-unsaved-work";
import { StageRegion } from "./stage/stage";
import { useFormatView } from "./stage/use-format-view";
import { useWidgetClipboard } from "./stage/use-widget-clipboard";
import type { CanvasOutline, StudioThemes } from "./studio-types";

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
  /** The inspector's width from 1,440 px, this browser's (a cookie). */
  inspectorWidth?: number;
};

/** The inspector's width limits from 1,440 px (call 2). */
const INSPECTOR_LIMITS = [STUDIO_INSPECTOR.min, STUDIO_INSPECTOR.max] as const;

const noItems: readonly UnfinishedText[] = [];

/**
 * The Studio (ADR 0015, section 9; #223; web UI redesign, stage 5): one
 * draft of the dashboard in the package's `StageFrame`, its bar, banner,
 * slide rail, stage and inspector. Nothing reaches the screens until
 * Save, which sends the whole document with its version; a conflict
 * offers the saved version or a copy. This component holds the state and
 * provides it (`StudioContext` for what changes seldom, the model for the
 * draft and the session); the regions read it from there.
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
  const { workspaceId } = load;

  const [unfinished] = useState(unfinishedTexts);
  const items = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const dirty =
    isDirty(state) || liveUnfinished(items, state.draft.slides).length > 0;
  const heading = useRef<HTMLHeadingElement>(null);
  const session = useStudioSave({
    workspaceId,
    state,
    dispatch,
    problems: model.problems,
    unfinished,
    setSavedSlides: model.setSavedSlides,
    catalog,
    tableCatalog,
    dirty,
    heading,
  });
  const format = useFormatView(model);
  const [playing, setPlaying] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [incoming, setIncoming] = useState<CanvasOutline | null>(null);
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

  // What the regions work with that changes seldom (StudioContext).
  const { pending } = session;
  const studio = useStudioContextValue({
    load,
    dashboardId: dashboard.id,
    locale,
    model,
    pending,
    view: {
      incoming,
      setIncoming,
      inspectorTab,
      setInspectorTab,
      sheet,
      setSheet,
      unfinished,
    },
  });

  return (
    <PendingEditsContext.Provider value={pending}>
      <StudioProvider value={studio}>
        <StudioModelProvider
          value={{
            ...model,
            format,
            session,
            clipboard,
            playing,
            setPlaying,
            assigning,
            setAssigning,
            heading,
            dirty,
            railCollapsed,
            setRailCollapsed,
            addWidgetAsked,
            askAddWidget,
            inspectorCollapsed,
            setInspectorCollapsed,
            reveal,
          }}
        >
          <DashboardDataProvider
            workspaceId={workspaceId}
            slides={state.draft.slides}
            filters={state.draft.settings.dataFilters ?? []}
            values={model.filterValues}
          >
            <ReviewModeProvider value={reviewMode}>
              <StudioFrame onLayerDirty={setLayerDirty} />
            </ReviewModeProvider>
          </DashboardDataProvider>
        </StudioModelProvider>
      </StudioProvider>
    </PendingEditsContext.Provider>
  );
}

/**
 * The Studio on the package's frame: the bar, the one banner, the rail,
 * the stage and the inspector (a bottom sheet from 720 to 1,019 px); below
 * 720 px wide or 540 px high review mode instead (Task 20); the session's
 * leave guard and shortcuts, and the live region the editor's
 * announcements go to, for both.
 *
 * Which of the two shows is CSS (the package's `review:` variant), so the
 * server's paint is right on a phone; the server and the hydrating client
 * render both, and from then on the client keeps only the one shown
 * (`useReviewModeState`). Everything the switch must keep (the draft, the
 * history, the unfinished texts, the sheet's detent) lives above both.
 */
function StudioFrame({
  onLayerDirty,
}: {
  /** A guarded layer inside the tree shown has unsaved work (or not). */
  onLayerDirty: (dirty: boolean) => void;
}) {
  const t = useT("studio.editor");
  const rail = useT("studio.rail");
  const bar = useT("studio.bar");
  const { sheet, setSheet } = useStudio();
  const model = useStudioModelContext();
  const { state, dispatch, session, clipboard, playing } = model;
  const unsaved = useUnsavedWork();
  useStudioShortcuts(
    {
      save: () => void session.save(),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      copy: clipboard.copy,
      paste: clipboard.paste,
      duplicate: clipboard.duplicate,
    },
    { playing },
  );
  const onSheetChange = useSheetFollow(state.selectedWidgetId, sheet, setSheet);
  const [inspectorWidth, setInspectorWidth] = useState(
    model.load.inspectorWidth ?? STUDIO_INSPECTOR.width,
  );
  // Kept per browser, so the next first paint has it.
  const onInspectorWidthChange = useCallback((px: number) => {
    setInspectorWidth(px);
    document.cookie = studioInspectorCookie(px);
  }, []);
  const title = useInspectorTitle();
  const banner = useStudioBanner();
  const review = useReviewModeState();
  useFocusAcrossSwitch(review, model.heading);
  return (
    <>
      <StudioLayers />
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {state.announcement ? (
          <span key={state.announcement.id}>{state.announcement.text}</span>
        ) : null}
      </div>
      {/* A guarded layer (a flyout with typed work) inside the tree shown
          holds the switch until it is clean or closed (fix round 2). */}
      <UnsavedWorkScope onChange={onLayerDirty}>
        {review === true ? null : (
          // Before hydration CSS picks (the first paint); after it, the one
          // tree kept is the one shown.
          <div
            className={review === null ? "contents review:hidden" : "contents"}
          >
            <StageFrame
              bar={<StudioBar chip={unsaved.chip} />}
              banner={banner}
              rail={<RailRegion />}
              stage={<StageRegion />}
              inspector={<InspectorRegion />}
              railLabel={rail("title")}
              stageLabel={t("stage")}
              inspectorLabel={t("inspector")}
              railCollapsed={model.railCollapsed}
              onRailCollapsedChange={model.setRailCollapsed}
              inspectorCollapsed={model.inspectorCollapsed}
              onInspectorCollapsedChange={model.setInspectorCollapsed}
              inspectorWidth={inspectorWidth}
              onInspectorWidthChange={onInspectorWidthChange}
              inspectorWidthLimits={INSPECTOR_LIMITS}
              sheet={sheet}
              onSheetChange={onSheetChange}
              sheetTitle={title}
              labels={{
                divider: bar("inspectorWidth"),
                sheetHandle: bar("sheetHandle"),
                sheetExpand: bar("sheetExpand"),
                sheetCollapse: bar("sheetCollapse"),
              }}
              busy={session.saving}
            />
          </div>
        )}
        {review === false ? null : (
          <ReviewMode
            chip={unsaved.chip}
            banner={banner}
            className={review === null ? "hidden review:flex" : "flex"}
          />
        )}
      </UnsavedWorkScope>
      {unsaved.dialog}
      {session.confirmation.dialog}
    </>
  );
}

/**
 * The focus across the switch into review mode and back (Review Focus 1;
 * fix round 1, I1): the tree left unmounts and the focus would fall to
 * the body. It goes to the same field in the new tree when there is one
 * (by its id: a slide's duration, a slide's row), else to the new tree's
 * heading (the page's h1, which `heading` holds for the tree shown).
 */
function useFocusAcrossSwitch(
  review: boolean | null,
  heading: { current: HTMLHeadingElement | null },
) {
  // The element that last had the focus; forgotten when the focus leaves
  // it for nothing while it is still in the page (a press on a blank
  // spot), so a switch long after does not give it back.
  const last = useRef<Element | null>(null);
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | null = null;
    const onFocusIn = (event: FocusEvent) => {
      last.current = event.target instanceof Element ? event.target : null;
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget !== null) return;
      const left = event.target;
      // A control that turned disabled (a Save button busy with its
      // request) loses the focus by itself, not by a press elsewhere: it
      // is remembered, so a switch that comes when that save lets the
      // hold go gives the focus to the new tree (Task 17, fix round 3).
      if (
        left instanceof HTMLElement &&
        (left.matches(":disabled") || left.getAttribute("aria-busy") === "true")
      )
        return;
      // A removal (the switch) takes the element out of the page: then it
      // is not connected any more once the event is over.
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        if (
          left instanceof Element &&
          left.isConnected &&
          last.current === left &&
          (document.activeElement === document.body ||
            document.activeElement === null)
        )
          last.current = null;
      }, 0);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      if (pending) clearTimeout(pending);
    };
  }, []);
  const shown = useRef(review);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = review;
    // From "both trees" (hydrating) too: the re-render after hydration
    // and a resize can land in one commit (a slow machine).
    if (review === null || before === review) return;
    const left = last.current;
    // Only when the switch took the focus away with the tree it left (on
    // a page load nothing had it: nothing to give back).
    if (!left || left.isConnected) return;
    // A focus that survived the switch (in a layer above both trees) stays.
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const same = left.id ? document.getElementById(left.id) : null;
    if (same instanceof HTMLElement) {
      same.focus();
      if (document.activeElement === same) return;
    }
    heading.current?.focus();
  }, [review, heading]);
}
