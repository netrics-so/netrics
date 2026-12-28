// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  EDGE_SCROLL_MAX_STEP,
  EDGE_SCROLL_ZONE,
  edgeScrollStep,
  verticalScroller,
} from "./studio-edge-scroll";

// The rail's scroll while a slide is dragged near its edges (#1455).

describe("edgeScrollStep", () => {
  it("scrolls toward the edge the pointer is near, faster the closer, not in between", () => {
    // A list from 100 to 500 px.
    expect(edgeScrollStep(300, 100, 500)).toBe(0);
    expect(edgeScrollStep(100 + EDGE_SCROLL_ZONE, 100, 500)).toBe(0);
    expect(edgeScrollStep(500 - EDGE_SCROLL_ZONE, 100, 500)).toBe(0);
    const near = edgeScrollStep(100 + EDGE_SCROLL_ZONE - 5, 100, 500);
    const nearer = edgeScrollStep(105, 100, 500);
    expect(near).toBeLessThan(0);
    expect(nearer).toBeLessThan(near);
    expect(edgeScrollStep(495, 100, 500)).toBeGreaterThan(0);
    // At or past the edge: the most per frame.
    expect(edgeScrollStep(40, 100, 500)).toBe(-EDGE_SCROLL_MAX_STEP);
    expect(edgeScrollStep(600, 100, 500)).toBe(EDGE_SCROLL_MAX_STEP);
  });

  it("a list lower than two zones splits itself between them; none has no zone", () => {
    expect(edgeScrollStep(110, 100, 140)).toBeLessThan(0);
    expect(edgeScrollStep(130, 100, 140)).toBeGreaterThan(0);
    expect(edgeScrollStep(100, 100, 100)).toBe(0);
  });
});

describe("verticalScroller", () => {
  it("is the nearest ancestor that scrolls and has more than it shows", () => {
    const outer = document.createElement("div");
    outer.style.overflowY = "auto";
    const inner = document.createElement("div");
    inner.style.overflowY = "auto";
    const item = document.createElement("li");
    inner.append(item);
    outer.append(inner);
    document.body.append(outer);
    const size = (element: HTMLElement, scroll: number, client: number) => {
      Object.defineProperty(element, "scrollHeight", { value: scroll });
      Object.defineProperty(element, "clientHeight", { value: client });
    };
    size(outer, 900, 300);
    // The inner one has nothing to scroll: the outer one scrolls.
    size(inner, 200, 200);
    expect(verticalScroller(item)).toBe(outer);
    expect(verticalScroller(null)).toBeNull();
    outer.remove();
  });
});
