"use client";

import {
  useMemo,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
} from "react";

import { SCREEN_FORMATS, type ScreenFormat } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Select } from "@netrics/ui/components/select";
import { cn } from "@netrics/ui/lib/cn";

import {
  deviceOf,
  formatRatio,
  TARGET_DEVICES,
  type PreviewDeviceId,
} from "@/lib/studio-formats";
import { useT } from "@/lib/i18n/client";
import { builtinThemeName } from "@/lib/theme-name";

import { useStudio } from "../context/studio-context";
import { useIncoming } from "../context/use-pointer-store";
import {
  useRegisterStageHandle,
  type StageHandle,
} from "../context/use-stage-handle";
import { useRemovalNotice } from "../session/use-removal-notice";
import { CustomFormatEditor } from "./custom-format";
import { EditorCanvas } from "./editor-canvas";
import { FormatOverview } from "./format-overview";
import { FormatPreview, draftSlidePages } from "./format-preview";
import { FormatTabs } from "./format-tabs";
import { MakePrimaryBlockers, MakePrimaryButton } from "./make-primary";
import { CanvasLine, ClipboardGroup, StatusLine } from "./status-line";
import { StudioFilterBar } from "./studio-filter-bar";
import { useStageFit } from "./use-stage-fit";

/** The whole drop outline, as the canvas draws it. */
const wholeOutline = <T,>(incoming: T) => incoming;

/**
 * The primary format's canvas with the palette drag's outline: only this
 * part renders again with each pointer move, not the whole stage.
 */
function PrimaryCanvas(
  props: Omit<ComponentProps<typeof EditorCanvas>, "incoming">,
) {
  const incoming = useIncoming(wholeOutline);
  return <EditorCanvas {...props} incoming={incoming} />;
}

/** Whether a key goes to a text field, which keeps its own Escape. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The frame's stage (web UI redesign, stage 5; spec
 * "The stage"): the Studio's filter bar at its top, then the stage head
 * (the format tabs; on a preview the device choice ("Shown on") and
 * Customize; Make primary on a format other than the primary; a page
 * stepper on a preview with pages; "All formats"), what keeps the format
 * from becoming primary, and the picture: the canvas with the line above
 * it and the status line below it, a custom format, a device preview or
 * the overview, read from the Studio's contexts. The canvas box takes the
 * largest size of its format that fits (`useStageFit`); the canvas inside
 * it is the unchanged surface, as is a preview's device screen. On a
 * tablet (720 to 1,019 px, the inspector a sheet below the stage) the
 * lines above and below the canvas give their height to it: the widget
 * clipboard moves into the head, the rest is said elsewhere (the slide's
 * name in the sheet's title, its marks in the rail, the look in the
 * Dashboard tab). Escape
 * deselects while the focus is in the stage, never from the inspector,
 * the rail or the bar (call 30).
 */
