"use client";

import { useCallback } from "react";

import type { IssueListItem } from "@netrics/ui/components/issue-list";
import { WIDGET_TYPES } from "@netrics/domain";

import { formulaDraftKey } from "@/lib/studio-document";

import { useUnfinishedRegistry } from "../context/studio-context";

/*
 * The Studio's unfinished texts (spec "Validation by state", my call 24):
 * what a field holds that is not a value yet (a partial currency code, a
 * typed number the field does not take, a filter formula not applied).
 * Kept in state per widget and field, not read from the page's markup, so
 * Save refuses while one is held (its banner lists them, and each item
 * leads to its field), the leave guard asks, and nothing is lost when the
 * field unmounts (another widget selected, the sheet collapsed, review
 * mode). A filter formula's draft lives here under its widget's
 * `formulaDraftKey`; every other entry's key starts with `field:`.
 */

/** The inspector's tabs (spec "The inspector"), where a field sits. */
export type InspectorTab =
  "data" | "style" | "layout" | "slide" | "filters" | "dashboard";

export type UnfinishedText = {
  /** `formulaDraftKey(widget)` for a formula, else `field:…`. */
  key: string;
  widgetId: string | null;
  slideId: string | null;
  tab: InspectorTab;
  /** The field's element id: the issue's link focuses it ("" for none). */
  fieldId: string;
  /** What the field holds. */
  text: string;
  /** The field's label, or for a formula the widget's name. */
  label: string;
  /**
   * The issue's own words when "Finish or clear “label”." would not help
   * (a countdown's date: clearing it is not a way out).
   */
  issue?: string;
  /**
   * Whether the field can still show for its widget as the draft has it
   * (a measure's format while it is a currency, "Maximum rows" while the
   * view has rows): false, true, or the field's element id where it has
   * moved (a table value's format follows its value when an earlier one
   * is removed, and back on Undo). An entry whose field cannot show is
   * dormant: it counts for nothing, so Save and Done never wait on a
   * field no link can reach, and it stays in the registry, so an Undo or
   * a later edit that brings the field back brings the text back.
   */
  live?: (widget: unknown) => boolean | string;
};

export type UnfinishedTexts = {
  set(entry: UnfinishedText): void;
  clear(key: string): void;
  /** Every entry of a widget (it was removed for good). */
  clearWidget(widgetId: string): void;
  readonly items: readonly UnfinishedText[];
  /** Called on every change; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
};

/** A new, empty registry (one per Studio). */
export function unfinishedTexts(): UnfinishedTexts {
  let items: readonly UnfinishedText[] = [];
  const listeners = new Set<() => void>();
  const change = (next: readonly UnfinishedText[]) => {
    if (next === items) return;
    items = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    set(entry) {
      const index = items.findIndex((item) => item.key === entry.key);
      const before = index >= 0 ? items[index]! : null;
      if (
        before &&
        (Object.keys(entry) as (keyof UnfinishedText)[]).every(
          (name) => before[name] === entry[name],
        )
      )
        return;
      change(
        index >= 0
          ? items.map((item, at) => (at === index ? entry : item))
          : [...items, entry],
      );
    },
    clear(key) {
      if (items.some((item) => item.key === key))
        change(items.filter((item) => item.key !== key));
    },
    clearWidget(widgetId) {
      if (items.some((item) => item.widgetId === widgetId))
        change(items.filter((item) => item.widgetId !== widgetId));
    },
    get items() {
      return items;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const TYPES: ReadonlySet<string> = new Set(WIDGET_TYPES);

/** Whether an entry is a filter formula's draft (its key is the widget's). */
export function isFormulaDraft(entry: UnfinishedText): boolean {
  const [id, type, ...rest] = entry.key.split(":");
  return rest.length === 0 && id === entry.widgetId && TYPES.has(type ?? "");
}

/**
 * The entries that still count: those of a widget the draft still has
 * (with the type a formula was typed for), those of a slide the draft
 * still has (a slide's own field, its duration), and those of neither
 * (the dashboard's). An entry whose widget or slide was deleted holds
 * nothing up; Undo brings it back with them.
 */
export function liveUnfinished(
  items: readonly UnfinishedText[],
  slides: readonly {
    id?: string;
    widgets: readonly { id: string; type: string }[];
  }[],
): UnfinishedText[] {
  const slideIds = new Set(slides.map((slide) => slide.id));
  const widgets = new Map(
    slides.flatMap((slide) =>
      slide.widgets.map((widget) => [widget.id, widget] as const),
    ),
  );
  const formulas = new Set(
    slides.flatMap((slide) => slide.widgets.map(formulaDraftKey)),
  );
  return items.flatMap((item) => {
    if (item.widgetId === null)
      return item.slideId === null || slideIds.has(item.slideId) ? [item] : [];
    if (isFormulaDraft(item)) return formulas.has(item.key) ? [item] : [];
    const widget = widgets.get(item.widgetId);
    if (!widget) return [];
    const live = item.live ? item.live(widget) : true;
    if (live === false) return [];
    // Where the field is now: its issue's link leads there.
    return [typeof live === "string" ? { ...item, fieldId: live } : item];
  });
}

/** The words an issue item takes ("studio.session"). */
type IssueWords = (
  key: "unfinished" | "unfinishedFormula",
  values: { label: string },
) => string;

/** The registry's entries as IssueList items: each leads to its field. */
export function unfinishedIssues(
  items: readonly UnfinishedText[],
  t: IssueWords,
): IssueListItem[] {
  return items.map((item) => ({
    id: `unfinished:${item.key}`,
    label:
      item.issue ??
      t(isFormulaDraft(item) ? "unfinishedFormula" : "unfinished", {
        label: item.label,
      }),
    ...(item.fieldId ? { target: item.fieldId } : {}),
  }));
}

/**
 * A field's handle on the registry: `report(entry)` holds its unfinished
 * text (call it with every change of the text, synchronously), `null`
 * clears it. Unmounting keeps it: the text stays held until the field
 * clears it or its widget goes. Outside the Studio it does nothing.
 */
export function useUnfinishedText(key: string): {
  report(entry: Omit<UnfinishedText, "key"> | null): void;
} {
  const registry = useUnfinishedRegistry();
  const report = useCallback(
    (entry: Omit<UnfinishedText, "key"> | null) => {
      if (!registry) return;
      if (entry) registry.set({ ...entry, key });
      else registry.clear(key);
    },
    [registry, key],
  );
  return { report };
}
