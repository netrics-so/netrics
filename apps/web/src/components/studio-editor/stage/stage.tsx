"use client";

import { useRef, type KeyboardEvent } from "react";

import { SCREEN_FORMATS, type ScreenFormat } from "@netrics/domain";
import { IconButton } from "@netrics/ui/components/icon-button";
import { cn } from "@netrics/ui/lib/cn";

import { formatRatio, type PreviewDeviceId } from "@/lib/studio-formats";
import { useT } from "@/lib/i18n/client";
import { builtinThemeName } from "@/lib/theme-name";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import { CustomFormatEditor, MakePrimaryButton } from "../custom-format";
import {
  FormatOverview,
  FormatPreview,
  draftSlidePages,
} from "../format-preview";
import { EditorCanvas } from "./editor-canvas";
import { FormatTabs } from "./format-tabs";
import { LegacyStage } from "./legacy-stage";
import { CanvasLine, ClipboardGroup, StatusLine } from "./status-line";
import { StudioFilterBar } from "./studio-filter-bar";
import { useStageFit } from "./use-stage-fit";

/** Whether a key goes to a text field, which keeps its own Escape. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The frame's stage (web UI redesign, stage 5, Tasks 8 and 11; spec "The
 * stage"): the Studio's filter bar at its top, then the stage head (the
 * format tabs, "All formats", a page stepper on a preview with pages)
 * and the picture: the canvas with the line above it and the status line
 * below it, a custom format, a device preview or the overview, read from
 * the Studio's contexts. The canvas box takes the largest size of its
 * format that fits (`useStageFit`); the canvas inside it is the
 * unchanged surface. The preview, custom format and overview views are
 * today's, in their legacy wrapper, until Task 12. Escape deselects while
 * the focus is in the stage, never from the inspector, the rail or the
 * bar (call 30).
 */
export function StageRegion() {
  const formatsT = useT("studio.formats");
  const t = useT("studio.stage");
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
  const body = useRef<HTMLDivElement>(null);
  const above = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const reference = SCREEN_FORMATS[primaryFormat].reference;
  const fit = useStageFit(body, reference, reference, [above, below]);
  // The lines above and below take the box's width, so they align with it.
  // A canvas squeezed small (a short window) keeps room for their words.
  // A format other than 16:9 keeps the canvas's 70vh height cap, which
  // may make the canvas narrower than the fit: the lines follow it.
  const lineWidth = fit
    ? {
        width:
          primaryFormat === "16x9"
            ? fit.width
            : `min(${fit.width}px, calc(70vh * ${reference.width} / ${reference.height}))`,
        minWidth: "min(100%, 20rem)",
        maxWidth: "100%",
      }
    : undefined;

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

  // A preview of a format the slide fills several pages of: the stepper.
  const preview =
    slide && !formatView.overview && !editing && formatView.target !== "scroll";
  const pages = preview
    ? draftSlidePages(
        previewContext,
        slide.id,
        formatView.target as ScreenFormat,
      ).length
    : 1;
  const page = Math.min(formatView.page, pages - 1);
  function stepPage(next: number) {
    formatDispatch({ type: "page", page: next });
    announceTarget(formatView.target, next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      state.selectedWidgetId === null ||
      // A layer opened from here renders elsewhere: its Escape is its own.
      !event.currentTarget.contains(event.target as Node) ||
      isTyping(event.target)
    )
      return;
    event.preventDefault();
    dispatch({ type: "selectWidget", widgetId: null });
    event.currentTarget
      .querySelector<HTMLElement>("[data-editor-overlay]")
      ?.focus();
  }

  return (
    <>
      <StudioFilterBar />
      <div
        // The stage paints on the frame's stage region (the package's
        // tokens); the old views below keep their own paper (Task 12).
        className="flex min-h-0 flex-1 flex-col gap-2 narrow:gap-3"
        data-testid="studio-stage"
        onKeyDown={onKeyDown}
      >
        {slide ? (
          <>
            <div className="flex min-h-12 min-w-0 shrink-0 items-center gap-x-3">
              <FormatTabs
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
              {/* Interim (decided in Task 11's review): the preview's own
                  "Pages" tabs below still step the same pages too, in
                  step with this stepper; Task 12 removes them. */}
              {pages > 1 ? (
                <div className="flex items-center gap-1 text-sm text-ink-muted">
                  <IconButton
                    icon="chevron-left"
                    variant="ghost"
                    label={t("previousPage")}
                    disabled={page === 0}
                    disabledReason={t("firstPage")}
                    onClick={() => stepPage(page - 1)}
                  />
                  <span className="tabular-nums whitespace-nowrap">
                    {t("page", { page: page + 1, pages })}
                  </span>
                  <IconButton
                    icon="chevron-right"
                    variant="ghost"
                    label={t("nextPage")}
                    disabled={page === pages - 1}
                    disabledReason={t("lastPage")}
                    onClick={() => stepPage(page + 1)}
                  />
                </div>
              ) : null}
            </div>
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
                onPage={(next) => {
                  formatDispatch({ type: "page", page: next });
                  announceTarget(formatView.target, next);
                }}
                makePrimary={makePrimary}
              />
            ) : editing ? (
              <div
                id={stagePanelId}
                role="tabpanel"
                aria-labelledby={`${stagePanelId}-tab-${formatView.target}`}
                ref={body}
                // The room the canvas fits into, with its two lines: the
                // three as one column in the middle. Never so small that
                // the canvas cannot be seen (the stage scrolls).
                className={cn(
                  "flex min-h-40 min-w-0 flex-1 flex-col justify-center",
                  fit ? "items-center" : "items-stretch",
                )}
              >
                <div
                  ref={above}
                  className="min-w-0 pb-1 narrow:pb-2"
                  style={lineWidth}
                >
                  <CanvasLine
                    number={slideIndex + 1}
                    name={slide.name?.trim() || null}
                    hasProblems={slidesWithProblems.has(slide.id)}
                    cutOff={unreadable.perSlide.get(slide.id) ?? 0}
                  />
                </div>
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
                  fit={fit}
                  onAddWidget={model.askAddWidget}
                />
                <div
                  ref={below}
                  className="min-w-0 pt-1 narrow:pt-2"
                  style={lineWidth}
                >
                  <StatusLine
                    themeName={
                      theme.builtin
                        ? builtinThemeName(theme.builtin, locale)
                        : theme.name
                    }
                    accent={theme.tokens.accent}
                    showHeader={draft.settings.showHeader}
                  >
                    <ClipboardGroup
                      selected={widget}
                      clipboard={clipboard.clipboard}
                      primary
                      onCopy={clipboard.copy}
                      onPaste={clipboard.paste}
                      onDuplicate={clipboard.duplicate}
                    />
                  </StatusLine>
                </div>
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
                  onPage={stepPage}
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
