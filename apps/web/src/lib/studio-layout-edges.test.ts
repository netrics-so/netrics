import { describe, expect, it } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import {
  edgeLimits,
  heldLayoutTextFree,
  layoutFieldId,
  layoutTextKey,
  parseLayoutTextKey,
  withEdge,
} from "./studio-layout-edges";

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const text = (n: number, x: number): DashboardWidget =>
  ({
    type: "text",
    id: ID(n),
    x,
    y: 0,
    w: 4,
    h: 2,
    title: null,
    text: "Hello",
    options: { size: "body", align: "start" },
  }) as DashboardWidget;

describe("the Layout tab's edges", () => {
  it("a held number's key reads back; other keys do not", () => {
    expect(parseLayoutTextKey(layoutTextKey(ID(1), "9x16", "width"))).toEqual({
      widgetId: ID(1),
      format: "9x16",
      edge: "width",
    });
    expect(parseLayoutTextKey("field:dashboard:name")).toBeNull();
    expect(parseLayoutTextKey(`field:${ID(1)}:limit`)).toBeNull();
    expect(parseLayoutTextKey(`field:${ID(1)}:4x3:depth`)).toBeNull();
    expect(parseLayoutTextKey(`field:${ID(1)}:2x2:row`)).toBeNull();
  });

  it("field ids are per widget", () => {
    expect(layoutFieldId("column", ID(1))).not.toBe(
      layoutFieldId("column", ID(2)),
    );
  });

  it("an edge sets its own number only", () => {
    const place = { x: 2, y: 1, w: 4, h: 2 };
    expect(withEdge(place, "column", 5)).toEqual({ x: 4, y: 1, w: 4, h: 2 });
    expect(withEdge(place, "row", 1)).toEqual({ x: 2, y: 0, w: 4, h: 2 });
    expect(withEdge(place, "width", 6)).toEqual({ x: 2, y: 1, w: 6, h: 2 });
    expect(withEdge(place, "height", 3)).toEqual({ x: 2, y: 1, w: 4, h: 3 });
    expect(edgeLimits("column", "text", "16x9")).toEqual({ min: 1, max: 12 });
  });

  it("a held number is free once nothing refuses it, never while text, out of range or in the way", () => {
    const a = text(1, 0);
    const blocked = { widgets: [a, text(2, 4)] };
    const moved = { widgets: [a, text(2, 8)] };
    const free = (slide: typeof blocked, held: string) =>
      heldLayoutTextFree(slide, a, "16x9", null, "column", held);
    expect(free(blocked, "3")).toBe(false);
    expect(free(moved, "3")).toBe(true);
    expect(free(moved, "3x")).toBe(false);
    expect(free(moved, "")).toBe(false);
    expect(free(moved, "99")).toBe(false);
    // Still in the way of the moved widget (columns 9 to 12).
    expect(free(moved, "7")).toBe(false);
  });
});
