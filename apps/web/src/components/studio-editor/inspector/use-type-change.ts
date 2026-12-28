"use client";
import { useRowsWidgetConsent } from "../shared/use-rows-consent";
import { useScopeNaming } from "../shared/use-scope-name";
import { requestSequence } from "@/lib/studio-rows";
import { addedMappings } from "@/lib/studio-tables";
import { useEffect, useRef, useState } from "react";
import { WIDGET_TYPES } from "@netrics/domain";
import { useLocale } from "@/lib/i18n/client";
import { convertWidget } from "@/lib/studio-inspector";
import { reviewConnectionIds } from "../shared/review-connections";
import type {
  DashboardWidget,
  Goal,
  PublishedModelCatalog,
  WorkspaceMetric,
} from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";
import type { StudioAction } from "@/lib/studio-document";
import type { BindableTable } from "@/lib/studio-tables";
import type { StudioConnection } from "@/lib/studio-widgets";
import type { PickableImage } from "../shared/studio-types";

/** What a type change reads: the widget and the Studio's lists. */
export type TypeChangeInput = {
  widget: DashboardWidget;
  workspaceId: string;
  metrics: readonly WorkspaceMetric[];
  images: PickableImage[];
  /** The workspace's goals (a type change to a gauge binds the first). */
  goals?: readonly Goal[];
  dispatch: (action: StudioAction) => void;
  /** The workspace's connections (a latest review needs one with reviews). */
  connections?: Readonly<Record<string, StudioConnection>>;
  models?: PublishedModelCatalog["models"];
  /** Tables a measure or rows widget may bind directly (#947). */
  tables?: readonly BindableTable[];
  dataFilters?: DashboardDataFilter[];
};

/**
 * A widget's type change (#948, #1022): the types offered and why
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
}: TypeChangeInput) {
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
  // fields it shows, which the server checks first (#948); cancel
  // keeps the widget as it is.
  const { prepare, dialog } = useRowsWidgetConsent(
    workspaceId,
    dataFilters ?? [],
    tables ?? [],
    models ?? [],
  );
  // A data widget is named by its metric's scope: in the change when the
  // session has read the resources, else into its step once read. The
  // change never waits for it.
  const naming = useScopeNaming(workspaceId, metrics, dispatch);
  // A newer type choice, or another widget, makes a pending one moot
  // (#948).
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
    // they are when the change is made (#948).
    const added = made.filters
      ? addedMappings(dataFilters ?? [], made.filters)
      : [];
    dispatch({
      type: "changeWidgetType",
      widgetId: widget.id,
      widget: naming.named(next),
      ...(added.length ? { addMappings: added } : {}),
    });
    naming.later(widget.id, next);
  };
  const blocked = options.filter(
    (option) => option.type !== widget.type && "reason" in option.made,
  );
  return { options, blocked, changeType, sequence, dialog };
}
