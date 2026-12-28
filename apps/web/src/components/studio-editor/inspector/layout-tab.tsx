"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import {
  NumberField,
  type NumberFieldChange,
} from "@netrics/ui/components/number-field";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";

import type { DashboardWidget } from "@netrics/contracts";
import type { ScreenFormat } from "@netrics/domain";

import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction, StudioSlide } from "@/lib/studio-document";
import { fitCheck } from "@/lib/studio-fit-check";
import { formatRatio } from "@/lib/studio-formats";
import {
  LAYOUT_EDGES,
  edgeLimits,
  edgeValue,
  layoutBlocker,
  layoutFieldId,
  layoutTextKey,
  withEdge,
  type LayoutEdge,
} from "@/lib/studio-layout-edges";
import { customLayoutOf } from "@/lib/studio-layouts";
import type { UnreadableLabel } from "@/lib/studio-readability";

import { heldNumber, useHeld } from "../session/use-held";

type Edge = LayoutEdge;

/** Whether a registry key is a Layout number's text in `format`. */
export function isLayoutTextIn(key: string, format: ScreenFormat): boolean {
  return LAYOUT_EDGES.some(
    (edge) => key.startsWith("field:") && key.endsWith(`:${format}:${edge}`),
  );
}

/*
 * The widget's Layout tab (spec "The widget inspector", "Layout tab"; web UI
 * redesign, stage 5): its column and row, its width and height, each change one
 * `placeWidget` (in the format edited, #284), refused with the field's error
 * when it would overlap another widget or leave the grid, and dispatching
 * nothing then; in a custom format its page, "Hide in this format" and "Looks
 * good" on a flagged widget; the fit check as a line with its icon.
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
  removed,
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
  /** The removal notice: hiding in a format is a removal, with Undo. */
  removed?: (input: { text: string }) => void;
}) {
  const t = useT("studio.inspector");
  const locale = useLocale();
  const format = customFormat ?? primaryFormat;
  const custom = customFormat
    ? customLayoutOf(slide, primaryFormat, customFormat)
    : null;
  const own = custom?.placements.find((entry) => entry.id === widget.id);
  const place = own ?? widget;

  /** Why the widget cannot take `edge` at `value`, or null. */
  function refusal(edge: Edge, value: number): string | null {
    const blocker = layoutBlocker(
      slide,
      widget,
      primaryFormat,
      customFormat,
      withEdge(place, edge, value),
    );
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
      {(
        [
          ["positionTitle", ["column", "row"]],
          ["sizeTitle", ["width", "height"]],
        ] as const
      ).map(([title, pair]) => (
        <InspectorSection key={title} title={t(title)}>
          <div className="grid grid-cols-2 gap-3">
            {pair.map((edge) => (
              <EdgeField
                key={edge}
                edge={edge}
                widgetId={widget.id}
                slideId={slide.id}
                format={format}
                value={edgeValue(place, edge)}
                {...edgeLimits(edge, widget.type, format)}
                // Hidden in this format: nothing to place.
                disabled={own?.hidden ?? false}
                refusalOf={(value) => refusal(edge, value)}
                onTake={(value, how) =>
                  dispatch({
                    type: "placeWidget",
                    widgetId: widget.id,
                    placement: withEdge(place, edge, value),
                    ...(customFormat ? { format: customFormat } : {}),
                    // Typed digits join one undo step (#1466); each step
                    // (the arrows, +, −) is its own.
                    ...(how === "typed" ? { step: "typing" as const } : {}),
                  })
                }
              />
            ))}
          </div>
        </InspectorSection>
      ))}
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
            id={`inspector-layout-hide-${widget.id}`}
            label={t("hideInFormat")}
            checked={own.hidden}
            onCheckedChange={(hidden) => {
              dispatch({
                type: "setWidgetHidden",
                widgetId: widget.id,
                format: customFormat,
                hidden,
              });
              if (hidden)
                removed?.({
                  text: t("widgetHidden", {
                    ratio: formatRatio(customFormat),
                  }),
                });
            }}
          />
          {own.autoPlaced && !own.hidden ? (
            <div>
              <Button
                variant="secondary"
                size="small"
                icon="check"
                onClick={() => {
                  dispatch({
                    type: "confirmPlacement",
                    slideId: slide.id,
                    format: customFormat,
                    widgetId: widget.id,
                  });
                  // The button goes once the placement is confirmed: the
                  // focus to the switch above it, not to the page.
                  document
                    .getElementById(`inspector-layout-hide-${widget.id}`)
                    ?.focus();
                }}
              >
                {t("looksGood")}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      {check ? (
        // Each state keeps an icon, so the words do not move as it
        // changes: a cut is a warning, the others a note (the info icon
        // in place of the tick); fits is said, not announced.
        <InlineMessage
          {...(check.state === "cut"
            ? { tone: "warn" as const }
            : { tone: "muted" as const, icon: true })}
          {...(check.state === "fits" ? {} : { live: "status" as const })}
        >
          {check.text}
        </InlineMessage>
      ) : null}
    </>
  );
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
  disabled,
  refusalOf,
  onTake,
}: {
  edge: Edge;
  widgetId: string;
  slideId: string;
  format: ScreenFormat;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  /** Why the widget cannot take this number here, or null. */
  refusalOf(value: number): string | null;
  /** Applies a number it can take (one placeWidget), typed or stepped. */
  onTake(value: number, how: NumberFieldChange): void;
}) {
  const t = useT("studio.inspector");
  const id = layoutFieldId(edge, widgetId);
  // A number the widget cannot take here is held as its number ("07"
  // as "7"), so its error shows with it.
  const number = useHeld({
    key: layoutTextKey(widgetId, format, edge),
    value,
    at: {
      widgetId,
      slideId,
      tab: "layout",
      fieldId: id,
      label: t(edge),
    },
    parse: (text, parsed: number | null) =>
      parsed !== null && parsed !== value && refusalOf(parsed)
        ? { ok: false, issue: null }
        : heldNumber()(text, parsed),
  });
  // The error goes with the held text, not with this component: shown
  // again after a reselection, gone with the text once the place is free
  // (the inspector region lets it go) or the text is given up.
  const held = number.text.trim();
  const error =
    held !== String(value) && /^\d+$/.test(held)
      ? (refusalOf(Number(held)) ?? undefined)
      : undefined;
  return (
    <Field label={t(edge)} {...(error ? { error } : {})}>
      <NumberField
        id={id}
        value={value}
        min={min}
        max={max}
        step={1}
        disabled={disabled}
        text={number.text}
        onTextChange={(text, parsed) =>
          number.onTextChange(
            parsed !== null && parsed !== value && refusalOf(parsed)
              ? String(parsed)
              : text,
            parsed,
          )
        }
        onValueChange={(next, how) => {
          if (next !== null && !refusalOf(next)) onTake(next, how);
        }}
        labels={{ increment: t("increase"), decrement: t("decrease") }}
      />
    </Field>
  );
}
