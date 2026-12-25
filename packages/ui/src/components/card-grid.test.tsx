import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CardGrid } from "./card-grid";
import { MediaCard } from "./media-card";

const EMPTY = <div data-testid="empty">No dashboards yet</div>;

function cards(n: number) {
  return Array.from({ length: n }, (_, i) => (
    <MediaCard
      key={i}
      media={<div />}
      title={`Dashboard ${i + 1}`}
      render={<a href={`/d/${i + 1}`} />}
    />
  ));
}

/** The class attribute of the root. */
function rootClass(html: string): string {
  return html.match(/^<[a-z]+[^>]*class="([^"]*)"/)?.[1] ?? "";
}

describe("CardGrid", () => {
  it("0 cards with empty renders the empty node and no list", () => {
    const html = renderToStaticMarkup(
      <CardGrid label="Dashboards" empty={EMPTY}>
        {[]}
      </CardGrid>,
    );
    expect(html).toContain('data-testid="empty"');
    expect(html).not.toMatch(/<ul\b/);
    expect(html).not.toMatch(/<li\b/);
    expect(html).toMatch(
      /^<div[^>]*data-slot="card-grid"[^>]*data-empty="true"/,
    );
  });

  it("0 cards without empty renders an empty list", () => {
    const html = renderToStaticMarkup(
      <CardGrid label="Dashboards">{[]}</CardGrid>,
    );
    expect(html).toMatch(/^<ul[^>]*aria-label="Dashboards"/);
    expect(html).not.toMatch(/<li\b/);
  });

  it("1 and 200 cards render that many items", () => {
    for (const n of [1, 200]) {
      const html = renderToStaticMarkup(
        <CardGrid label="Dashboards" empty={EMPTY}>
          {cards(n)}
        </CardGrid>,
      );
      expect(html).toMatch(/^<ul[^>]*data-slot="card-grid"/);
      expect(html).toMatch(/^<ul[^>]*aria-label="Dashboards"/);
      expect(html.match(/<li\b/g)).toHaveLength(n);
      expect(html.match(/<article\b/g)).toHaveLength(n);
      expect(html).not.toContain('data-testid="empty"');
    }
  });

  it("skips children that render nothing", () => {
    const html = renderToStaticMarkup(
      <CardGrid label="Dashboards" empty={EMPTY}>
        {null}
        {false}
        {cards(2)}
      </CardGrid>,
    );
    expect(html.match(/<li\b/g)).toHaveLength(2);
  });

  it("loading renders loadingCards skeleton cards with aria-busy", () => {
    const html = renderToStaticMarkup(
      <CardGrid label="Dashboards" loading loadingCards={4} empty={EMPTY}>
        {[]}
      </CardGrid>,
    );
    expect(html).toMatch(/^<ul[^>]*aria-busy="true"/);
    expect(html).toMatch(/^<ul[^>]*aria-label="Dashboards"/);
    expect(html.match(/data-slot="card-grid-skeleton"/g)).toHaveLength(4);
    expect(html).toContain('data-slot="skeleton"');
    expect(html).not.toContain('data-testid="empty"');
    // Six by default.
    const fallback = renderToStaticMarkup(
      <CardGrid label="Dashboards" loading>
        {cards(3)}
      </CardGrid>,
    );
    expect(fallback.match(/data-slot="card-grid-skeleton"/g)).toHaveLength(6);
    expect(fallback).not.toContain("<article");
  });

  it("the columns rule holds the minimum width and no breakpoint class", () => {
    const widths = {
      xsmall: "9rem",
      small: "14rem",
      medium: "18rem",
      large: "22rem",
    } as const;
    for (const [size, width] of Object.entries(widths)) {
      const html = renderToStaticMarkup(
        <CardGrid
          label="Dashboards"
          minColumnWidth={size as keyof typeof widths}
        >
          {cards(2)}
        </CardGrid>,
      );
      const classes = rootClass(html);
      expect(classes).toContain(
        `grid-cols-[repeat(auto-fill,minmax(min(${width},100%),1fr))]`,
      );
      expect(classes).not.toMatch(
        /(?:^|\s)(?:max-)?(?:phone|compact|narrow|wide|sm|md|lg|xl|min-\[[^\]]*\]|max-\[[^\]]*\]):/,
      );
    }
    // The default is small: two columns on a tablet, the pages' rule.
    expect(
      rootClass(
        renderToStaticMarkup(<CardGrid label="D">{cards(1)}</CardGrid>),
      ),
    ).toContain("minmax(min(14rem,100%),1fr)");
  });

  it("passes native attributes to its list, or to the empty box", () => {
    const list = renderToStaticMarkup(
      <CardGrid
        label="Dashboards"
        id="grid"
        data-testid="dashboards-grid"
        aria-describedby="count"
      >
        {cards(1)}
      </CardGrid>,
    );
    expect(list).toMatch(/^<ul[^>]*id="grid"/);
    expect(list).toMatch(/^<ul[^>]*data-testid="dashboards-grid"/);
    expect(list).toMatch(/^<ul[^>]*aria-describedby="count"/);
    const empty = renderToStaticMarkup(
      <CardGrid label="Dashboards" data-testid="dashboards-grid" empty={EMPTY}>
        {[]}
      </CardGrid>,
    );
    expect(empty).toMatch(/^<div[^>]*data-testid="dashboards-grid"/);
  });
});