export function StageRegion() {
  const formatsT = useT("studio.formats");
  const t = useT("studio.stage");
  const model = useStudio();
  const { locale } = model;
  // The canvas group shown (the primary format's or a custom format's),
  // which the other regions reach through the stage's handle (a
  // deletion's focus, the palette's drop).
  const overlay = useRef<HTMLDivElement>(null);
  const handle = useMemo(
    (): StageHandle => ({
      focusCanvas: () => overlay.current?.focus(),
      canvasRect: () => overlay.current?.getBoundingClientRect() ?? null,
    }),
    [],
  );
  useRegisterStageHandle(handle);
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

  const removed = useRemovalNotice();
  const target = formatView.target;
  /** A format other than the primary: it can be made primary. */
  const other: ScreenFormat | null =
    target === "scroll" || target === primaryFormat ? null : target;
  // A preview of a format (or of the scroll view): not edited here.
  const preview = !!slide && !formatView.overview && !editing;
  const device = deviceOf(formatView, target);

  // A preview of a format the slide fills several pages of: the stepper.
  const pages =
    slide && preview && target !== "scroll"
      ? draftSlidePages(previewContext, slide.id, target).length
      : 1;
  const page = Math.min(formatView.page, pages - 1);
  function stepPage(next: number) {
    formatDispatch({ type: "page", page: next });
    announceTarget(target, next);
  }
  const controls =
    (preview && TARGET_DEVICES[target].length > 1) ||
    (!!other && !formatView.overview) ||
    pages > 1;
  // What keeps the shown format from becoming primary: in the picture's
  // scroll (preview or custom format), under the device or the canvas.
  const blockerList = other ? (
    <MakePrimaryBlockers
      key={other}
      format={other}
      document={draft}
      blockers={blockers}
      disabled={session.saving}
      onMoveOverflow={() =>
        dispatch({ type: "moveOverflowToSlides", format: other })
      }
      onShowSlide={(slideId) => model.reveal("rail", { slideId })}
    />
  ) : null;
  /** The shown format's tab: where the focus goes when a view swaps. */
  function focusTab() {
    document.getElementById(`${stagePanelId}-tab-${target}`)?.focus();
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
    handle.focusCanvas();
  }

  return (
    <>
      <StudioFilterBar />
      <div
        // The stage paints on the frame's stage region (the package's
        // tokens).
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
              {editing && !customFormat ? (
                // The tablet's clipboard: the status line is not shown there.
                <span className="hidden shrink-0 phone:max-narrow:flex">
                  <ClipboardGroup
                    selected={widget}
                    clipboard={clipboard.clipboard}
                    primary
                    onCopy={clipboard.copy}
                    onPaste={clipboard.paste}
                    onDuplicate={clipboard.duplicate}
                  />
                </span>
              ) : null}
            </div>
            {controls ? (
              // The shown format's own controls: a second row of the head
              // (one row could not hold them beside six tabs below 1,440 px).
              <div className="flex min-h-10 min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
                {preview && TARGET_DEVICES[target].length > 1 ? (
                  <span className="w-40 shrink-0 max-narrow:w-32">
                    <Select
                      aria-label={formatsT("shownOn")}
                      options={TARGET_DEVICES[target].map((id) => ({
                        value: id,
                        label: formatsT(`device.${id}`),
                      }))}
                      value={device.id}
                      onValueChange={(value) => {
                        const next = value as PreviewDeviceId;
                        formatDispatch({ type: "device", device: next });
                        if (target === "scroll") {
                          dispatch({
                            type: "announce",
                            text: formatsT("announceScroll", {
                              device: formatsT(`device.${next}`),
                            }),
                          });
                        }
                      }}
                    />
                  </span>
                ) : null}
                {preview && other ? (
                  <span className="shrink-0">
                    <Button
                      variant="secondary"
                      size="small"
                      description={formatsT("customizeHelp", {
                        ratio: formatRatio(other),
                      })}
                      onClick={() => {
                        dispatch({
                          type: "customizeFormat",
                          slideId: slide.id,
                          format: other,
                        });
                        formatDispatch({ type: "page", page: 0 });
                        focusTab();
                      }}
                    >
                      {formatsT("customize")}
                    </Button>
                  </span>
                ) : null}
                {other && !formatView.overview ? (
                  <span className="shrink-0">
                    <MakePrimaryButton
                      key={other}
                      format={other}
                      primaryFormat={primaryFormat}
                      document={draft}
                      blockers={blockers}
                      disabled={session.saving}
                      onMake={() => void session.save(other)}
                    />
                  </span>
                ) : null}
                {pages > 1 ? (
                  <div className="ms-auto flex shrink-0 items-center gap-1 text-sm text-ink-muted">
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
            ) : null}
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
                onPage={(next) => {
                  formatDispatch({ type: "page", page: next });
                  announceTarget(target, next);
                }}
                notifyRemoval={removed}
                onShowElsewhere={showWarning}
                blockers={blockerList}
                overlayRef={overlay}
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
                  className="min-w-0 pb-1 phone:max-narrow:hidden narrow:pb-2"
                  style={lineWidth}
                >
                  <CanvasLine
                    number={slideIndex + 1}
                    name={slide.name?.trim() || null}
                    hasProblems={slidesWithProblems.has(slide.id)}
                    cutOff={unreadable.perSlide.get(slide.id) ?? 0}
                  />
                </div>
                <PrimaryCanvas
                  slide={slide}
                  dashboardName={draft.name}
                  settings={draft.settings}
                  tokens={theme.tokens}
                  env={env}
                  selectedWidgetId={state.selectedWidgetId}
                  widgetsWithProblems={widgetsWithProblems}
                  dispatch={dispatch}
                  unreadable={unreadable.byWidget}
                  primaryFormat={primaryFormat}
                  format={primaryFormat}
                  fit={fit}
                  onAddWidget={model.askAddWidget}
                  removed={removed}
                  overlayRef={overlay}
                />
                <div
                  ref={below}
                  className="min-w-0 pt-1 phone:max-narrow:hidden narrow:pt-2"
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
              <FormatPreview
                context={previewContext}
                view={formatView}
                status={currentStatus}
                slideId={slide.id}
                warnings={draftWarnings}
                panelId={stagePanelId}
                onShowWarning={showWarning}
                blockers={blockerList}
              />
            )}
          </>
        ) : null}
      </div>
    </>
  );
}
