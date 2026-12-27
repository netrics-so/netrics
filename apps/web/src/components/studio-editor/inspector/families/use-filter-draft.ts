"use client";

import { useSyncExternalStore } from "react";

import type { DashboardWidget } from "@netrics/contracts";

import { formulaDraftKey, widgetName } from "@/lib/studio-document";

import type { StudioContextValue } from "../../context/studio-context";
import type { UnfinishedText } from "../../session/unfinished-texts";
import { widgetFilterId } from "../fields/widget-filter";

const noItems: readonly UnfinishedText[] = [];

/**
 * A measure's or rows widget's filter formula not yet applied: held as an
 * unfinished text (Save refuses on it, and its issue leads to the field),
 * per widget and type, so another type's editor never reads it (#948
 * review).
 */
export function useFilterDraft(
  widget: DashboardWidget,
  slideId: string,
  studio: StudioContextValue,
): {
  filterDraft: string | undefined;
  onFilterDraftChange(value: string | undefined): void;
} {
  const { unfinished, locale } = studio;
  const entries = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const key = formulaDraftKey(widget);
  return {
    filterDraft: entries.find((entry) => entry.key === key)?.text,
    onFilterDraftChange: (value) => {
      if (value === undefined) unfinished.clear(key);
      else
        unfinished.set({
          key,
          widgetId: widget.id,
          slideId,
          tab: "data",
          fieldId: widgetFilterId(widget.id),
          text: value,
          label: widgetName(widget, locale),
        });
    },
  };
}
