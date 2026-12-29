import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SlideThumbnail, type SlideColors } from "./slide-thumbnail";

/** A dashboard theme's colours: data, as the API returns them. */
const DARK: SlideColors = {
  background: "#0b1020",
  surface: "#151b2e",
  border: "#2a3350",
  accent: "#7aa2f7",
};

/** The style attribute of the element with `slot`. */
function styleOf(html: string, slot: string): string {
  const tag = html.match(new RegExp(`<[^>]*data-slot="${slot}"[^>]*>`))?.[0];
  expect(tag, slot).toBeTruthy();
  return tag!.match(/style="([^"]*)"/)?.[1] ?? "";
}

describe("SlideThumbnail", () => {
  it("sets the colours as CSS variables and no colour class", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[{ left: 0, top: 0, width: 50, height: 50, kind: "chart" }]}
      />,
    );
    const style = styleOf(html, "slide-thumbnail");
    expect(style).toContain("--slide-background:#0b1020");
    expect(style).toContain("--slide-surface:#151b2e");
    expect(style).toContain("--slide-border:#2a3350");
    expect(style).toContain("--slide-accent:#7aa2f7");
    // The colours reach the drawing only through the variables.
    const classes = [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1]);
    for (const value of classes) {
      expect(value).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(value).not.toMatch(/\b(?:rgb|hsl|oklch)a?\(/i);
    }
    // Only the root carries colours inline.
    expect(html.match(/#0b1020/g)).toHaveLength(1);
  });

  it("without an accent draws the accent marks in the border colour", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={{ background: "#fff", surface: "#f4f4f4", border: "#ddd" }}
        stubs={[]}
      />,
    );
    expect(styleOf(html, "slide-thumbnail")).toContain("--slide-accent:#ddd");
  });

  it("a 16:9 slide fills the 16:9 box", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={[]} />,
    );
    const frame = styleOf(html, "slide-thumbnail-frame");
    expect(frame).toContain("width:100%");
    expect(frame).toContain("height:100%");
  });

  it("a 9:16 slide is letterboxed inside the 16:9 box", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail aspectRatio={9 / 16} colors={DARK} stubs={[]} />,
    );
    // The box keeps 16:9; the slide fills its height and (9/16)/(16/9)
    // of its width, centred.
    expect(html).toMatch(
      /data-slot="slide-thumbnail"[^>]*class="[^"]*aspect-video/,
    );
    const frame = styleOf(html, "slide-thumbnail-frame");
    expect(frame).toContain("height:100%");
    expect(frame).toContain(
      `width:${Number(((9 / 16 / (16 / 9)) * 100).toFixed(3))}%`,
    );
    expect(html).toMatch(
      /data-slot="slide-thumbnail-frame"[^>]*data-letterboxed="true"/,
    );
  });

  it("a format wider than 16:9 fills the width", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail aspectRatio={21 / 9} colors={DARK} stubs={[]} />,
    );
    const frame = styleOf(html, "slide-thumbnail-frame");
    expect(frame).toContain("width:100%");
    expect(frame).toContain(
      `height:${Number(((16 / 9 / (21 / 9)) * 100).toFixed(3))}%`,
    );
  });

  it("places each stub at its percent of the slide, with its kind", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[
          { left: 0, top: 0, width: 50, height: 25, kind: "bars" },
          { left: 50, top: 25, width: 25, height: 75, quiet: true },
        ]}
      />,
    );
    const stubs = [
      ...html.matchAll(/<span[^>]*data-slot="slide-thumbnail-stub"[^>]*>/g),
    ].map((m) => m[0]);
    expect(stubs).toHaveLength(2);
    expect(stubs[0]).toContain('data-kind="bars"');
    expect(stubs[0]).toContain("left:0%;top:0%;width:50%;height:25%");
    expect(stubs[1]).toContain('data-kind="plain"');
    expect(stubs[1]).toContain('data-quiet="true"');
    expect(stubs[1]).toContain("left:50%;top:25%;width:25%;height:75%");
  });

  it("no stubs renders the empty surface", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={[]} />,
    );
    expect(html).toContain('data-slot="slide-thumbnail-frame"');
    expect(html).not.toContain('data-slot="slide-thumbnail-stub"');
    expect(html).not.toContain('data-slot="slide-thumbnail-empty"');
  });

  it("markEmpty draws an empty slide as a dashed outline in the border colour, and only when it has no stubs", () => {
    const empty = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[]}
        markEmpty
      />,
    );
    const outline = empty.match(
      /<[^>]*data-slot="slide-thumbnail-empty"[^>]*>/,
    )?.[0];
    expect(outline).toBeTruthy();
    expect(outline).toContain("border-dashed");
    expect(outline).toContain("border-(--slide-border)");
    // In the small icon slot too.
    expect(
      renderToStaticMarkup(
        <SlideThumbnail
          aspectRatio={16 / 9}
          colors={DARK}
          stubs={[]}
          size="small"
          markEmpty
        />,
      ),
    ).toContain('data-slot="slide-thumbnail-empty"');
    // A slide with widgets is drawn as it is.
    const filled = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[{ left: 0, top: 0, width: 50, height: 50 }]}
        markEmpty
      />,
    );
    expect(filled).not.toContain('data-slot="slide-thumbnail-empty"');
  });

  it("is aria-hidden, also when a caller passes aria-hidden false", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[]}
        badge="3 slides"
        overlayLabel="Offline"
        aria-hidden={false}
      />,
    );
    expect(html).toMatch(/^<div[^>]*aria-hidden="true"/);
    expect(html).toContain("3 slides");
    expect(html).toContain("Offline");
  });

  it("shows a badge and an overlay label only when given", () => {
    const bare = renderToStaticMarkup(
      <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={[]} />,
    );
    expect(bare).not.toContain("slide-thumbnail-badge");
    expect(bare).not.toContain("slide-thumbnail-overlay");
    const both = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[]}
        badge="3 slides"
        overlayLabel="Offline"
      />,
    );
    expect(both).toMatch(/data-slot="slide-thumbnail-badge"[^>]*>3 slides</);
    expect(both).toMatch(/data-slot="slide-thumbnail-overlay"[^>]*>.*Offline/);
  });

  it("fills its container by default; small is the 40 px icon slot", () => {
    const fill = renderToStaticMarkup(
      <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={[]} />,
    );
    expect(fill).toMatch(
      /^<div[^>]*data-size="default"[^>]*class="[^"]*w-full/,
    );
    const small = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[]}
        size="small"
      />,
    );
    expect(small).toMatch(/^<div[^>]*data-size="small"[^>]*class="[^"]*w-10/);
  });

  it("passes native attributes to its root", () => {
    const html = renderToStaticMarkup(
      <SlideThumbnail
        aspectRatio={16 / 9}
        colors={DARK}
        stubs={[]}
        id="thumb"
        data-testid="dashboard-thumb"
        aria-describedby="x"
      />,
    );
    expect(html).toMatch(/^<div[^>]*id="thumb"/);
    expect(html).toMatch(/^<div[^>]*data-testid="dashboard-thumb"/);
    expect(html).toMatch(/^<div[^>]*aria-describedby="x"/);
  });
});
