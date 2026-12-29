// @vitest-environment jsdom
import { act, useLayoutEffect } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount, press } from "../test/dom";

import { LinkTab, LinkTabs, Tabs, TabsList, TabsTrigger } from "./tabs";

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await cleanup();
});

/** Gives an element a box, as a laid-out browser would. */
function box(
  element: Element,
  values: Partial<
    Record<"offsetLeft" | "offsetWidth" | "clientWidth" | "scrollWidth", number>
  >,
) {
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(element, name, { configurable: true, value });
}

const list = (container: Element) =>
  container.querySelector<HTMLElement>('[data-slot="tabs-list"]')!;
const tab = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (element) => element.textContent === name,
  )!;

describe("Tabs in a browser without ResizeObserver", () => {
  it("still mounts, and its edges follow the scroll", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { container } = await mount(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">Overview</TabsTrigger>
          <TabsTrigger value="b">History</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(list(container)).not.toBeNull();
    expect(list(container).hasAttribute("data-fade-start")).toBe(false);
  });
});

describe("Tabs' keyboard", () => {
  it("moves with the arrow keys and jumps with Home and End, the choice left to activation", async () => {
    await mount(
      <Tabs defaultValue="overview">
        <TabsList aria-label="Source">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    await act(async () => tab("Overview").focus());
    await press("ArrowRight");
    expect(document.activeElement).toBe(tab("History"));
    // Moving does not choose (Enter or Space, a button's click, does).
    expect(tab("Overview").getAttribute("aria-selected")).toBe("true");
    await press("End");
    expect(document.activeElement).toBe(tab("Settings"));
    await press("Home");
    expect(document.activeElement).toBe(tab("Overview"));
    await press("ArrowLeft");
    // From the first, the arrow goes round to the last.
    expect(document.activeElement).toBe(tab("Settings"));
  });
});

describe("Tabs' edge fade and reveal", () => {
  /** A ResizeObserver that records what it watches (and never fires). */
  function stubResizeObserver() {
    const watched = new Set<Element>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(element: Element) {
          watched.add(element);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    return watched;
  }

  it("watches tabs added after mount, and fades for them at once", async () => {
    const watched = stubResizeObserver();
    const tabs = (names: string[]) => (
      <Tabs defaultValue="a">
        <TabsList aria-label="Source">
          {names.map((name) => (
            <TabsTrigger key={name} value={name}>
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    );
    const { container, rerender } = await mount(tabs(["a", "b"]));
    const row = list(container);
    box(row, { clientWidth: 300, scrollWidth: 300 });
    row.scrollLeft = 0;
    // A tab that arrives later makes the list overflow.
    box(row, { scrollWidth: 480 });
    await rerender(tabs(["a", "b", "c"]));
    await act(async () => {});
    expect(watched.has(tab("c"))).toBe(true);
    expect(row.hasAttribute("data-fade-end")).toBe(true);
  });

  it("shows a focused tab that is not selected whole, clear of the fade", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { container } = await mount(
      <Tabs defaultValue="a">
        <TabsList aria-label="Source">
          <TabsTrigger value="a">Overview</TabsTrigger>
          <TabsTrigger value="b">History</TabsTrigger>
          <TabsTrigger value="c">Settings</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    const row = list(container);
    box(row, { clientWidth: 300, scrollWidth: 600 });
    box(tab("Settings"), { offsetLeft: 480, offsetWidth: 120 });
    row.scrollLeft = 0;
    await act(async () => tab("Settings").focus());
    expect(tab("Settings").getAttribute("aria-selected")).toBe("false");
    expect(row.scrollLeft).toBe(300);
  });

  it("shows the selected tab before the browser paints the list", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    // Every list 300 px wide of 600; every tab 120 px, one after another.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.dataset.slot === "tabs-list" ? 300 : 0;
      },
    );
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.dataset.slot === "tabs-list" ? 600 : 0;
      },
    );
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(
      function (this: HTMLElement) {
        const siblings = [...(this.parentElement?.children ?? [])];
        return siblings.indexOf(this) * 120;
      },
    );
    // What the list's scroll is when the browser would paint: in a layout
    // effect after the list's own (later in the tree), before any
    // passive effect.
    let painted: number | null = null;
    function Paint() {
      useLayoutEffect(() => {
        painted = document.querySelector<HTMLElement>(
          '[data-slot="tabs-list"]',
        )!.scrollLeft;
      }, []);
      return null;
    }
    await mount(
      <Tabs defaultValue="e">
        <TabsList aria-label="Source">
          {["a", "b", "c", "d", "e"].map((name) => (
            <TabsTrigger key={name} value={name}>
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
        <Paint />
      </Tabs>,
    );
    // The fifth tab ends at 600: the list at its end.
    expect(painted).toBe(300);
  });

  it("snaps the server's list to the selected tab until it hydrates, then scrolls freely", async () => {
    const classes = (html: string, selector: RegExp) =>
      html.match(selector)![1]!.split(/\s+/);
    const tabs = (
      <Tabs defaultValue="b">
        <TabsList aria-label="Source">
          <TabsTrigger value="a">Overview</TabsTrigger>
          <TabsTrigger value="b">History</TabsTrigger>
        </TabsList>
      </Tabs>
    );
    const links = (
      <LinkTabs label="Source">
        <LinkTab render={<a href="?tab=a" />}>Overview</LinkTab>
        <LinkTab render={<a href="?tab=b" />} current>
          History
        </LinkTab>
      </LinkTabs>
    );
    for (const [ui, slot] of [
      [tabs, "tabs-list"],
      [links, "link-tabs-list"],
    ] as const) {
      const html = renderToStaticMarkup(ui);
      // The server's markup: the list snaps (every engine places it at
      // its first layout), the selected tab its only snap target, at the
      // end, clear of the fade (the scroll padding).
      const list = classes(
        html,
        new RegExp(`data-slot="${slot}"[^>]*class="([^"]*)"`),
      );
      expect(list).toContain("scroll-px-6");
      expect(list).toContain("not-data-scroll-ready:snap-x");
      expect(list).toContain("not-data-scroll-ready:snap-mandatory");
      // …and stops snapping on its own soon after, scripts or not.
      expect(list).toContain("animate-scroll-unsnap");
      expect(html).not.toMatch(/\sdata-scroll-ready[=\s>]/);
      const tab = html.match(
        /<(?:button|a)[^>]*(?:aria-selected="true"|aria-current="page")[^>]*>/,
      )![0];
      const own = tab.match(/class="([^"]*)"/)![1]!.split(/\s+/);
      expect(own.some((name) => name.endsWith(":snap-end"))).toBe(true);
      // Hydrated: the snapping is lifted, so the list scrolls freely.
      const { container, unmount } = await mount(ui);
      expect(
        container
          .querySelector(`[data-slot="${slot}"]`)!
          .hasAttribute("data-scroll-ready"),
      ).toBe(true);
      await unmount();
    }
  });
});
