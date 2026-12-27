// @vitest-environment jsdom
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { BarTitle } from "./bar-title";

afterEach(cleanup);

describe("BarTitle", () => {
  it("is the page's h1 by default, one cut line in the title type", () => {
    const html = renderToStaticMarkup(
      <BarTitle data-testid="t" aria-live="off">
        Quarterly revenue
      </BarTitle>,
    );
    expect(html).toMatch(/^<h1/);
    expect(html).toContain('data-testid="t"');
    expect(html).toContain('aria-live="off"');
    expect(html).toContain('data-slot="truncate"');
    const classes = html.match(/^<h1[^>]* class="([^"]*)"/)![1]!.split(" ");
    // A token type size, never a raw pixel one.
    expect(classes).toContain("text-title");
    expect(classes).toContain("font-semibold");
    expect(classes).toContain("text-ink");
    expect(classes.some((name) => /^text-\[/.test(name))).toBe(false);
  });

  it("takes a heading level and is a focus target with its ref", async () => {
    const ref = createRef<HTMLHeadingElement>();
    await mount(
      <BarTitle headingLevel={2} ref={ref} tabIndex={-1} id="title">
        Bar chart
      </BarTitle>,
    );
    const heading = document.getElementById("title")!;
    expect(heading.tagName).toBe("H2");
    expect(ref.current).toBe(heading);
    heading.focus();
    expect(document.activeElement).toBe(heading);
  });

  it("a description is a muted line under it; the layout class goes on the column", () => {
    const html = renderToStaticMarkup(
      <BarTitle description="3 slides · 1 min" className="flex-1">
        Slides
      </BarTitle>,
    );
    expect(html).toMatch(
      /^<div[^>]*data-slot="bar-title-group"[^>]*class="[^"]*flex-1/,
    );
    expect(html).toMatch(
      /<h1[^>]*>.*Slides.*<\/h1><p[^>]*>3 slides · 1 min<\/p>/,
    );
    expect(html.match(/<h1[^>]* class="([^"]*)"/)![1]).not.toContain("flex-1");
  });
});
