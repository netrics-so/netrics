"use client";

import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";

import type { DashboardSettings } from "@netrics/contracts";
import {
  SCREEN_FORMATS,
  type FormatWarningItem,
  type ScreenFormat,
  type ThemeTokens,
} from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { RatioGlyph } from "@netrics/ui/components/ratio-glyph";
import { Tabs, TabsList, TabsTrigger } from "@netrics/ui/components/tabs";
import { cn } from "@netrics/ui/lib/cn";

import { useLocale, useT } from "@/lib/i18n/client";
import { pageLabel } from "@/lib/screen-view";
import {
  widgetName,
  type StudioAction,
  type StudioDocument,
  type StudioSlide,
} from "@/lib/studio-document";
import { formatRatio } from "@/lib/studio-formats";
import { CUSTOM_PAGES } from "@/lib/studio-limits";
import {
  customLayoutOf,
  hiddenPlacements,
  pagePlacements,
  reviewPlacements,
  setHidden,
} from "@/lib/studio-layouts";
import type { UnreadableLabel } from "@/lib/studio-readability";
import type { StudioEnv } from "@/lib/studio-widgets";

import type { CanvasOutline } from "../shared/studio-types";
import { EditorCanvas } from "./editor-canvas";
import { FormatWarnings } from "./format-preview";
import { useStageFit } from "./use-stage-fit";

/**
 * Editing a slide in a format other than the primary (ADR 0017 section 4,
 * #284; web UI redesign, stage 5; spec "Custom formats"): a head
 * ("9:16 arranged by hand for this slide", the page tabs with Add page
 * and Remove page, Back to auto, the review line with "Looks good for
 * all"), the canvas box on the format's grid fitted to the stage, one
 * page at a time, then the widgets
 * hidden in this format and its readability warnings. Back to auto asks
 * nothing: the reducer records it as one undo step (call 31), the notice
 * offers Undo. Widget content stays shared: the inspector edits the
 * widget in every format; a widget's page, Hide in and Looks good are
 * its Layout tab's.
 */
