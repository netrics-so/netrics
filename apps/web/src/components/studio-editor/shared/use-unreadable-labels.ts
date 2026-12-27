"use client";
import { useMemo } from "react";
import type { WorkspaceMetric } from "@netrics/contracts";
import {
  countdownLabel,
  rowsWidgetLabel,
  isDataWidgetType,
  sourcesLabel,
} from "@netrics/domain";
import { dataWidgetLabel } from "@/components/studio/metric-widget";
import { gaugeLabel } from "@/lib/studio-gauge";
import { reviewLabel } from "@/components/studio/review-widget";
import { type StudioDocument } from "@/lib/studio-document";
import {
  unreadableCounts,
  unreadableLabels,
  type UnreadableLabel,
} from "@/lib/studio-readability";
import { metricKeyOf, type DataWidget } from "@/lib/studio-widgets";
import { useLocale } from "@/lib/i18n/client";

/**
 * Data widgets whose label is cut off on TVs, by widget id, and their
 * count per slide. Labels are the renderers' ("Downloads · Wurfel").
 */
export function useUnreadableLabels(
  document: StudioDocument,
  metrics: ReadonlyMap<string, WorkspaceMetric>,
  fontScale: number,
): {
  byWidget: ReadonlyMap<string, UnreadableLabel>;
  perSlide: ReadonlyMap<string, number>;
} {
  const locale = useLocale();
  return useMemo(() => {
    const labels = unreadableLabels(
      document,
      (widget) =>
        widget.type === "gauge"
          ? gaugeLabel(widget, locale)
          : widget.type === "review"
            ? reviewLabel(widget, locale)
            : isDataWidgetType(widget.type)
              ? dataWidgetLabel(
                  widget as DataWidget,
                  metrics.get(metricKeyOf(widget as DataWidget)),
                )
              : widget.type === "status"
                ? (widget.title ?? sourcesLabel(locale))
                : widget.type === "countdown"
                  ? countdownLabel(widget.title, locale)
                  : widget.type === "rows"
                    ? rowsWidgetLabel(widget.title, locale)
                    : "",
      fontScale,
      locale,
    );
    return {
      byWidget: new Map(labels.map((label) => [label.widgetId, label])),
      perSlide: unreadableCounts(labels),
    };
  }, [document, metrics, fontScale, locale]);
}
