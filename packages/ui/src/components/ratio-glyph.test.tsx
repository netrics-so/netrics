// @vitest-environment jsdom
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RatioGlyph } from "./ratio-glyph";

function glyph(ui: ReactElement) {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(ui),
    "text/html",
  );
  const svg = doc.querySelector<SVGElement>('[data-slot="ratio-glyph"]')!;
  const rect = svg.querySelector("rect")!;
  return {
    svg,
    width: Number(rect.getAttribute("width")),
    height: Number(rect.getAttribute("height")),
  };
}

describe("RatioGlyph", () => {
  it("9:16 is taller than wide; without label it is aria-hidden", () => {
    const { svg, width, height } = glyph(<RatioGlyph aspectRatio={9 / 16} />);
    expect(height).toBeGreaterThan(width);
    expect(width / height).toBeCloseTo(9 / 16, 2);
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.hasAttribute("role")).toBe(false);
  });

  it("16:9 and 21:9 are wider than tall, 1:1 square", () => {
    const wide = glyph(<RatioGlyph aspectRatio={16 / 9} />);
    expect(wide.width / wide.height).toBeCloseTo(16 / 9, 2);
    const cinema = glyph(<RatioGlyph aspectRatio={21 / 9} />);
    expect(cinema.width / cinema.height).toBeCloseTo(21 / 9, 2);
    const square = glyph(<RatioGlyph aspectRatio={1} />);
    expect(square.width).toBe(square.height);
  });

  it("draws an unusable ratio as a square instead of nothing", () => {
    for (const aspectRatio of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const { width, height } = glyph(<RatioGlyph aspectRatio={aspectRatio} />);
      expect(width).toBe(height);
    }
  });

  it("is an outline in the current text colour", () => {
    const { svg } = glyph(<RatioGlyph aspectRatio={4 / 3} />);
    const rect = svg.querySelector("rect")!;
    expect(rect.getAttribute("stroke")).toBe("currentColor");
    expect(rect.getAttribute("fill")).toBe("none");
  });

  it("with a label it is an image named by it", () => {
    const { svg } = glyph(<RatioGlyph aspectRatio={4 / 3} label="4:3" />);
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("4:3");
    expect(svg.hasAttribute("aria-hidden")).toBe(false);
  });

  it("passes native attributes to the svg", () => {
    const { svg } = glyph(
      <RatioGlyph aspectRatio={1} id="glyph" data-testid="format-glyph" />,
    );
    expect(svg.id).toBe("glyph");
    expect(svg.getAttribute("data-testid")).toBe("format-glyph");
  });

  it("3:4 is the 4:3 shape turned", () => {
    const tall = glyph(<RatioGlyph aspectRatio={3 / 4} />);
    const wide = glyph(<RatioGlyph aspectRatio={4 / 3} />);
    expect(tall.width).toBeCloseTo(wide.height, 3);
    expect(tall.height).toBeCloseTo(wide.width, 3);
  });

  it("keeps a flat shape's corners from turning into a capsule", () => {
    const doc = new DOMParser().parseFromString(
      renderToStaticMarkup(<RatioGlyph aspectRatio={21 / 9} />),
      "text/html",
    );
    const rect = doc.querySelector("rect")!;
    expect(Number(rect.getAttribute("rx"))).toBeLessThanOrEqual(
      Number(rect.getAttribute("height")) / 4,
    );
  });

  it("scroll: the scroll view's form, a tall page with a downward arrow", () => {
    const doc = new DOMParser().parseFromString(
      renderToStaticMarkup(<RatioGlyph scroll />),
      "text/html",
    );
    const svg = doc.querySelector('[data-slot="ratio-glyph"]')!;
    expect(svg.getAttribute("data-scroll")).toBe("");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    const rect = svg.querySelector("rect")!;
    expect(Number(rect.getAttribute("height"))).toBeGreaterThan(
      Number(rect.getAttribute("width")),
    );
    expect(svg.querySelector("path")!.getAttribute("stroke")).toBe(
      "currentColor",
    );
  });
});
