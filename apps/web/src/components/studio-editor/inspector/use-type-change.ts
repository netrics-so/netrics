"use client";
import { useRowsWidgetConsent } from "../shared/use-rows-consent";
import { requestSequence } from "@/lib/studio-rows";
import { addedMappings } from "@/lib/studio-tables";
import { useEffect, useRef, useState } from "react";
import { WIDGET_TYPES } from "@netrics/domain";
import { useLocale } from "@/lib/i18n/client";
import { convertWidget } from "@/lib/studio-inspector";
import { reviewConnectionIds } from "../shared/review-connections";
import type { WidgetPanelProps } from "./fields/widget-fields-props";

/**
 * A widget's type change (#948 review, #1022): the types offered and why
 * one is blocked; a rows type made only after the server's check and the
 * personal-field question; a newer choice, another widget or the
 * inspector gone drops a pending one; the mappings proposed for its table
 * come along into the filters as they are when it lands.
 */
export function useTypeChange({
  widget,
  metrics,
  images,
  goals,
  dispatch,
  connections,
  models,
  tables,
  dataFilters,
  workspaceId,
}: WidgetPanelProps) {
  const locale = useLocale();
  const context = {
    models,
    metrics,
    imageIds: images.map((image) => image.id),
    locale,
    goals: goals ?? [],
    reviewConnectionIds: reviewConnectionIds(connections),
    filters: dataFilters ?? [],
    tables: tables ?? [],
  };
  const options = WIDGET_TYPES.map((type) => ({
    type,
    made: convertWidget(widget, type, context),
  }));
  // A rows widget is made only after the confirmation of the personal
  // fields it shows, which the server checks first (#948 review); cancel
  // keeps the widget as it is.
  const { prepare, dialog } = useRowsWidgetConsent(
    workspaceId,
    dataFilters ?? [],
    tables ?? [],
    models ?? [],
  );
  // A newer type choice, or another widget, makes a pending one moot
  // (#948 review).
  const [sequence] = useState(requestSequence);
  const selected = useRef(widget.id);
  useEffect(() => {
    selected.current = widget.id;
  });
  // The inspector gone (another slide, nothing selected): a pending
  // change is dropped (#1022).
  useEffect(() => () => void sequence.next(), [sequence]);
  const changeType = async (made: {
    widget: import("@/lib/studio-document").NewWidget;
    filters?: import("@netrics/domain").DashboardDataFilter[];
  }) => {
    const token = sequence.next();
    const target = widget.id;
    const current = () =>
      sequence.isLatest(token) && selected.current === target;
    const next = await prepare(made.widget, current);
    if (!next || !current()) return;
    // The mappings proposed for its table come along, into the filters as
    // they are when the change is made (#948 review).
    const added = made.filters
      ? addedMappings(dataFilters ?? [], made.filters)
      : [];
    dispatch({
      type: "changeWidgetType",
      widgetId: widget.id,
      widget: next,
      ...(added.length ? { addMappings: added } : {}),
    });
  };
  const blocked = options.filter(
    (option) => option.type !== widget.type && "reason" in option.made,
  );
  return { options, blocked, changeType, sequence, dialog };
}
