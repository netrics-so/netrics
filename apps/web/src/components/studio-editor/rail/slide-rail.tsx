"use client";

import {
  useEffect,
  useId,
  useRef,
  type PointerEvent,
  type ReactNode,
} from "react";

import { STUDIO_LIMITS, type Locale, type ScreenFormat } from "@netrics/domain";
import { Icon } from "@netrics/ui/components/icon";
import { iconButtonClasses } from "@netrics/ui/components/icon-button";
import { useStageFrameLayout } from "@netrics/ui/components/stage-frame";
import { TextLink } from "@netrics/ui/components/text-link";
import type { SlideColors } from "@netrics/ui/components/slide-thumbnail";
import { DisabledReason } from "@netrics/ui/lib/disabled-reason-tooltip";

import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { slideDrawing } from "@/lib/screens";
import {
  reorderTarget,
  type StudioAction,
  type StudioSlide,
} from "@/lib/studio-document";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import { useTargetName } from "../stage/format-tabs";
import { useRemovalNotice } from "../session/use-removal-notice";
import { reviewConnectionIds } from "../inspector/fields/review-fields";
import { AddWidget } from "./add-widget";
import { SlideRow } from "./slide-row";
import { useSlideReorder } from "./use-slide-reorder";

const NO_COUNTS: ReadonlyMap<string, number> = new Map();

/** Seconds one round of the visible slides takes. */
export function rotationSeconds(
  slides: ReadonlyArray<Pick<StudioSlide, "enabled" | "durationSeconds">>,
  defaultSeconds: number,
): number {
  const fallback = Number.isFinite(defaultSeconds) ? defaultSeconds : 0;
  return slides
    .filter((slide) => slide.enabled)
    .reduce((sum, slide) => sum + (slide.durationSeconds ?? fallback), 0);
}

/** "20 s", "1 min 20 s": the length of a rotation. */
export function rotationText(length: number, locale: Locale): string {
  const t = webTranslator(locale, "studio.rail");
  const total = Number.isFinite(length) ? Math.max(0, Math.round(length)) : 0;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return total < 60
    ? t("total", { seconds: total })
    : seconds === 0
      ? t("totalWholeMinutes", { minutes })
      : t("totalMinutes", { minutes, seconds });
}

export type SlideRailProps = {
  slides: StudioSlide[];
  selectedSlideId: string;
  /** The theme's colours, for the thumbnails. */
  colors: SlideColors;
  /** The format the slides are designed in (the thumbnails' grid). */
  primaryFormat: ScreenFormat;
  defaultSeconds: number;
  slidesWithProblems: ReadonlySet<string>;
  /** Labels cut off on TVs, per slide id (#241). */
  unreadableCounts?: ReadonlyMap<string, number>;
  dispatch: (action: StudioAction) => void;
  /**
   * Deletes the slide, with its notice and Undo (no question, call 7):
   * called in the key's or the menu item's own event handler.
   */
  onDelete: (slideId: string) => void;
  /** The rail is compact (88 px): behaviour only, see SlideRow. */
  compact: boolean;
  /** At the rail's foot: adding a widget, or why not here. */
  foot?: ReactNode;
};

/**
 * The slides rail (spec "The slides rail", ADR 0015 §9): the head with
 * the count, the rotation's length and Add slide, then every slide in
 * rotation order (SlideRow), reordered by today's code
 * (`useSlideReorder`): Up, Down, Home and End move between rows, Enter
 * selects, Alt+Up and Alt+Down move the slide (announced), Delete and
 * Backspace delete it with a notice that offers Undo, and the focus goes
 * to the next row. The keys are the list's description.
 */
