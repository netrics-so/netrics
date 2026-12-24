"use client";
import { slideTargetId } from "./studio-targets";
import { useId, type ReactNode } from "react";
import {
  SCREEN_FORMATS,
  STUDIO_LIMITS,
  type Locale,
  type ScreenFormat,
  type ThemeTokens,
} from "@netrics/domain";
import {
  reorderTarget,
  type StudioAction,
  type StudioSlide,
} from "@/lib/studio-document";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { slideTitle } from "@/lib/studio-widgets";
import { useSlideReorder } from "./rail/use-slide-reorder";

/**
 * A slide as a small schematic: the theme's background with its widgets
 * as surface blocks. No live data, so a long rail stays cheap.
 */
export function SlideThumbnail({
  slide,
  tokens,
  primaryFormat = "16x9",
}: {
  slide: StudioSlide;
  tokens: ThemeTokens;
  /** The format the widgets are placed in: its grid and shape. */
  primaryFormat?: ScreenFormat;
}) {
  const { columns, rows, reference } = SCREEN_FORMATS[primaryFormat];
  const aspect = reference.width / reference.height;
  // As high as a 72 px wide 16:9 thumbnail, at most 72 px wide.
  const shape =
    primaryFormat === "16x9"
      ? {}
      : {
          width: `${Math.min(72, Math.round(40.5 * aspect * 10) / 10)}px`,
          aspectRatio: `${reference.width} / ${reference.height}`,
        };
  return (
    <span
      className="rail-thumb"
      aria-hidden="true"
      style={{
        background: tokens.background,
        borderColor: tokens.border,
        ...shape,
      }}
    >
      {slide.widgets.map((widget) => (
        <span
          key={widget.id}
          className="rail-thumb-widget"
          style={{
            left: `${(widget.x / columns) * 100}%`,
            top: `${(widget.y / rows) * 100}%`,
            width: `${(widget.w / columns) * 100}%`,
            height: `${(widget.h / rows) * 100}%`,
            background:
              widget.type === "text" || widget.type === "image"
                ? tokens.muted
                : tokens.surface,
            borderColor: tokens.border,
          }}
        />
      ))}
    </span>
  );
}

const NO_COUNTS: ReadonlyMap<string, number> = new Map();

/** "1 widget cut off", "2 widgets cut off" (labels or text). */
export function cutOffText(count: number, locale: Locale): string {
  return webTranslator(locale, "studio.rail")("cutOff", { count });
}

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

/**
 * The slide rail (ADR 0015, section 9; design 3b): every slide in rotation
 * order as a card, with the rotation's length in the head. A slide is
 * selected by click or Enter; Alt+Arrow keys move it, the drag handle
 * moves it with a pointer, and every move is announced. The selected
 * slide's settings are in the inspector (SlideSettings); `children` go
 * below the list (the add-widget chips).
 */
