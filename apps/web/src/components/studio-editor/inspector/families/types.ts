import type { ReactNode, Dispatch } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import type { WidgetType } from "@netrics/domain";

import type { StudioAction } from "@/lib/studio-document";

import type { StudioContextValue } from "../../context/studio-context";

/*
 * A widget family: what the widget inspector's Data (or Content) and
 * Style tabs draw for one widget type, as an ordered list of groups. One
 * module per type (`families/<type>.tsx`), all of them in one registry
 * (`families/index.ts`); the tab table (`widget-tabs.ts`) is read from
 * it. The Type field, the Title and the Layout tab are the inspector's
 * own and in no family.
 */

/** The widget of type `T`. */
export type WidgetOf<T extends WidgetType> = Extract<
  DashboardWidget,
  { type: T }
>;

/**
 * A group of fields, named as the inspector drew them before the families
 * were typed: a misspelt id does not compile.
 */
export type GroupId =
  // The metric family (metric, line, bar, table), gauge and review.
  | "binding"
  | "grouping"
  | "exclusions"
  | "style"
  // Compare.
  | "compare"
  | "compareFormat"
  | "saveMeasure"
  | "compareChange"
  // Gauge.
  | "goal"
  // Latest review.
  | "review"
  | "reviewFilters"
  | "hideReview"
  | "reviewStyle"
  // Status board.
  | "sources"
  | "showAge"
  // Measure.
  | "measure"
  | "view"
  | "formats"
  // Latest items, rows and state.
  | "items"
  | "itemsStyle"
  | "rows"
  | "rowsStyle"
  | "state"
  | "stateStyle"
  // Text, clock, countdown and image.
  | "text"
  | "textStyle"
  | "clock"
  | "clockStyle"
  | "countdown"
  | "countdownStyle"
  | "image"
  | "imageStyle";

/** What a change of a widget's type-specific options may hold. */
export type WidgetOptionsPatch<T extends WidgetType> = Partial<
  WidgetOf<T>["options"]
>;

/** What a family's groups draw from: the widget and the Studio. */
export type FamilyContext<T extends WidgetType> = {
  widget: WidgetOf<T>;
  /** The slide the widget is on (its held texts are kept there). */
  slideId: string;
  dispatch: Dispatch<StudioAction>;
  /**
   * Merges `patch` into the widget's options: the inspector's one
   * `updateWidgetOptions`, an undo step of its own; `step` "typing" says
   * a change comes from typing, whose keystrokes join one step. A property,
   * not a method: its parameter is checked strictly, so no context of
   * another type's options is taken for this one.
   */
  updateOptions: (patch: WidgetOptionsPatch<T>, step?: "typing") => void;
  /** Everything the Studio's context offers (`useStudio()`). */
  studio: StudioContextValue;
  /**
   * The inspector's removal notice with Undo (`useRemovalNotice`, held by
   * the region): it outlives a tab, the widget's fields and the selection,
   * so a removal made in them keeps its Undo.
   */
  removed(input: { text: string }): void;
};

/** One group of a family: its id and what it draws. */
export type Group<T extends WidgetType> = {
  id: GroupId;
  render(ctx: FamilyContext<T>): ReactNode;
  /**
   * Kept when another widget is selected. Every other group is drawn
   * anew for another widget (its fields' held state belongs to the
   * widget it was typed for).
   */
  keptAcrossWidgets?: true;
};

/**
 * A group several types share (the metric family's, the exclusions): it
 * reads only `C`, what those types' contexts have in common, so it is a
 * `Group` of each of them.
 */
export type SharedGroup<C> = {
  id: GroupId;
  /**
   * A property, not a method: its parameter is checked strictly, so a
   * shared group cannot ask more of a context than every type's has.
   */
  render: (ctx: C) => ReactNode;
};

/** A widget type's family: its first tab's name and its tabs' groups. */
export type Family<T extends WidgetType> = {
  /** The first tab's label: "Data", or "Content" for what is not data. */
  first: "data" | "content";
  data: Group<T>[];
  style: Group<T>[];
};