export function CustomFormatEditor({
  slide,
  format,
  primaryFormat,
  page: requestedPage,
  document,
  settings,
  tokens,
  env,
  selectedWidgetId,
  widgetsWithProblems,
  warnings,
  panelId,
  dispatch,
  onPage,
  notifyRemoval,
  onShowElsewhere,
  blockers = null,
  unreadable,
  incoming = null,
  overlayRef,
}: {
  slide: StudioSlide;
  format: ScreenFormat;
  primaryFormat: ScreenFormat;
  /** The page shown (clamped to the layout's pages). */
  page: number;
  document: StudioDocument;
  settings: DashboardSettings;
  tokens: ThemeTokens;
  env: StudioEnv;
  selectedWidgetId: string | null;
  widgetsWithProblems: ReadonlySet<string>;
  warnings: ReadonlyMap<string, readonly FormatWarningItem[]>;
  panelId: string;
  dispatch: (action: StudioAction) => void;
  onPage: (page: number) => void;
  /** The Studio's removal notice with Undo (`useRemovalNotice`). */
  notifyRemoval: (input: { text: string }) => void;
  /**
   * Shows a widget of another slide in the primary format (the stage's
   * `showWarning`), for a slide laid out automatically in this format.
   */
  onShowElsewhere: (slideId: string, widgetId: string | null) => void;
  /**
   * What keeps the format from becoming primary (`MakePrimaryBlockers`):
   * under the canvas, in the scrolling part, so the canvas keeps its room.
   */
  blockers?: ReactNode;
  unreadable?: ReadonlyMap<string, UnreadableLabel>;
  incoming?: CanvasOutline | null;
  /** The canvas group, for the stage's handle (`EditorCanvas`). */
  overlayRef?: RefObject<HTMLDivElement | null>;
}) {
  const t = useT("studio.formats");
  const locale = useLocale();
  const room = useRef<HTMLDivElement>(null);
  const addPageId = useId();
  /**
   * The page another slide is opened on, once it shows
   * (`showOnOtherSlide`). Asked for the next slide shown only: any other
   * slide shown first (the selection refused while a save runs, then
   * another slide chosen) drops it, so a later visit starts on the first
   * page as usual.
   */
  const pendingPage = useRef<{ slideId: string; page: number } | null>(null);
  const shownSlide = useRef(slide.id);
  useEffect(() => {
    if (shownSlide.current === slide.id) return;
    shownSlide.current = slide.id;
    const pending = pendingPage.current;
    pendingPage.current = null;
    if (pending?.slideId !== slide.id) return;
    // After the stage's own reset to the first page, in the same commit.
    queueMicrotask(() => onPage(pending.page));
  }, [slide.id, onPage]);
  const reference = SCREEN_FORMATS[format].reference;
  const fit = useStageFit(room, reference, reference);
  const custom = customLayoutOf(slide, primaryFormat, format);
  if (!custom) return null;
  const ratio = formatRatio(format);
  const pages = custom.pages;
  const page = Math.min(Math.max(requestedPage, 0), pages - 1);
  const shown = pagePlacements(custom, page);
  const review = reviewPlacements(custom);
  const hidden = hiddenPlacements(custom);
  const widgetsById = new Map(
    slide.widgets.map((widget) => [widget.id, widget]),
  );

  function show(widgetId: string) {
    const widget = widgetsById.get(widgetId);
    if (!widget) return;
    dispatch({
      type: "setWidgetHidden",
      widgetId,
      format,
      hidden: false,
      page,
    });
    // Follow the widget to the page it comes back on.
    const result = setHidden(
      custom!,
      widgetId,
      widget.type,
      format,
      false,
      page,
    );
    if (result.ok && result.placement) onPage(result.placement.page);
  }

  /**
   * Another slide's warning. Arranged by hand in this format too: that
   * slide, on the widget's page, with the widget selected (the page is
   * asked for once the slide is shown: another slide starts on its first
   * page, #77). Laid out automatically here: the stage's own way, the
   * widget in the primary format (`onShowElsewhere`).
   */
  function showOnOtherSlide(slideId: string, widgetId: string | null) {
    const other = document.slides.find((entry) => entry.id === slideId);
    const layout = other ? customLayoutOf(other, primaryFormat, format) : null;
    const placement = widgetId
      ? layout?.placements.find((entry) => entry.id === widgetId)
      : undefined;
    if (!layout || (widgetId && (!placement || placement.hidden))) {
      onShowElsewhere(slideId, widgetId);
      return;
    }
    pendingPage.current = { slideId, page: placement?.page ?? 0 };
    dispatch({ type: "selectSlide", slideId });
    dispatch({ type: "selectWidget", widgetId });
  }

  function backToAuto() {
    dispatch({ type: "resetFormat", slideId: slide.id, format });
    notifyRemoval({ text: t("backToAutoDone", { ratio }) });
    // The head stays: the focus goes to this format's tab.
    globalThis.document?.getElementById(`${panelId}-tab-${format}`)?.focus();
  }

  return (
    <div
      id={panelId}
      role="tabpanel"
      aria-labelledby={`${panelId}-tab-${format}`}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3"
      data-format={format}
    >
      <div className="flex min-w-0 shrink-0 flex-col gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <p className="m-0 flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
            <span className="inline-flex shrink-0 text-ink-muted">
              <RatioGlyph aspectRatio={reference.width / reference.height} />
            </span>
            <span className="min-w-0">{t("customHead", { ratio })}</span>
          </p>
          <span className="ms-auto shrink-0">
            <Button variant="ghost" size="small" onClick={backToAuto}>
              {t("backToAuto")}
            </Button>
          </span>
        </div>
        {/* The pages, a line of their own: "Page 1 of 2", … */}
        <div className="flex min-w-0 items-center gap-1">
          {pages > 1 ? (
            <Tabs
              value={page}
              onValueChange={(value) => onPage(Number(value))}
              className="min-w-0 shrink gap-0"
            >
              <TabsList activateOnFocus aria-label={t("pages")}>
                {Array.from({ length: pages }, (_, index) => (
                  <TabsTrigger key={index} value={index}>
                    {t("page", { page: index + 1, pages })}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          ) : null}
          <IconButton
            id={addPageId}
            icon="plus"
            variant="ghost"
            label={t("addPage")}
            disabled={pages >= CUSTOM_PAGES}
            disabledReason={t("pagesFull", { count: CUSTOM_PAGES })}
            onClick={() => {
              dispatch({
                type: "addLayoutPage",
                slideId: slide.id,
                format,
              });
              onPage(pages);
            }}
          />
          {pages > 1 ? (
            <IconButton
              icon="trash"
              variant="ghost"
              label={t("removePage", { page: page + 1 })}
              disabled={shown.length > 0}
              disabledReason={t("pageEmpty")}
              onClick={() => {
                dispatch({
                  type: "removeLayoutPage",
                  slideId: slide.id,
                  format,
                  page,
                });
                notifyRemoval({ text: t("pageRemoved", { page: page + 1 }) });
                onPage(Math.max(0, page - 1));
                // The button goes with the page (and the tabs with the
                // second page): the focus stays in the line, on Add page.
                globalThis.document?.getElementById(addPageId)?.focus();
              }}
            />
          ) : null}
        </div>
        {review.length > 0 ? (
          // The placements to check, with the action that confirms them all.
          <InlineMessage
            tone="muted"
            icon
            live="status"
            action={{
              label: t("looksGoodAll"),
              onAction: () =>
                dispatch({
                  type: "confirmPlacement",
                  slideId: slide.id,
                  format,
                  widgetId: null,
                }),
            }}
          >
            {t("reviewNote", { count: review.length })}
          </InlineMessage>
        ) : null}
      </div>
      <div
        // The room under the custom head; the hidden list and the warnings
        // follow the canvas, further down (this part scrolls).
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain"
      >
        <div
          ref={room}
          // The room the canvas box fits into (useStageFit): what the panel
          // shows under the custom head; never so small that the canvas
          // cannot be seen.
          className={cn(
            "flex h-full min-h-64 min-w-0 shrink-0 flex-col justify-center",
            fit ? "items-center" : "items-stretch",
          )}
        >
          <EditorCanvas
            slide={slide}
            dashboardName={document.name}
            settings={settings}
            tokens={tokens}
            env={env}
            selectedWidgetId={selectedWidgetId}
            widgetsWithProblems={widgetsWithProblems}
            dispatch={dispatch}
            unreadable={unreadable}
            incoming={incoming}
            primaryFormat={primaryFormat}
            format={format}
            layout={{
              placements: shown,
              review: new Set(review.map((placement) => placement.id)),
            }}
            pageLabel={pageLabel(page, pages)}
            fit={fit}
            removed={notifyRemoval}
            overlayRef={overlayRef}
          />
        </div>
        <div className="flex min-w-0 shrink-0 flex-col gap-3">
          {blockers}
          {hidden.length > 0 ? (
            <section
              aria-label={t("hiddenTitle", { ratio })}
              className="flex min-w-0 flex-col gap-1"
            >
              <h3 className="m-0 text-sm font-semibold text-ink">
                {t("hiddenTitle", { ratio })}
              </h3>
              <ul className="m-0 flex list-none flex-col p-0">
                {hidden.map((placement) => {
                  const widget = widgetsById.get(placement.id);
                  if (!widget) return null;
                  const name = widgetName(widget, locale);
                  return (
                    <li
                      key={placement.id}
                      className="flex min-w-0 items-center justify-between gap-3 border-b border-line-soft py-1 text-sm text-ink last:border-b-0"
                    >
                      <span className="min-w-0 truncate">{name}</span>
                      <Button
                        variant="ghost"
                        size="small"
                        icon="show"
                        onClick={() => show(placement.id)}
                      >
                        {t("showIn", { ratio })}
                        <span className="sr-only">: {name}</span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          <FormatWarnings
            document={document}
            format={format}
            warnings={warnings}
            onShow={(slideId, widgetId) => {
              if (slideId !== slide.id) {
                showOnOtherSlide(slideId, widgetId);
                return;
              }
              if (!widgetId) return;
              const placement = custom.placements.find(
                (entry) => entry.id === widgetId,
              );
              if (placement && !placement.hidden) onPage(placement.page);
              dispatch({ type: "selectWidget", widgetId });
            }}
          />
        </div>
      </div>
    </div>
  );
}
