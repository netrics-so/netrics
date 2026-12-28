"use client";
import type { Dashboard } from "@netrics/contracts";
import { StageFrame } from "@netrics/ui/components/stage-frame";
import { ANNOUNCER } from "@netrics/ui/lib/inert-outside";

import { DashboardDataProvider } from "@/components/studio/dashboard-data-provider";
import { useT } from "@/lib/i18n/client";
import { UnsavedWorkScope } from "@/lib/leave-guard";
import { STUDIO_INSPECTOR } from "@/lib/preferences";
import type { StudioSlide } from "@/lib/studio-document";
import { PendingEditsContext } from "@/lib/studio-pending";

import { StudioBar, StudioLayers } from "./bar/studio-bar";
import { StudioProvider, useStudio } from "./context/studio-context";
import type { StudioLoad } from "./context/studio-load";
import { InspectorRegion, useInspectorTitle } from "./inspector/inspector";
import { SlideTab } from "./inspector/slide-tab";
import { StudioProblems } from "./inspector/studio-problems";
import { ReviewMode } from "./phone/review-mode";
import { StudioPlay } from "./play/studio-play";
import { RailRegion } from "./rail/slide-rail";
import { useStudioBanner, type ProblemsSlot } from "./session/studio-banner";
import { useFocusAcrossSwitch } from "./session/use-focus-across-switch";
import { useFrameState } from "./session/use-frame-state";
import {
  ReviewModeProvider,
  useReviewModeState,
} from "./session/use-review-mode";
import { useStudioValue } from "./session/use-studio-value";
import { useTypingRunEnd } from "./session/use-typing-run";
import { OptionListProvider } from "./shared/use-option-list";
import { StageRegion } from "./stage/stage";
import { StudioFilterBar } from "./stage/studio-filter-bar";

/** The inspector's width limits from 1,440 px (call 2). */
const INSPECTOR_LIMITS = [STUDIO_INSPECTOR.min, STUDIO_INSPECTOR.max] as const;

/*
 * The parts one region draws inside another, handed down from here so no
 * region imports another (eslint.config.mjs, the Studio's regions): the
 * inspector's problems list in the banner, the inspector's Slide tab in
 * review mode's slide sheet, the stage's filter bar in review mode and
 * Play beside the bar.
 */
const problemsList: ProblemsSlot = (input) => <StudioProblems {...input} />;
const slideTab = (slide: StudioSlide, index: number) => (
  <SlideTab key={slide.id} slide={slide} index={index} />
);

/**
 * The Studio (ADR 0015, section 9; #223; web UI redesign, stage 5): one
 * draft of the dashboard in the package's `StageFrame`, its bar, banner,
 * slide rail, stage and inspector. Nothing reaches the screens until
 * Save, which sends the whole document with its version; a conflict
 * offers the saved version or a copy. `useStudioValue` holds the state;
 * this component provides it in the one `StudioContext` and composes the
 * regions, which read it from there. The lists its pickers offer are
 * read once per session (`OptionListProvider`), the catalogs included.
 */
export function StudioEditor(props: StudioEditorProps) {
  return (
    <OptionListProvider>
      <StudioSession {...props} />
    </OptionListProvider>
  );
}

type StudioEditorProps = {
  /** The saved dashboard the draft starts from. */
  dashboard: Dashboard;
  /** What the page read for it (`(editor)/page.tsx`). */
  load: StudioLoad;
};

/** The Studio's state in its one context, around the frame. */
function StudioSession({ dashboard, load }: StudioEditorProps) {
  const { studio, reviewMode, onLayerDirty } = useStudioValue(dashboard, load);
  const { state } = studio;
  return (
    <PendingEditsContext.Provider value={studio.session.pending}>
      <StudioProvider value={studio}>
        <DashboardDataProvider
          workspaceId={load.workspaceId}
          slides={state.draft.slides}
          filters={state.draft.settings.dataFilters ?? []}
          values={studio.filterValues}
        >
          <ReviewModeProvider value={reviewMode}>
            <StudioFrame onLayerDirty={onLayerDirty} />
          </ReviewModeProvider>
        </DashboardDataProvider>
      </StudioProvider>
    </PendingEditsContext.Provider>
  );
}

/**
 * The Studio on the package's frame: the bar, the one banner, the rail,
 * the stage and the inspector (a bottom sheet from 720 to 1,019 px); below
 * 720 px wide or 540 px high review mode instead; the session's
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
  const model = useStudio();
  const { sheet, state, session } = model;
  const { unsaved, onSheetChange, inspectorWidth, onInspectorWidthChange } =
    useFrameState();
  const title = useInspectorTitle();
  const banner = useStudioBanner(problemsList);
  const review = useReviewModeState();
  useFocusAcrossSwitch(review, model.heading);
  useTypingRunEnd(model.dispatch);
  return (
    <>
      <StudioLayers play={<StudioPlay />} />
      {/* An announcer: heard while a layer is open (lib/inert-outside). */}
      <div
        className="sr-only"
        aria-live="polite"
        aria-atomic="true"
        {...{ [ANNOUNCER]: "" }}
      >
        {state.announcement ? (
          <span key={state.announcement.id}>{state.announcement.text}</span>
        ) : null}
      </div>
      {/* A guarded layer (a flyout with typed work) inside the tree shown
          holds the switch until it is clean or closed. */}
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
            filterBar={<StudioFilterBar />}
            slideTab={slideTab}
            className={review === null ? "hidden review:flex" : "flex"}
          />
        )}
      </UnsavedWorkScope>
      {unsaved.dialog}
      {session.confirmation.dialog}
    </>
  );
}
