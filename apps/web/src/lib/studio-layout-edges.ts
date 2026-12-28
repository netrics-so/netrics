import type { DashboardWidget } from "@netrics/contracts";
import {
  SCREEN_FORMATS,
  STUDIO_MIN_WIDGET_SIZE,
  type ScreenFormat,
  type StudioPlacement,
} from "@netrics/domain";

import { placementBlocker, type PlacementBlocker } from "./studio-grid";
import {
  customLayoutOf,
  moveInLayout,
  type LayoutSlide,
} from "./studio-layouts";

// The Layout tab's four numbers (spec "The widget inspector", "Layout
// tab"), as pure functions: what each edge reads of a placement and sets
// in it, its limits, and why a number cannot be taken. The tab draws
// them; the inspector region asks the same question of a held number
// when the draft changes (another widget moved away).

export type LayoutEdge = "column" | "row" | "width" | "height";

export const LAYOUT_EDGES: readonly LayoutEdge[] = [
  "column",
  "row",
  "width",
  "height",
];

/** The registry key of a Layout number's held text, per widget and format. */
export function layoutTextKey(
  widgetId: string,
  format: ScreenFormat,
  edge: LayoutEdge,
): string {
  return `field:${widgetId}:${format}:${edge}`;
}

/**
 * A Layout number's element id, per widget (an issue's link finds the
 * field of its own widget, never another's).
 */
export function layoutFieldId(edge: LayoutEdge, widgetId: string): string {
  return `inspector-layout-${edge}-${widgetId}`;
}

/** A Layout number's key read back, or null for any other key. */
export function parseLayoutTextKey(
  key: string,
): { widgetId: string; format: ScreenFormat; edge: LayoutEdge } | null {
  const [field, widgetId, format, edge, ...rest] = key.split(":");
  if (field !== "field" || !widgetId || rest.length > 0) return null;
  if (!(LAYOUT_EDGES as readonly string[]).includes(edge ?? "")) return null;
  if (!format || !(format in SCREEN_FORMATS)) return null;
  return {
    widgetId,
    format: format as ScreenFormat,
    edge: edge as LayoutEdge,
  };
}

/** The number an edge shows for a placement (column and row count from 1). */
export function edgeValue(place: StudioPlacement, edge: LayoutEdge): number {
  switch (edge) {
    case "column":
      return place.x + 1;
    case "row":
      return place.y + 1;
    case "width":
      return place.w;
    case "height":
      return place.h;
  }
}

/** The placement with an edge's number set. */
export function withEdge(
  place: StudioPlacement,
  edge: LayoutEdge,
  value: number,
): StudioPlacement {
  const { x, y, w, h } = place;
  switch (edge) {
    case "column":
      return { x: value - 1, y, w, h };
    case "row":
      return { x, y: value - 1, w, h };
    case "width":
      return { x, y, w: value, h };
    case "height":
      return { x, y, w, h: value };
  }
}

/** The numbers an edge's field takes in a format. */
export function edgeLimits(
  edge: LayoutEdge,
  type: DashboardWidget["type"],
  format: ScreenFormat,
): { min: number; max: number } {
  const { columns, rows } = SCREEN_FORMATS[format];
  const minimum = STUDIO_MIN_WIDGET_SIZE[type];
  switch (edge) {
    case "column":
      return { min: 1, max: columns };
    case "row":
      return { min: 1, max: rows };
    case "width":
      return { min: Math.min(minimum.w, columns), max: columns };
    case "height":
      return { min: Math.min(minimum.h, rows), max: rows };
  }
}

/** Where a widget is placed in the format edited (`customFormat` or the primary). */
export function layoutPlace(
  slide: LayoutSlide,
  widget: DashboardWidget,
  primaryFormat: ScreenFormat,
  customFormat: ScreenFormat | null,
): StudioPlacement & { hidden?: boolean } {
  const custom = customFormat
    ? customLayoutOf(slide, primaryFormat, customFormat)
    : null;
  return custom?.placements.find((entry) => entry.id === widget.id) ?? widget;
}

/**
 * Why the widget cannot take `target` in the format edited, or null: in
 * a custom format its layout's rules, else the slide's (a widget may keep
 * its own size below today's minimum).
 */
export function layoutBlocker(
  slide: LayoutSlide & { widgets: readonly DashboardWidget[] },
  widget: DashboardWidget,
  primaryFormat: ScreenFormat,
  customFormat: ScreenFormat | null,
  target: StudioPlacement,
): PlacementBlocker | null {
  const custom = customFormat
    ? customLayoutOf(slide, primaryFormat, customFormat)
    : null;
  if (custom && customFormat) {
    const moved = moveInLayout(custom, widget.id, widget.type, customFormat, {
      kind: "place",
      placement: target,
    });
    if (moved.ok) return null;
    return moved.error.kind === "blocked"
      ? moved.error.blocker
      : { kind: "outside" };
  }
  const others = slide.widgets.filter((other) => other.id !== widget.id);
  const blocker = placementBlocker(target, widget.type, others, primaryFormat);
  const sameSize = target.w === widget.w && target.h === widget.h;
  return blocker?.kind === "tooSmall" && sameSize ? null : blocker;
}

/**
 * Whether a Layout number's held text is now a number the widget takes:
 * a whole number in the edge's limits that nothing refuses any more (the
 * widget in its way moved). Such a text holds nothing up: its refusal was
 * the only reason it was held.
 */
export function heldLayoutTextFree(
  slide: LayoutSlide & { widgets: readonly DashboardWidget[] },
  widget: DashboardWidget,
  primaryFormat: ScreenFormat,
  customFormat: ScreenFormat | null,
  edge: LayoutEdge,
  text: string,
): boolean {
  const held = text.trim();
  if (!/^\d+$/.test(held)) return false;
  const value = Number(held);
  const format = customFormat ?? primaryFormat;
  const { min, max } = edgeLimits(edge, widget.type, format);
  if (value < min || value > max) return false;
  const place = layoutPlace(slide, widget, primaryFormat, customFormat);
  if (place.hidden) return false;
  return (
    layoutBlocker(
      slide,
      widget,
      primaryFormat,
      customFormat,
      withEdge(place, edge, value),
    ) === null
  );
}
