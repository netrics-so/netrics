import {
  findOverlaps,
  isInsideFormatGrid,
  meetsMinimumSize,
  type ScreenFormat,
  type StudioPlacement,
} from "./studio-layout.js";

// Dashboard Studio model (ADR 0015 sections 1–4): what the server stores
// and validates. Placement rules, sizes and the tile migration's automatic
// layout live in studio-layout.ts (#215), shared with tvOS.

/** Widget types the server accepts. */
export const WIDGET_TYPES = [
  "metric",
  "line",
  "bar",
  "image",
  "text",
  "clock",
  "table",
  "status",
  "compare",
  "countdown",
  "gauge",
  "review",
  "measure",
  "items",
  "state",
  "rows",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/** Widgets that show a metric of a connection. */
export const DATA_WIDGET_TYPES = [
  "metric",
  "line",
  "bar",
  "table",
  "compare",
] as const;
export type DataWidgetType = (typeof DATA_WIDGET_TYPES)[number];

export function isDataWidgetType(type: string): type is DataWidgetType {
  return (DATA_WIDGET_TYPES as readonly string[]).includes(type);
}

/**
 * What a widget counts toward `STUDIO_LIMITS.dataWidgets`: one per metric
 * query, so a compare widget (numerator and denominator) counts twice and
 * a goal widget (its goal's metric) and a latest review (one small query)
 * once (ADR 0019 section 2); widgets without a metric count nothing.
 */
export function dataWidgetCost(type: string): number {
  if (type === "compare") return 2;
  if (type === "gauge" || type === "review" || type === "measure") return 1;
  // The latest items of a model: one grouped query (#810).
  if (type === "items") return 1;
  // The states of a model's items: one grouped query (#875).
  if (type === "state") return 1;
  // The rows of a table or model: one grouped query (#948).
  if (type === "rows") return 1;
  return isDataWidgetType(type) ? 1 : 0;
}

/**
 * Connectors whose connections keep review text (ADR 0019 sections 11 and
 * 12): a latest-review widget binds one of their connections; any other is
 * refused (`reviews_not_supported`).
 */
export const REVIEW_CONNECTOR_IDS = ["app-store-connect"] as const;

export function connectorHasReviews(connectorId: string): boolean {
  return (REVIEW_CONNECTOR_IDS as readonly string[]).includes(connectorId);
}

/** Review widget options' bounds (ADR 0019 section 12). */
export const REVIEW_MIN_RATING = { min: 1, max: 5, default: 1 } as const;

/** Server-validated limits; they bound payload size and query cost. */
export const STUDIO_LIMITS = {
  slides: 12,
  widgetsPerSlide: 16,
  dataWidgets: 48,
  textLength: 500,
  slideNameLength: 60,
  widgetTitleLength: 100,
} as const;

/** A slide background's dim overlay, in percent (ADR 0015). */
export const BACKGROUND_DIM = { min: 0, max: 80, default: 40 } as const;

/** How long a slide stays on screen (seconds). */
export const SLIDE_SECONDS = { min: 5, max: 3600, default: 20 } as const;

export const SLIDE_TRANSITIONS = ["none", "fade"] as const;
export type SlideTransition = (typeof SLIDE_TRANSITIONS)[number];

/** Settings of a new or migrated dashboard. */
export const DEFAULT_DASHBOARD_SETTINGS = {
  showHeader: true,
  autoAdvance: true,
  defaultSlideSeconds: SLIDE_SECONDS.default,
  transition: "fade",
} as const satisfies {
  showHeader: boolean;
  autoAdvance: boolean;
  defaultSlideSeconds: number;
  transition: SlideTransition;
};

/** Reading order on a slide: top to bottom, then left to right. */
export function compareReadingOrder(
  a: StudioPlacement,
  b: StudioPlacement,
): number {
  return a.y - b.y || a.x - b.x;
}

export type SlideLayoutProblem =
  "widget_out_of_bounds" | "widget_too_small" | "widgets_overlap";

/**
 * Why a slide's widgets cannot be placed as given, or null when they fit:
 * each inside the grid of `format` (the dashboard's primary format, ADR
 * 0017; 16x9 is the 12 × 8 grid), at least its type's minimum size, none
 * overlapping.
 */
export function slideLayoutProblem(
  widgets: ReadonlyArray<StudioPlacement & { type: WidgetType }>,
  format: ScreenFormat = "16x9",
): SlideLayoutProblem | null {
  if (!widgets.every((widget) => isInsideFormatGrid(widget, format))) {
    return "widget_out_of_bounds";
  }
  if (!widgets.every((widget) => meetsMinimumSize(widget.type, widget))) {
    return "widget_too_small";
  }
  return findOverlaps(widgets).length > 0 ? "widgets_overlap" : null;
}
