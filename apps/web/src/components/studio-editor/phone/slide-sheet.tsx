"use client";

import type { ReactNode, RefObject } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import { STUDIO_LIMITS, isDataWidgetType } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import { InspectorSection } from "@netrics/ui/components/inspector-section";

import { GuardedFlyout } from "@/components/guarded-flyout";
import { useLocale, useT } from "@/lib/i18n/client";
import { widgetName, type StudioSlide } from "@/lib/studio-document";
import { findMetric, labelPreview } from "@/lib/studio-inspector";
import type { DataWidget } from "@/lib/studio-widgets";

import { useStudio } from "../context/studio-context";

/*
 * Review mode's slide sheet (spec "Phone, below 720 px: review mode"; web
 * UI redesign, stage 5): a `GuardedFlyout` (a bottom sheet on a
 * phone) with the Slide tab's fields and a title per widget. Every change
 * goes into the draft as it is made, as in the inspector: Done closes,
 * nothing is saved until Save, and the flyout is never dirty on its own
 * (the Studio's leave guard covers the draft).
 */

/** A widget's title field: its type's icon and name, the default label as placeholder, the fit warning under it. */
function WidgetTitle({ widget }: { widget: DashboardWidget }) {
  const locale = useLocale();
  const panel = useT("studio.widgetPanel");
  const { dispatch, pickerMetrics, theme } = useStudio();
  const metric = isDataWidgetType(widget.type)
    ? findMetric(pickerMetrics, widget as DataWidget)
    : undefined;
  const preview = labelPreview(widget, metric, locale, theme.tokens.fontScale);
  const name = widgetName(widget, locale);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Field
        label={
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Icon name={`widget-${widget.type}`} size={16} />
            <span className="min-w-0 break-words">{name}</span>
          </span>
        }
        {...(preview
          ? { description: panel("shownAs", { label: preview.label }) }
          : {})}
      >
        <Input
          value={widget.title ?? ""}
          maxLength={STUDIO_LIMITS.widgetTitleLength}
          placeholder={preview?.defaultLabel || undefined}
          onChange={(event) =>
            dispatch({
              type: "updateWidget",
              widgetId: widget.id,
              patch: {
                title: event.target.value === "" ? null : event.target.value,
              },
            })
          }
        />
      </Field>
      {preview?.warning ? (
        <p
          role="status"
          className="m-0 flex min-w-0 items-start gap-2 text-[13px] leading-5 text-warn-ink"
        >
          <span className="flex h-5 shrink-0 items-center">
            <Icon name="warning" size={16} />
          </span>
          <span className="min-w-0 break-words">{preview.warning}</span>
        </p>
      ) : null}
    </div>
  );
}

/** The inspector's Slide tab of slide `slide`, at `index` (from 0). */
export type SlideTabSlot = (slide: StudioSlide, index: number) => ReactNode;

/**
 * The slide sheet of slide `slideId` (the one last opened: it shows while
 * the sheet closes), `open` or not. `onClose` closes it; the focus goes
 * back to `returnFocusTo` (the row's Edit button).
 */
export function SlideSheet({
  slideId,
  open,
  onClose,
  returnFocusTo,
  slideTab,
}: {
  slideId: string | null;
  open: boolean;
  onClose: () => void;
  returnFocusTo?: RefObject<HTMLElement | null>;
  /** The inspector's Slide tab for a slide (handed in by the Studio). */
  slideTab: SlideTabSlot;
}) {
  const t = useT("studio.review");
  const common = useT("common");
  const { draft } = useStudio();
  const index = draft.slides.findIndex((slide) => slide.id === slideId);
  const slide = index >= 0 ? draft.slides[index]! : null;
  return (
    <GuardedFlyout
      open={open && slide !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("sheetTitle", { number: index + 1 })}
      description={t("sheetText")}
      closeLabel={common("close")}
      {...(returnFocusTo ? { returnFocusTo } : {})}
      footer={<Button onClick={onClose}>{common("done")}</Button>}
    >
      {slide ? (
        <div className="flex min-w-0 flex-col gap-5">
          {slideTab(slide, index)}
          <InspectorSection title={t("widgetTitles")}>
            {slide.widgets.length === 0 ? (
              <p className="m-0 text-[13px] leading-5 text-ink-muted">
                {t("noWidgets")}
              </p>
            ) : (
              slide.widgets.map((widget) => (
                <WidgetTitle key={widget.id} widget={widget} />
              ))
            )}
          </InspectorSection>
        </div>
      ) : null}
    </GuardedFlyout>
  );
}
