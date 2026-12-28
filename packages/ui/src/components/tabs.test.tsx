import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  LinkTab,
  LinkTabs,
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

  it("shows a tab's count and an error mark that its name says in words", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="tables">
        <TabsList aria-label="Model">
          <TabsTrigger value="tables" count="2">
            Tables
          </TabsTrigger>
          <TabsTrigger value="measures" count="5" problem="needs attention">
            Measures
          </TabsTrigger>
          <TabsTrigger value="dimensions">Dimensions</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(html).toMatch(
      /role="tab"[^>]*>Tables<span data-slot="tabs-trigger-count"[^>]*>2<\/span><\/button>/,
    );
    const measures = /<button[^>]*>Measures.*?<\/button>/.exec(html)![0];
    expect(measures).toContain('data-slot="tabs-trigger-count"');
    expect(measures).toContain(">5</span>");
    // The mark is an icon (hidden) and words for assistive technology.
    expect(measures).toContain('data-slot="tabs-trigger-problem"');
    expect(measures).toContain('aria-hidden="true"');
    expect(measures).toContain('<span class="sr-only">needs attention</span>');
    // Without either, a tab is its label alone.
    expect(html).toMatch(/role="tab"[^>]*>Dimensions<\/button>/);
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

  it("a tab is 44 px high on phones, as a touch target (as LinkTab)", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">Edit</TabsTrigger>
          <TabsTrigger value="b" count="3">
            Preview
          </TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    const triggers = [
      ...html.matchAll(/<button[^>]*data-slot="tabs-trigger"[^>]*>/g),
    ].map((match) => match[0]);
    expect(triggers).toHaveLength(2);
    for (const trigger of triggers) {
      const classes = trigger.match(/class="([^"]*)"/)![1]!.split(/\s+/);
      expect(classes).toContain("max-phone:min-h-11");
      // The label stays centred in the taller box.
      expect(classes).toContain("inline-flex");
      expect(classes).toContain("items-center");
      // A short label ("A", "1") is still 44 px wide there, centred.
      expect(classes).toContain("max-phone:min-w-11");
      expect(classes).toContain("justify-center");
    }
  });

  it("keeps the selected tab's underline in forced colours: the system's Highlight", () => {
    const html = renderToStaticMarkup(
      <>
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">Edit</TabsTrigger>
          </TabsList>
        </Tabs>
        <LinkTabs label="Source">
          <LinkTab render={<a href="?tab=a" />} current>
            Overview
          </LinkTab>
        </LinkTabs>
      </>,
    );
    for (const tag of [
      html.match(/<button[^>]*data-slot="tabs-trigger"[^>]*>/)![0],
      html.match(/<a[^>]*data-slot="link-tab"[^>]*>/)![0],
    ]) {
      const classes = tag.match(/class="([^"]*)"/)![1]!.split(/\s+/);
      expect(classes).toContain(
        "forced-colors:after:[forced-color-adjust:none]",
      );
      expect(classes).toContain("forced-colors:after:bg-system-selected");
    }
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

describe("LinkTabs", () => {
  const links = (current: string) => (
    <LinkTabs label="Source" data-testid="tabs" aria-describedby="why">
      <LinkTab render={<a href="?" />} current={current === "overview"}>
        Overview
      </LinkTab>
      <LinkTab
        render={<a href="?tab=history" />}
        current={current === "history"}
        count="30"
        data-testid="history"
      >
        Sync history
      </LinkTab>
    </LinkTabs>
  );

  it("LinkTabs is a nav named by label", () => {
    const html = renderToStaticMarkup(links("overview"));
    expect(html).toMatch(/^<nav[^>]*aria-label="Source"/);
    expect(html).toMatch(/^<nav[^>]*data-slot="link-tabs"/);
    expect(html).toMatch(/^<nav[^>]*data-testid="tabs"/);
    expect(html).toMatch(/^<nav[^>]*aria-describedby="why"/);
    expect(html).not.toContain('role="tablist"');
    // The same look as TabsList: a hairline and a fade on each edge.
    expect(html).toMatch(
      /data-slot="link-tabs-list"[^>]*class="[^"]*\bborder-b\b[^"]*mask-image/,
    );
  });

  it('LinkTab current has aria-current="page" and no role', () => {
    const html = renderToStaticMarkup(links("history"));
    const anchors = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(anchors).toHaveLength(2);
    for (const anchor of anchors) {
      expect(anchor).not.toContain("role=");
      expect(anchor).not.toContain("aria-selected");
      expect(anchor).toContain('data-slot="link-tab"');
    }
    expect(anchors[0]).not.toContain("aria-current");
    expect(anchors[0]).toContain('href="?"');
    expect(anchors[1]).toContain('aria-current="page"');
    expect(anchors[1]).toContain('href="?tab=history"');
    expect(anchors[1]).toContain('data-testid="history"');
    // The count is part of the link, in tabular numerals.
    expect(html).toMatch(
      /<a [^>]*href="\?tab=history"[^>]*>Sync history<span[^>]*tabular-nums[^>]*>30<\/span><\/a>/,
    );
  });

  it("is 44 px high on phones, as a touch target", () => {
    const html = renderToStaticMarkup(links("overview"));
    expect(html).toMatch(
      /data-slot="link-tab"[^>]*class="[^"]*max-phone:min-h-11/,
    );
    // And at least as wide, whatever its label.
    expect(html).toMatch(
      /data-slot="link-tab"[^>]*class="[^"]*max-phone:min-w-11/,
    );
  });
});