export function SlideRail({
  slides,
  selectedSlideId,
  colors,
  primaryFormat,
  defaultSeconds,
  slidesWithProblems,
  unreadableCounts = NO_COUNTS,
  dispatch,
  onDelete,
  compact,
  foot,
}: SlideRailProps) {
  const locale = useLocale();
  const t = useT("studio.rail");
  const keysId = useId();
  const reasonId = useId();
  // After a deletion the focus goes to the row now in its place.
  // Kept for the next change of the slides only: a deletion the reducer
  // refused (while a save runs) leaves nothing for a later edit.
  const focusAt = useRef<{ index: number; count: number } | null>(null);
  const remove = (slideId: string) => {
    focusAt.current = {
      index: slides.findIndex((slide) => slide.id === slideId),
      count: slides.length,
    };
    onDelete(slideId);
  };
  const {
    items,
    buttons,
    drag,
    setDrag,
    onItemKeyDown,
    onHandleDown,
    onHandleMove,
    onHandleUp,
  } = useSlideReorder({ slides, dispatch, onRequestDelete: remove });

  useEffect(() => {
    const pending = focusAt.current;
    if (!pending) return;
    focusAt.current = null;
    if (pending.index < 0 || slides.length >= pending.count) return;
    const next = slides[Math.min(pending.index, slides.length - 1)];
    if (next) buttons.current.get(next.id)?.focus();
  }, [slides, buttons]);

  const selectedIndex = Math.max(
    0,
    slides.findIndex((slide) => slide.id === selectedSlideId),
  );
  const selected = slides[selectedIndex];
  const full = slides.length >= STUDIO_LIMITS.slides;
  const fullReason = t("full", { max: STUDIO_LIMITS.slides });
  const total = rotationText(rotationSeconds(slides, defaultSeconds), locale);
  const addLabel = t("add");
  const moving =
    drag !== null && reorderTarget(drag.from, drag.insertAt) !== drag.from;

  return (
    <div
      data-testid="studio-rail"
      data-dragging={moving || undefined}
      className="flex min-h-full min-w-0 flex-col data-dragging:cursor-grabbing data-dragging:select-none"
    >
      <div className="sticky top-0 z-2 flex items-center gap-2 bg-surface px-3 pt-3 pb-2 @max-[159px]/stage-rail:justify-center @max-[159px]/stage-rail:px-2">
        {/* Compact: the head is the add button; these name the rail. */}
        <div className="min-w-0 flex-1 @max-[159px]/stage-rail:sr-only">
          <h2 className="m-0 text-sm leading-5 font-semibold text-ink">
            {t("title")}
          </h2>
          <p className="m-0 text-xs leading-4 text-ink-muted tabular-nums">
            {t("summary", { count: slides.length, total })}
          </p>
        </div>
        <DisabledReason
          reason={full ? fullReason : undefined}
          reasonId={reasonId}
          content={
            <span className="flex flex-col">
              <span>{addLabel}</span>
              <span className="font-normal">
                {full
                  ? fullReason
                  : t("summaryWords", { count: slides.length, total })}
              </span>
            </span>
          }
        >
          <button
            type="button"
            aria-label={addLabel}
            aria-disabled={full || undefined}
            aria-describedby={full ? reasonId : undefined}
            className={iconButtonClasses("ghost")}
            onClick={() => dispatch({ type: "addSlide" })}
          >
            <Icon name="plus" size={18} />
          </button>
        </DisabledReason>
      </div>
      <p id={keysId} hidden>
        {t("keys")}
      </p>
      <ol
        aria-describedby={keysId}
        className="m-0 flex list-none flex-col gap-1 px-2 pb-2"
      >
        {slides.map((slide, index) => {
          const insertAt = drag?.insertAt;
          const before = moving && insertAt === index && drag.from !== index;
          const after =
            moving && index === slides.length - 1 && insertAt === slides.length;
          const rowDrag = {
            onPointerDown: (event: PointerEvent<HTMLElement>) =>
              onHandleDown(event as PointerEvent<HTMLSpanElement>, index),
            onPointerMove: (event: PointerEvent<HTMLElement>) =>
              onHandleMove(event as PointerEvent<HTMLSpanElement>),
            onPointerUp: onHandleUp,
            onPointerCancel: () => setDrag(null),
          };
          return (
            <SlideRow
              key={slide.id}
              slide={slide}
              index={index}
              count={slides.length}
              selected={slide.id === selected?.id}
              seconds={slide.durationSeconds ?? defaultSeconds}
              problems={slidesWithProblems.has(slide.id)}
              cutOff={unreadableCounts.get(slide.id) ?? 0}
              drawing={slideDrawing(primaryFormat, colors, slide.widgets)}
              compact={compact}
              canAdd={!full}
              fullReason={fullReason}
              drop={before ? "before" : after ? "after" : null}
              moving={moving && drag.slideId === slide.id}
              itemRef={(element) => {
                if (element) items.current.set(slide.id, element);
                else items.current.delete(slide.id);
              }}
              buttonRef={(element) => {
                if (element) buttons.current.set(slide.id, element);
                else buttons.current.delete(slide.id);
              }}
              onSelect={() => {
                dispatch({ type: "selectSlide", slideId: slide.id });
                // The selected slide again: its settings in the inspector.
                if (slide.id === selected?.id)
                  dispatch({ type: "selectWidget", widgetId: null });
              }}
              onKeyDown={(event) => onItemKeyDown(event, index)}
              drag={rowDrag}
              onDuplicate={() =>
                dispatch({ type: "duplicateSlide", slideId: slide.id })
              }
              onMove={(to) => {
                dispatch({ type: "moveSlide", slideId: slide.id, to });
              }}
              onDelete={() => remove(slide.id)}
            />
          );
        })}
      </ol>
      {foot ? <div className="mt-auto px-2 pt-1 pb-2">{foot}</div> : null}
    </div>
  );
}

