// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import { ConnectorMark } from "./connector-mark";

function parse(html: string) {
  const box = document.createElement("div");
  box.innerHTML = html;
  return box;
}

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script></svg>';

describe("ConnectorMark", () => {
  it("shows a logo as an image of the SVG, decorative, never inline markup (#965)", () => {
    const box = parse(renderI18n(<ConnectorMark name="Railway" logo={SVG} />));
    const img = box.querySelector("img");
    expect(img?.getAttribute("alt")).toBe("");
    expect(img?.getAttribute("src")).toMatch(/^data:image\/svg\+xml;/);
    // Nothing of the SVG is in the page itself.
    expect(box.querySelector("svg, script")).toBeNull();
    expect(box.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });

  it("puts the logo on a light plate in the dark theme only", () => {
    const box = parse(renderI18n(<ConnectorMark name="Railway" logo={SVG} />));
    const plate = box.firstElementChild!.className.split(" ");
    expect(plate).toContain("dark:bg-ink");
    expect(plate.some((name) => name.startsWith("bg-"))).toBe(false);
  });

  it("falls back to the initials without a logo", () => {
    for (const logo of [undefined, null, ""]) {
      const box = parse(
        renderI18n(<ConnectorMark name="Google Search Console" logo={logo} />),
      );
      expect(box.querySelector("img")).toBeNull();
      expect(box.textContent).toBe("GS");
      expect(box.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("shows a question mark for a connector with no usable name", () => {
    const box = parse(renderI18n(<ConnectorMark name="—" />));
    expect(box.textContent).toBe("?");
  });
});
