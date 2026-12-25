"use client";

import { useId, useRef, type ReactNode } from "react";

import type { DashboardSettings } from "@netrics/contracts";
import {
  SCREEN_FORMATS,
  type FormatWarningItem,
  type ScreenFormat,
  type ThemeTokens,
} from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import { RatioGlyph } from "@netrics/ui/components/ratio-glyph";
import { Select } from "@netrics/ui/components/select";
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
import {
  customLayoutOf,
  hiddenPlacements,
  pagePlacements,
  reviewPlacements,
  setHidden,
} from "@/lib/studio-layouts";
import type { UnreadableLabel } from "@/lib/studio-readability";
import type { StudioEnv } from "@/lib/studio-widgets";

import type { CanvasOutline } from "../studio-types";
import { EditorCanvas } from "./editor-canvas";
import { FormatWarnings } from "./format-preview";
import { useStageFit } from "./use-stage-fit";

/** The most pages a custom layout holds (the reducer refuses more). */
const MAX_PAGES = 8;

/**
 * Editing a slide in a format other than the primary (ADR 0017 section 4,
 * #284; web UI redesign, stage 5, Task 12; spec "Custom formats"): a head
 * ("9:16 arranged by hand for this slide", the page tabs with Add page
 * and Remove page, Back to auto, the review line with "Looks good for
 * all", the selected widget's own actions), the canvas box on the
 * format's grid fitted to the stage, one page at a time, then the widgets
 * hidden in this format and its readability warnings. Back to auto asks
 * nothing: the reducer records it as one undo step (call 31), the notice
 * offers Undo. Widget content stays shared: the inspector edits the
 * widget in every format.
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
  blockers = null,
  unreadable,
  incoming = null,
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
   * What keeps the format from becoming primary (`MakePrimaryBlockers`):
   * under the canvas, in the scrolling part, so the canvas keeps its room.
   */
  blockers?: ReactNode;
  unreadable?: ReadonlyMap<string, UnreadableLabel>;
  incoming?: CanvasOutline | null;
}) {
  const t = useT("studio.formats");
  const locale = useLocale();
  const room = useRef<HTMLDivElement>(null);
  const addPageId = useId();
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
  const selected = selectedWidgetId
    ? custom.placements.find((placement) => placement.id === selectedWidgetId)
    : undefined;
  const selectedWidget = selected ? widgetsById.get(selected.id) : undefined;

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
            disabled={pages >= MAX_PAGES}
            disabledReason={t("pagesFull", { count: MAX_PAGES })}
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
                onPage(Math.max(0, page - 1));
                // The button goes with the page (and the tabs with the
                // second page): the focus stays in the line, on Add page.
                globalThis.document?.getElementById(addPageId)?.focus();
              }}
            />
          ) : null}
        </div>
        {review.length > 0 ? (
          <div
            role="status"
            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink"
          >
            <span className="min-w-0">
              {t("reviewNote", { count: review.length })}
            </span>
            <Button
              variant="ghost"
              size="small"
              onClick={() =>
                dispatch({
                  type: "confirmPlacement",
                  slideId: slide.id,
                  format,
                  widgetId: null,
                })
              }
            >
              {t("looksGoodAll")}
            </Button>
          </div>
        ) : null}
        {selected && selectedWidget && !selected.hidden ? (
          // The selected widget's place in this format (until the
          // inspector's Layout tab carries them, Task 13).
          <div
            role="group"
            aria-label={widgetName(selectedWidget, locale)}
            className="flex min-w-0 flex-wrap items-center gap-2 text-sm"
          >
            <span className="min-w-0 truncate font-semibold text-ink">
              {widgetName(selectedWidget, locale)}
            </span>
            {selected.autoPlaced ? (
              <Button
                variant="secondary"
                size="small"
                onClick={() =>
                  dispatch({
                    type: "confirmPlacement",
                    slideId: slide.id,
                    format,
                    widgetId: selected.id,
                  })
                }
              >
                {t("looksGood")}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="small"
              icon="hide"
              onClick={() =>
                dispatch({
                  type: "setWidgetHidden",
                  widgetId: selected.id,
                  format,
                  hidden: true,
                })
              }
            >
              {t("hideIn", { ratio })}
            </Button>
            {pages > 1 ? (
              <span className="w-32">
                <Select
                  aria-label={t("moveToPage")}
                  options={Array.from({ length: pages }, (_, index) => ({
                    value: String(index),
                    label: t("page", { page: index + 1, pages }),
                  }))}
                  value={String(selected.page)}
                  onValueChange={(value) => {
                    const target = Number(value);
                    dispatch({
                      type: "moveWidgetToPage",
                      widgetId: selected.id,
                      format,
                      page: target,
                    });
                    onPage(target);
                  }}
                />
              </span>
            ) : null}
          </div>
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
              // Another slide's warning: that slide, with its widget.
              if (slideId !== slide.id) {
                dispatch({ type: "selectSlide", slideId });
                dispatch({ type: "selectWidget", widgetId });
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
