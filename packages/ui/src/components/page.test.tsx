import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Page, PAGE_SCROLL_CONTAINER } from "./page";

describe("Page", () => {
  it("holds the page, capped at 1180 px by default", () => {
    const html = renderToStaticMarkup(
      <Page>
        <p>Body</p>
      </Page>,
    );
    expect(html).toMatch(/^<div data-slot="page" data-width="default"/);
    expect(html).toContain("[--page-max:1180px]");
    expect(html).toContain("<p>Body</p>");
  });

  it("is not capped with width full", () => {
    const html = renderToStaticMarkup(
      <Page width="full">
        <p>Body</p>
      </Page>,
    );
    expect(html).toContain('data-width="full"');
    expect(html).toContain("[--page-max:none]");
  });

  it("fill: as tall as its scroll container, the last part takes what is left", () => {
    const html = renderToStaticMarkup(
      <Page width="full" fill>
        <p>Head</p>
        <div>Panes</div>
      </Page>,
    );
    expect(html).toContain('data-fill="true"');
    expect(html).toMatch(/class="[^"]*\bh-full\b/);
    expect(html).toContain("[&amp;&gt;:last-child]:flex-1");
    // Not by default: a page as tall as its content.
    expect(
      renderToStaticMarkup(
        <Page>
          <p>Body</p>
        </Page>,
      ),
    ).not.toMatch(/\bh-full\b|data-fill/);
  });

  it("adds no padding of its own: the scroll container owns it", () => {
    const html = renderToStaticMarkup(
      <Page>
        <p>Body</p>
      </Page>,
    );
    expect(html).not.toMatch(/class="[^"]*\b(p|px|py|pt)-\d/);
  });
});

describe("PAGE_SCROLL_CONTAINER", () => {
  it("pads 28/32 px, 20/16 px on phones, through the bleed variables", () => {
    expect(PAGE_SCROLL_CONTAINER).toContain("[--page-pad-x:2rem]");
    expect(PAGE_SCROLL_CONTAINER).toContain("[--page-pad-y:1.75rem]");
    expect(PAGE_SCROLL_CONTAINER).toContain("max-phone:[--page-pad-x:1rem]");
    expect(PAGE_SCROLL_CONTAINER).toContain("max-phone:[--page-pad-y:1.25rem]");
    expect(PAGE_SCROLL_CONTAINER).toContain("px-(--page-pad-x)");
    expect(PAGE_SCROLL_CONTAINER).toContain("py-(--page-pad-y)");
  });

  it("keeps focused elements and anchor targets clear of the pinned bar", () => {
    expect(PAGE_SCROLL_CONTAINER).toContain(
      "has-[[data-slot=page-bar]]:scroll-pt-16",
    );
  });

  it("does not stretch a child that is only for assistive technology (sr-only): it would widen the shell (stage 5, Task 13)", async () => {
    const html = renderToStaticMarkup(
      <Page>
        <div className="sr-only" aria-live="polite" />
        <p>Body</p>
      </Page>,
    );
    const classes = html.match(/^<div[^>]* class="([^"]*)"/)![1]!.split(" ");
    const stretch = classes.filter((name) => name.endsWith(":w-full"));
    expect(stretch).toHaveLength(1);
    expect(stretch[0]).toContain(":not(.sr-only)");
  });
});
