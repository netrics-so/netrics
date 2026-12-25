"use client";

import type { ScreenFormat } from "@netrics/domain";

import { formatRatio, type PreviewDeviceId } from "@/lib/studio-formats";
import { useT } from "@/lib/i18n/client";
import { builtinThemeName } from "@/lib/theme-name";

import { WidgetClipboardBar } from "../canvas-extras";
import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import { CustomFormatEditor, MakePrimaryButton } from "../custom-format";
import { EditorCanvas } from "./editor-canvas";
import { FormatOverview, FormatPreview } from "../format-preview";
import { FormatSwitcher } from "../format-switcher";
import { CanvasHead, StatusLine } from "./canvas-status";
import { LegacyStage } from "./legacy-stage";
import { StudioFilterBar } from "./studio-filter-bar";

/**
 * The frame's stage (web UI redesign, stage 5, Task 8): the Studio's
 * filter bar at its top, then today's format switcher and the canvas, a
 * custom format, a device preview or the overview, read from the Studio's
 * contexts. The old components sit in legacy wrappers; the canvas box
 * (`EditorCanvas`) sits between them, under no surface root (Task 9).
 */
export function StageRegion() {
  const formatsT = useT("studio.formats");
  const { locale, incoming } = useStudio();
  const model = useStudioModelContext();
  const {
    state,
    draft,
    slide,
    slideIndex,
    widget,
    dispatch,
    primaryFormat,
    theme,
    env,
    draftWarnings,
    previewContext,
    slidesWithProblems,
    widgetsWithProblems,
    unreadable,
    clipboard,
    session,
    format,
  } = model;
  const {
    formatView,
    formatDispatch,
    stagePanelId,
    editing,
    customFormat,
    blockers,
    statuses,
    currentStatus,
    announceTarget,
    selectTarget,
    showWarning,
  } = format;

  const makePrimary =
    formatView.target === "scroll" ||
    formatView.target === primaryFormat ? null : (
      <MakePrimaryButton
        key={formatView.target}
        format={formatView.target}
        primaryFormat={primaryFormat}
        document={draft}
        blockers={blockers}
        disabled={session.saving}
        onMake={() => void session.save(formatView.target as ScreenFormat)}
        onMoveOverflow={() =>
          dispatch({
            type: "moveOverflowToSlides",
            format: formatView.target as ScreenFormat,
          })
        }
      />
    );

  return (
    <>
      <StudioFilterBar />
      <div
        // One light panel with a clean edge in either theme: the old
        // components in it are light-styled (until Tasks 11 and 12), and
        // the panel is their paper, so the parts above and below the
        // canvas read as one. It takes the room the filter bar leaves.
        className="flex min-h-0 flex-1 flex-col gap-2.5 rounded-card p-3"
        style={{ background: "var(--paper)" }}
        data-testid="studio-stage"
      >
        {slide ? (
          <>
            <LegacyStage>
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
            </LegacyStage>
            {formatView.overview ? (
              <LegacyStage grow>
                <FormatOverview
                  context={previewContext}
                  view={formatView}
                  statuses={statuses}
                  slideId={slide.id}
                  panelId={stagePanelId}
                  onOpen={selectTarget}
                />
              </LegacyStage>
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
                className="flex min-w-0 flex-col gap-2.5"
              >
                <LegacyStage>
                  <CanvasHead
                    number={slideIndex + 1}
                    name={slide.name?.trim() || null}
                    format={primaryFormat}
                    hasProblems={slidesWithProblems.has(slide.id)}
                    cutOff={unreadable.perSlide.get(slide.id) ?? 0}
                  />
                </LegacyStage>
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
                <LegacyStage>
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
                      clipboard={clipboard.clipboard}
                      onCopy={clipboard.copy}
                      onPaste={clipboard.paste}
                      onDuplicate={clipboard.duplicate}
                    />
                  </StatusLine>
                </LegacyStage>
              </div>
            ) : (
              <LegacyStage grow>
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
              </LegacyStage>
            )}
          </>
        ) : null}
      </div>
    </>
  );
}
