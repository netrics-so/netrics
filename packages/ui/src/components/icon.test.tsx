import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ICON_NAMES, Icon, type IconName } from "./icon";

describe("Icon", () => {
  it("renders a decorative 16 px Lucide glyph by default", () => {
    const html = renderToStaticMarkup(<Icon name="plus" />);
    expect(html).toMatch(/^<svg/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('width="16"');
    expect(html).toContain('height="16"');
  });

  it("takes the sizes of the scale", () => {
    for (const size of [14, 16, 18, 20] as const)
      expect(renderToStaticMarkup(<Icon name="plus" size={size} />)).toContain(
        `width="${size}"`,
      );
  });

  it("maps every name to a glyph of its own", () => {
    const glyphs = ICON_NAMES.map((name) =>
      renderToStaticMarkup(<Icon name={name} />),
    );
    for (const html of glyphs) expect(html).toMatch(/^<svg[^>]*>.+<\/svg>$/);
    expect(new Set(glyphs).size).toBe(ICON_NAMES.length);
  });

  // The Studio's names (spec "New and extended components"): its chrome's
  // glyphs (↶ ↷ ▶ ⚠) go, and every widget type has an icon of its own.
  const STUDIO_NAMES = [
    "undo",
    "redo",
    "play",
    "pause",
    "grip",
    "paste",
    "duplicate",
    "reset",
    "grid",
    "upload",
    "image",
    "panel-start",
    "panel-end",
    "fullscreen",
    "fullscreen-exit",
    "arrow-up",
    "arrow-down",
    "align-start",
    "align-center",
    "align-end",
    "filter",
    "widget-metric",
    "widget-line",
    "widget-bar",
    "widget-image",
    "widget-text",
    "widget-clock",
    "widget-table",
    "widget-status",
    "widget-compare",
    "widget-countdown",
    "widget-gauge",
    "widget-review",
    "widget-measure",
    "widget-items",
    "widget-state",
    "widget-rows",
  ] as const;

  it("every new name renders", () => {
    const names: readonly string[] = ICON_NAMES;
    for (const name of STUDIO_NAMES) {
      expect(names, name).toContain(name);
      expect(
        renderToStaticMarkup(<Icon name={name as IconName} />),
        name,
      ).toMatch(/^<svg[^>]*>.+<\/svg>$/);
    }
  });
});
