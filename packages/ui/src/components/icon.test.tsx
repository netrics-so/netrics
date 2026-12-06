import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ICON_NAMES, Icon } from "./icon";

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
});
