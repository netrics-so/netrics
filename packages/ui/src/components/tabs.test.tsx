import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  fadeEdges,
  revealScrollLeft,
} from "./tabs";

describe("Tabs", () => {
  it("renders a tab list with the default tab selected and its panel", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="overview">
        <TabsList aria-label="Source">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="history">Sync history</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">Overview panel</TabsContent>
        <TabsContent value="history">History panel</TabsContent>
      </Tabs>,
    );
    expect(html).toContain('role="tablist"');
    expect(html).toMatch(
      /<button[^>]*role="tab"[^>]*aria-selected="true"[^>]*>Overview</,
    );
    expect(html).toMatch(
      /<button[^>]*aria-selected="false"[^>]*>Sync history</,
    );
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain("Overview panel");
    expect(html).not.toContain("History panel");
  });

  it("marks a disabled tab and draws focus with the small radius", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b" disabled>
            B
          </TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(html).toMatch(
      /<button[^>]*(aria-disabled="true"|disabled="")[^>]*>B</,
    );
    expect(html).toMatch(
      /data-slot="tabs-trigger"[^>]*class="[^"]*\brounded-small\b/,
    );
  });

  it("fades the list's edges through a mask that follows data-fade-*", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(html).toMatch(/data-slot="tabs-list"[^>]*class="[^"]*mask-image/);
    expect(html).toContain("data-fade-start:");
    expect(html).toContain("data-fade-end:");
  });
});

describe("fadeEdges", () => {
  it("fades the side that has more content", () => {
    expect(
      fadeEdges({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300 }),
    ).toEqual({ start: false, end: false });
    expect(
      fadeEdges({ scrollLeft: 0, scrollWidth: 500, clientWidth: 300 }),
    ).toEqual({ start: false, end: true });
    expect(
      fadeEdges({ scrollLeft: 100, scrollWidth: 500, clientWidth: 300 }),
    ).toEqual({ start: true, end: true });
    expect(
      fadeEdges({ scrollLeft: 200, scrollWidth: 500, clientWidth: 300 }),
    ).toEqual({ start: true, end: false });
  });

  it("ignores sub-pixel remainders", () => {
    expect(
      fadeEdges({ scrollLeft: 0.4, scrollWidth: 300.6, clientWidth: 300 }),
    ).toEqual({ start: false, end: false });
  });
});

describe("revealScrollLeft", () => {
  const list = { scrollLeft: 0, clientWidth: 300 };
  it("keeps a visible tab where it is", () => {
    expect(
      revealScrollLeft(list, { offsetLeft: 20, offsetWidth: 80 }, 24),
    ).toBe(0);
  });

  it("scrolls a tab past the end into view, clear of the fade", () => {
    expect(
      revealScrollLeft(list, { offsetLeft: 280, offsetWidth: 100 }, 24),
    ).toBe(104);
  });

  it("scrolls a tab before the start into view", () => {
    expect(
      revealScrollLeft(
        { scrollLeft: 200, clientWidth: 300 },
        { offsetLeft: 50, offsetWidth: 80 },
        24,
      ),
    ).toBe(26);
  });

  it("never scrolls before 0", () => {
    expect(
      revealScrollLeft(
        { scrollLeft: 100, clientWidth: 300 },
        { offsetLeft: 10, offsetWidth: 80 },
        24,
      ),
    ).toBe(0);
  });
});