/**
 * The frame's rail (web UI redesign, stage 5, Task 10): the slides rail
 * on the Studio's contexts, with adding a widget at its foot while the
 * stage edits the primary format, and in its place the note that widgets
 * are added there with a way back to it.
 */
export function RailRegion() {
  const { workspaceId, catalogs, setIncoming } = useStudio();
  const {
    draft,
    slide,
    primaryFormat,
    theme,
    slidesWithProblems,
    unreadable,
    dispatch,
    format,
    catalog,
    tableCatalog,
    pickerMetrics,
    images,
    goals,
    addWidgetAsked,
  } = useStudioModelContext();
  const t = useT("studio.rail");
  const targetName = useTargetName();
  const { compactRail } = useStageFrameLayout();
  const removed = useRemovalNotice();
  const { tokens } = theme;
  const onPrimary = format.editing && format.customFormat === null;
  const foot = !slide ? null : onPrimary ? (
    <AddWidget
      models={catalog.models}
      tables={tableCatalog.tables}
      document={draft}
      slide={slide}
      metrics={pickerMetrics}
      imageIds={images.map((image) => image.id)}
      goals={goals}
      reviewConnectionIds={reviewConnectionIds(catalogs.connections)}
      dispatch={dispatch}
      showHeader={draft.settings.showHeader}
      primaryFormat={primaryFormat}
      onDragNew={setIncoming}
      workspaceId={workspaceId}
      asked={addWidgetAsked}
      compact={compactRail}
    />
  ) : (
    <p className="m-0 flex flex-col items-start gap-1 px-1 text-xs leading-4 text-ink-muted">
      {t("widgetsInPrimary")}
      <TextLink asChild size="small">
        <button
          type="button"
          className="cursor-pointer text-start"
          onClick={() => format.selectTarget(primaryFormat)}
        >
          {t("toPrimary", { name: targetName(primaryFormat).name })}
        </button>
      </TextLink>
    </p>
  );
  return (
    <SlideRail
      slides={draft.slides}
      selectedSlideId={slide?.id ?? ""}
      colors={{
        background: tokens.background,
        surface: tokens.surface,
        border: tokens.border,
        accent: tokens.accent,
      }}
      primaryFormat={primaryFormat}
      defaultSeconds={draft.settings.defaultSlideSeconds}
      slidesWithProblems={slidesWithProblems}
      unreadableCounts={unreadable.perSlide}
      dispatch={dispatch}
      onDelete={(slideId) => {
        dispatch({ type: "deleteSlide", slideId });
        removed({ text: t("deleted") });
      }}
      compact={compactRail}
      foot={foot}
    />
  );
}