export function SlideRail({
  slides,
  selectedSlideId,
  tokens,
  defaultSeconds,
  slidesWithProblems,
  unreadableCounts = NO_COUNTS,
  dispatch,
  onRequestDelete,
  primaryFormat = "16x9",
  children,
}: {
  slides: StudioSlide[];
  selectedSlideId: string;
  tokens: ThemeTokens;
  defaultSeconds: number;
  slidesWithProblems: ReadonlySet<string>;
  /** Labels cut off on TVs, per slide id (#241). */
  unreadableCounts?: ReadonlyMap<string, number>;
  dispatch: (action: StudioAction) => void;
  /** Delete or Backspace on a slide: ask before deleting it. */
  onRequestDelete?: (slideId: string) => void;
  /** The format the slides are designed in (thumbnails). */
  primaryFormat?: ScreenFormat;
  /** Below the list: the add-widget chips. */
  children?: ReactNode;
}) {
  const locale = useLocale();
  const t = useT("studio.rail");
  const hintId = useId();
  const {
    items,
    buttons,
    drag,
    setDrag,
    onItemKeyDown,
    onHandleDown,
    onHandleMove,
    onHandleUp,
  } = useSlideReorder({
    slides,
    dispatch,
    ...(onRequestDelete ? { onRequestDelete } : {}),
  });

  const selectedIndex = Math.max(
    0,
    slides.findIndex((slide) => slide.id === selectedSlideId),
  );
  const selected = slides[selectedIndex];

  return (
    // Inside the frame's rail (<nav>, stage 5): a group, not a landmark.
    <div className="studio-rail flex-1" role="group" aria-label={t("title")}>
      <div className="rail-head">
        <div className="rail-head-title">
          <h2>{t("title")}</h2>
          <span className="rail-total">
            {t("totalPrefix", {
              total: rotationText(
                rotationSeconds(slides, defaultSeconds),
                locale,
              ),
            })}
          </span>
        </div>
        <button
          type="button"
          className="rail-add"
          onClick={() => dispatch({ type: "addSlide" })}
          disabled={slides.length >= STUDIO_LIMITS.slides}
          aria-label={t("add")}
          title={
            slides.length >= STUDIO_LIMITS.slides
              ? t("atMost", { max: STUDIO_LIMITS.slides })
              : undefined
          }
        >
          {t("addShort")}
        </button>
      </div>
      <p id={hintId} className="visually-hidden">
        {t("keyboardHelp")}
      </p>
      <ol className={drag ? "rail-list rail-list--dragging" : "rail-list"}>
        {slides.map((slide, index) => {
          const isSelected = slide.id === selected?.id;
          const title = slideTitle(slide, index, locale);
          const cutOff = unreadableCounts.get(slide.id);
          const seconds = slide.durationSeconds ?? defaultSeconds;
          const dropBefore =
            drag &&
            drag.insertAt === index &&
            reorderTarget(drag.from, index) !== drag.from;
          const dropAfter =
            drag &&
            index === slides.length - 1 &&
            drag.insertAt === slides.length &&
            drag.from !== slides.length - 1;
          return (
            <li
              key={slide.id}
              ref={(element) => {
                if (element) items.current.set(slide.id, element);
                else items.current.delete(slide.id);
              }}
              className={[
                "rail-item",
                isSelected ? "rail-item--selected" : "",
                slide.enabled ? "" : "rail-item--off",
                drag?.slideId === slide.id ? "rail-item--dragged" : "",
                dropBefore ? "rail-item--drop-before" : "",
                dropAfter ? "rail-item--drop-after" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className="rail-handle"
                aria-hidden="true"
                title={t("dragHandle")}
                onPointerDown={(event) => onHandleDown(event, index)}
                onPointerMove={onHandleMove}
                onPointerUp={onHandleUp}
                onPointerCancel={() => setDrag(null)}
              >
                ⋮⋮
              </span>
              <button
                type="button"
                id={slideTargetId(slide.id)}
                className="rail-select"
                ref={(element) => {
                  if (element) buttons.current.set(slide.id, element);
                  else buttons.current.delete(slide.id);
                }}
                aria-current={isSelected ? "true" : undefined}
                aria-describedby={hintId}
                aria-label={t("itemLabel", {
                  number: index + 1,
                  count: slides.length,
                  title,
                  seconds,
                  hidden: slide.enabled ? "no" : "yes",
                  problems: slidesWithProblems.has(slide.id) ? "yes" : "no",
                  cutOff: cutOff ?? 0,
                })}
                onClick={() => {
                  dispatch({ type: "selectSlide", slideId: slide.id });
                  // The selected slide again: its settings in the inspector.
                  if (isSelected) {
                    dispatch({ type: "selectWidget", widgetId: null });
                  }
                }}
                onKeyDown={(event) => onItemKeyDown(event, index)}
              >
                <SlideThumbnail
                  slide={slide}
                  tokens={tokens}
                  primaryFormat={primaryFormat}
                />
                <span className="rail-text">
                  <span className="rail-title">
                    {index + 1}. {title}
                  </span>
                  <span className="rail-seconds">
                    {t("seconds", { seconds })}
                  </span>
                </span>
                {!slide.enabled ||
                slidesWithProblems.has(slide.id) ||
                cutOff ? (
                  <span className="rail-meta">
                    {slide.enabled ? null : (
                      <span className="rail-hidden">{t("hidden")}</span>
                    )}
                    {slidesWithProblems.has(slide.id) ? (
                      <span className="rail-problem">⚠ {t("check")}</span>
                    ) : null}
                    {cutOff ? (
                      <span className="rail-unreadable">
                        {cutOffText(cutOff, locale)}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>

      {children ? <div className="rail-foot">{children}</div> : null}
    </div>
  );
}
