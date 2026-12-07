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
});
