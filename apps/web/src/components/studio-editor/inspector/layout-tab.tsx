"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { NumberField } from "@netrics/ui/components/number-field";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { useState } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import {
  SCREEN_FORMATS,
  STUDIO_MIN_WIDGET_SIZE,
  type ScreenFormat,
  type StudioPlacement,
} from "@netrics/domain";

import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction, StudioSlide } from "@/lib/studio-document";
import { fitCheck } from "@/lib/studio-fit-check";
import { placementBlocker, type PlacementBlocker } from "@/lib/studio-grid";
import { customLayoutOf, moveInLayout } from "@/lib/studio-layouts";
import type { UnreadableLabel } from "@/lib/studio-readability";

import { useNumberText } from "./use-number-text";

type Edge = "column" | "row" | "width" | "height";

/*
 * The widget's Layout tab (spec "The widget inspector", "Layout tab"; web
 * UI redesign, stage 5, Task 13): its column and row, its width and
 * height, each change one `placeWidget` (in the format edited, #284),
 * refused with the field's error when it would overlap another widget or
 * leave the grid, and dispatching nothing then; in a custom format its
 * page, "Hide in this format" and "Looks good" on a flagged widget; the
 * fit check as a line with its icon.
 */
export function LayoutTab({
  widget,
  slide,
  primaryFormat,
  customFormat,
  dispatch,
  onPage,
  label,
  unreadable,
  fontScale,
  showHeader,
  timeZone,
}: {
  widget: DashboardWidget;
  slide: StudioSlide;
  primaryFormat: ScreenFormat;
  /** A format other than the primary, edited by hand, or null. */
  customFormat: ScreenFormat | null;
  dispatch: (action: StudioAction) => void;
  /** Shows a page of the custom format on the stage. */
  onPage?: (page: number) => void;
  /** The widget's label as screens draw it, for the fit check. */
  label: string;
  unreadable?: UnreadableLabel | undefined;
  fontScale: number;
  showHeader: boolean;
  timeZone?: string;
}) {
  const t = useT("studio.inspector");
  const locale = useLocale();
  const format = customFormat ?? primaryFormat;
  const custom = customFormat
    ? customLayoutOf(slide, primaryFormat, customFormat)
    : null;
  const own = custom?.placements.find((entry) => entry.id === widget.id);
  const place: StudioPlacement = own ?? widget;
  const { columns, rows } = SCREEN_FORMATS[format];
  const minimum = STUDIO_MIN_WIDGET_SIZE[widget.type];
  const [errors, setErrors] = useState<Partial<Record<Edge, string>>>({});

  /** Why `target` cannot be taken, or null. */
  function refusal(target: StudioPlacement): string | null {
    let blocker: PlacementBlocker | null;
    if (custom) {
      const moved = moveInLayout(custom, widget.id, widget.type, format, {
        kind: "place",
        placement: target,
      });
      blocker = moved.ok
        ? null
        : moved.error.kind === "blocked"
          ? moved.error.blocker
          : { kind: "outside" };
    } else {
      const others = slide.widgets.filter((other) => other.id !== widget.id);
      blocker = placementBlocker(target, widget.type, others, format);
      const sameSize = target.w === widget.w && target.h === widget.h;
      if (blocker?.kind === "tooSmall" && sameSize) blocker = null;
    }
    if (!blocker) return null;
    switch (blocker.kind) {
      case "overlap":
        return t("overlap");
      case "outside":
        return t("outside");
      case "tooSmall":
        return t("tooSmall", { w: blocker.minimum.w, h: blocker.minimum.h });
    }
  }

  const edges: Record<
    Edge,
    {
      value: number;
      min: number;
      max: number;
      apply(value: number): StudioPlacement;
    }
  > = {
    column: {
      value: place.x + 1,
      min: 1,
      max: columns,
      apply: (value) => ({ ...pick(place), x: value - 1 }),
    },
    row: {
      value: place.y + 1,
      min: 1,
      max: rows,
      apply: (value) => ({ ...pick(place), y: value - 1 }),
    },
    width: {
      value: place.w,
      min: Math.min(minimum.w, columns),
      max: columns,
      apply: (value) => ({ ...pick(place), w: value }),
    },
    height: {
      value: place.h,
      min: Math.min(minimum.h, rows),
      max: rows,
      apply: (value) => ({ ...pick(place), h: value }),
    },
  };

  const check = fitCheck({
    widget,
    label,
    unreadable,
    fontScale,
    showHeader,
    locale,
    ...(timeZone ? { timeZone } : {}),
  });

  return (
    <>
      <InspectorSection title={t("positionTitle")}>
        <div className="grid grid-cols-2 gap-3">
          {(["column", "row"] as const).map((edge) => (
            <EdgeField
              key={edge}
              edge={edge}
              widgetId={widget.id}
              slideId={slide.id}
              format={format}
              {...edges[edge]}
              error={errors[edge]}
              onTake={(value) => {
                const target = edges[edge].apply(value);
                const why = refusal(target);
                setErrors((before) => ({
                  ...before,
                  [edge]: why ?? undefined,
                }));
                if (why) return false;
                dispatch({
                  type: "placeWidget",
                  widgetId: widget.id,
                  placement: target,
                  ...(customFormat ? { format: customFormat } : {}),
                });
                return true;
              }}
            />
          ))}
        </div>
      </InspectorSection>
      <InspectorSection title={t("sizeTitle")}>
        <div className="grid grid-cols-2 gap-3">
          {(["width", "height"] as const).map((edge) => (
            <EdgeField
              key={edge}
              edge={edge}
              widgetId={widget.id}
              slideId={slide.id}
              format={format}
              {...edges[edge]}
              error={errors[edge]}
              onTake={(value) => {
                const target = edges[edge].apply(value);
                const why = refusal(target);
                setErrors((before) => ({
                  ...before,
                  [edge]: why ?? undefined,
                }));
                if (why) return false;
                dispatch({
                  type: "placeWidget",
                  widgetId: widget.id,
                  placement: target,
                  ...(customFormat ? { format: customFormat } : {}),
                });
                return true;
              }}
            />
          ))}
        </div>
      </InspectorSection>
      {custom && own && customFormat ? (
        <>
          {custom.pages > 1 && !own.hidden ? (
            <Field label={t("page")}>
              <Select
                value={String(own.page)}
                options={Array.from({ length: custom.pages }, (_, page) => ({
                  value: String(page),
                  label: t("pageOption", {
                    page: page + 1,
                    pages: custom.pages,
                  }),
                }))}
                onValueChange={(value) => {
                  const page = Number(value);
                  dispatch({
                    type: "moveWidgetToPage",
                    widgetId: widget.id,
                    format: customFormat,
                    page,
                  });
                  onPage?.(page);
                }}
              />
            </Field>
          ) : null}
          <Switch
            label={t("hideInFormat")}
            checked={own.hidden}
            onCheckedChange={(hidden) =>
              dispatch({
                type: "setWidgetHidden",
                widgetId: widget.id,
                format: customFormat,
                hidden,
              })
            }
          />
          {own.autoPlaced && !own.hidden ? (
            <div>
              <Button
                variant="secondary"
                size="small"
                icon="check"
                onClick={() =>
                  dispatch({
                    type: "confirmPlacement",
                    slideId: slide.id,
                    format: customFormat,
                    widgetId: widget.id,
                  })
                }
              >
                {t("looksGood")}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      {check ? (
        <p
          className={
            check.state === "cut"
              ? "m-0 flex min-w-0 items-start gap-2 text-[13px] leading-5 text-warn-ink"
              : "m-0 flex min-w-0 items-start gap-2 text-[13px] leading-5 text-ink-muted"
          }
          role={check.state === "fits" ? undefined : "status"}
        >
          <span className="flex h-5 shrink-0 items-center">
            <Icon
              name={
                check.state === "fits"
                  ? "check"
                  : check.state === "cut"
                    ? "warning"
                    : "info"
              }
              size={16}
            />
          </span>
          <span className="min-w-0 break-words">{check.text}</span>
        </p>
      ) : null}
    </>
  );
}

function pick(place: StudioPlacement): StudioPlacement {
  return { x: place.x, y: place.y, w: place.w, h: place.h };
}

/**
 * One of the four numbers: its text held while it is unfinished or
 * refused, its error under it.
 */
function EdgeField({
  edge,
  widgetId,
  slideId,
  format,
  value,
  min,
  max,
  error,
  onTake,
}: {
  edge: Edge;
  widgetId: string;
  slideId: string;
  format: ScreenFormat;
  value: number;
  min: number;
  max: number;
  error: string | undefined;
  /** Applies the number; false when it was refused. */
  onTake(value: number): boolean;
}) {
  const t = useT("studio.inspector");
  const id = `inspector-layout-${edge}`;
  const number = useNumberText({
    key: `field:${widgetId}:${format}:${edge}`,
    value,
    at: {
      widgetId,
      slideId,
      tab: "layout",
      fieldId: id,
      label: t(edge),
    },
  });
  return (
    <Field label={t(edge)} {...(error ? { error } : {})}>
      <NumberField
        id={id}
        value={value}
        min={min}
        max={max}
        step={1}
        text={number.text}
        onTextChange={number.onTextChange}
        onValueChange={(next) => {
          if (next === null) return;
          if (!onTake(next)) number.hold(String(next));
        }}
        labels={{ increment: t("increase"), decrement: t("decrease") }}
      />
    </Field>
  );
}
