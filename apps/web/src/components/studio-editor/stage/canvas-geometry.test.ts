import { describe, expect, it } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { dragOutline, freeCells } from "./canvas-geometry";

// The canvas's geometry (web UI redesign, stage 5, Task 3): the grid's free
// cells under the widgets, and a drag's outline with whether it may land.

const metric = (id: string, x: number, y: number, w = 3, h = 2) =>
  ({
    type: "metric",
    id,
    x,
    y,
    w,
    h,
    title: id === "a" ? "Sales" : null,
  }) as DashboardWidget;

describe("freeCells", () => {
  it("lists the cells no widget covers, row by row, overlaps counted once", () => {
    expect(
      freeCells(
        [
          { x: 0, y: 0, w: 2, h: 1 },
          { x: 1, y: 0, w: 2, h: 2 },
        ],
        4,
        2,
      ),
    ).toEqual([
      { x: 3, y: 0 },
      { x: 0, y: 1 },
      { x: 3, y: 1 },
    ]);
  });

  it("ignores what lies outside the grid", () => {
    expect(freeCells([{ x: 3, y: 1, w: 5, h: 5 }], 4, 2)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
  });
});

describe("dragOutline", () => {
  const widgets = [metric("a", 0, 0), metric("b", 6, 0)];

  it("names the widget in the way of an overlap and blocks it", () => {
    expect(
      dragOutline(
        { widgetId: "b", placement: { x: 1, y: 0, w: 3, h: 2 } },
        widgets,
        "en",
      ),
    ).toEqual({
      placement: { x: 1, y: 0, w: 3, h: 2 },
      blocked: true,
      label: "3 × 2 · overlaps Sales (metric)",
    });
  });

  it("says column and row where it may go, ignoring the dragged widget itself", () => {
    expect(
      dragOutline(
        { widgetId: "b", placement: { x: 5, y: 0, w: 3, h: 2 } },
        widgets,
        "en",
      ),
    ).toEqual({
      placement: { x: 5, y: 0, w: 3, h: 2 },
      blocked: false,
      label: "3 × 2 · column 6, row 1",
    });
  });

  it("lets a widget already under its minimum move at its size, but not shrink below it", () => {
    const small = [metric("a", 0, 0), metric("c", 6, 4, 2, 1)];
    // Same size as now: a move is not refused for the size.
    expect(
      dragOutline(
        { widgetId: "c", placement: { x: 7, y: 4, w: 2, h: 1 } },
        small,
        "en",
      ).blocked,
    ).toBe(false);
    // A resize below the minimum is.
    expect(
      dragOutline(
        { widgetId: "a", placement: { x: 0, y: 0, w: 2, h: 2 } },
        small,
        "en",
      ).blocked,
    ).toBe(true);
  });

  it("is blocked outside the format's grid", () => {
    expect(
      dragOutline(
        { widgetId: "b", placement: { x: 4, y: 0, w: 3, h: 2 } },
        widgets,
        "en",
        "9x16",
      ).blocked,
    ).toBe(true);
  });
});
