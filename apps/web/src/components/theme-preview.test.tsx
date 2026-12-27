// @vitest-environment jsdom
import { readFileSync } from "node:fs";

import { BUILTIN_THEMES, THEME_FONT_SCALES } from "@netrics/domain";
import { afterEach, describe, expect, it } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import { ThemePreview } from "./theme-preview";

/*
 * The theme preview, a dashboard surface drawn by tv.css (#1256): its
 * frame is the app's (theme-preview-frame.tsx), and the High contrast
 * sample's second metric label kept being squashed by the lines under it.
 *
 * jsdom lays nothing out, so the label's box comes from a model of the
 * metric widget's flex column built from the rendered markup (its lines in
 * order, their inline styles, the root's line height) and from tv.css's
 * rules for them (sizes in cqw, gaps, paddings): the browser's rule that a
 * flex item with `overflow: hidden` may shrink below its content, and no
 * other, takes what does not fit.
 */

afterEach(() => {
  document.body.innerHTML = "";
});

const tv = readFileSync("apps/web/src/app/tv.css", "utf8");
const rules = tv.replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the rule whose selector list is exactly `selector`. */
function declarations(selector: string): Map<string, string> {
  for (const match of rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1]!.trim().replace(/\s+/g, " ") !== selector) continue;
    return new Map(
      match[2]!
        .split(";")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const colon = part.indexOf(":");
          return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
        }),
    );
  }
  throw new Error(`no rule ${selector} in tv.css`);
}

/** The cqw factor of a size: `3cqw` is 3, `calc(2.1cqw * var(--s))` 2.1. */
function cqw(value: string | undefined): number {
  const found = /([\d.]+)cqw/.exec(value ?? "");
  if (!found) throw new Error(`no cqw size in ${value}`);
  return Number(found[1]);
}

/** The surface roots' line height in tv.css, which a preview inherits. */
const ROOT_LINE_HEIGHT = 1.45;

/** The smallest preview the Themes page draws (a card, about 230 px). */
const SMALLEST = 230;

function renderPreview() {
  document.body.innerHTML = renderI18n(
    <ThemePreview tokens={BUILTIN_THEMES.high_contrast.tokens} />,
  );
  return document.querySelector<HTMLElement>(".theme-preview")!;
}

/**
 * The second metric's lines at `width` px and the theme's font scale: the
 * label's box against the line it needs, and the room every line needs
 * against the widget's.
 */
function secondMetric(root: HTMLElement, width: number, scale: number) {
  const preview = declarations(".theme-preview");
  const lineHeight = Number(
    root.style.lineHeight || preview.get("line-height") || ROOT_LINE_HEIGHT,
  );
  const border = /(\d+)px/.exec(preview.get("border") ?? "")?.[1];
  const edge = Number(border ?? 0);
  // The preview's padding resolves against its container (the frame,
  // as wide as the preview); its children's cqw against the preview.
  const padding = (cqw(preview.get("padding")) * width) / 100;
  const unit = (width - 2 * edge - 2 * padding) / 100;
  const height = (width * 9) / 16;
  const content = height - 2 * edge - 2 * padding;
  const header =
    cqw(declarations(".theme-preview-title").get("font-size")) *
    scale *
    unit *
    lineHeight;
  const grid = declarations(".theme-preview-grid");
  const row = (content - header - 2 * cqw(grid.get("gap")) * unit) / 2;
  const widget = declarations(".theme-preview-widget");
  const room = row - 2 * cqw(widget.get("padding")) * unit - 2; // its 1 px border
  const metric = root.querySelectorAll(".theme-preview-metric")[1]!;
  const lines = [...metric.children].map((line) => {
    const name = [...line.classList].find((c) => c.startsWith("tp-"))!;
    const own = declarations(`.theme-preview .${name}`);
    const shared = declarations(
      ".theme-preview .tp-up, .theme-preview .tp-down, .theme-preview .tp-warning",
    );
    const size =
      cqw(own.get("font-size") ?? shared.get("font-size")) * scale * unit;
    const style = (line as HTMLElement).style;
    return {
      name,
      need: size * Number(own.get("line-height") ?? lineHeight),
      // `overflow: hidden` makes an item's automatic minimum 0 (it can be
      // squashed); `flex: none` keeps it at its size.
      squashable:
        own.get("overflow") === "hidden" &&
        (style.flexShrink || own.get("flex-shrink") || "1") !== "0" &&
        !["none", "0 0 auto"].includes(style.flex || own.get("flex") || ""),
    };
  });
  const gaps = (lines.length - 1) * cqw(widget.get("gap")) * unit;
  const total = lines.reduce((sum, line) => sum + line.need, 0) + gaps;
  const over = Math.max(0, total - room);
  const squashable = lines
    .filter((line) => line.squashable)
    .reduce((sum, line) => sum + line.need, 0);
  const label = lines[0]!;
  const labelBox = label.squashable
    ? Math.max(0, label.need - (over * label.need) / squashable)
    : label.need;
  return { label, labelBox, total, room, height };
}

describe("ThemePreview", () => {
  it("the surface root carries no border", () => {
    // The frame around it is the app's (theme-preview-frame.tsx).
    expect(declarations(".theme-preview").has("border")).toBe(false);
    const root = renderPreview();
    expect(root.style.border).toBe("");
    expect(root.className).toBe("theme-preview");
  });

  it("the High contrast label is not clipped at the preview's smallest size", () => {
    const root = renderPreview();
    const scale = BUILTIN_THEMES.high_contrast.tokens.fontScale;
    const metric = secondMetric(root, SMALLEST, scale);
    expect(metric.label.name).toBe("tp-label");
    // The label's box is its whole line, inside the widget and so inside
    // the preview.
    expect(metric.labelBox).toBeCloseTo(metric.label.need, 5);
    expect(metric.labelBox).toBeLessThan(metric.room);
    expect(metric.room).toBeLessThan(metric.height);
  });

  // Every text size a theme can have, largest first.
  it.each([...THEME_FONT_SCALES].reverse())(
    "the label is not clipped at text size %s×",
    (scale) => {
      const metric = secondMetric(renderPreview(), SMALLEST, scale);
      expect(metric.labelBox).toBeCloseTo(metric.label.need, 5);
      expect(metric.labelBox).toBeLessThan(metric.room);
    },
  );

  it("every line of the sample fits at the built-in themes' text sizes", () => {
    const root = renderPreview();
    const scales = new Set(
      Object.values(BUILTIN_THEMES).map((theme) => theme.tokens.fontScale),
    );
    expect([...scales]).toContain(1.15);
    for (const scale of scales) {
      const metric = secondMetric(root, SMALLEST, scale);
      expect(metric.total, `${scale}`).toBeLessThanOrEqual(metric.room);
    }
  });
});
