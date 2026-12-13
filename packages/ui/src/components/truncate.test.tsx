// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { Truncate } from "./truncate";

afterEach(cleanup);

/** jsdom has no layout: give the element the widths a browser would. */
function widths(element: Element, scroll: number, client: number) {
  Object.defineProperty(element, "scrollWidth", { value: scroll });
  Object.defineProperty(element, "clientWidth", { value: client });
}

async function enter(element: Element) {
  await act(async () => {
    element.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    element.dispatchEvent(new PointerEvent("pointerenter"));
  });
}

describe("Truncate", () => {
  it("has the whole text as its title only while it is cut", async () => {
    await mount(
      <>
        <Truncate data-testid="long">
          Stripe production, revenue and fees
        </Truncate>
        <Truncate data-testid="short">Stripe</Truncate>
        <Truncate data-testid="tooltip" withTitle={false}>
          Shown by a Tooltip instead
        </Truncate>
      </>,
    );
    const byId = (id: string) =>
      document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    widths(byId("long"), 320, 120);
    widths(byId("short"), 60, 120);
    widths(byId("tooltip"), 320, 120);
    for (const id of ["long", "short", "tooltip"]) {
      expect(byId(id).hasAttribute("title")).toBe(false);
      await enter(byId(id));
    }
    expect(byId("long").getAttribute("title")).toBe(
      "Stripe production, revenue and fees",
    );
    expect(byId("short").hasAttribute("title")).toBe(false);
    expect(byId("tooltip").hasAttribute("title")).toBe(false);
  });

  it("cuts one line with an ellipsis, without a title on the server", () => {
    const name = "Ausgesprochen langer Workspace-Name für Überlaufprüfungen 60";
    const html = renderToStaticMarkup(
      <Truncate data-testid="name" aria-hidden="true">
        {name}
      </Truncate>,
    );
    expect(html).toMatch(/^<span/);
    expect(html).not.toContain("title=");
    expect(html).toContain('data-testid="name"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('data-slot="truncate"');
    // Shrinks inside flex and grid, one line, ellipsis.
    expect(html).toMatch(/class="[^"]*\bmin-w-0\b/);
    expect(html).toMatch(
      /class="[^"]*\boverflow-hidden\b[^"]*\btext-ellipsis\b/,
    );
    // One line unless a container lets it wrap (a stacked DataTable row,
    // #1160): white-space from --truncate-wrap, nowrap by default.
    expect(html).toContain("[white-space:var(--truncate-wrap,nowrap)]");
    // Wrapping, it breaks at words, hyphenated in the page's language,
    // and inside a word only when that word alone is too wide (#1160).
    expect(html).toContain("[overflow-wrap:break-word]");
    expect(html).toContain("hyphens-auto");
    // ... words of 8 letters or more, at least 4 on each side ("al-ler",
    // "re-funds" stay whole).
    expect(html).toContain("[hyphenate-limit-chars:8_4_4]");
    expect(html).not.toContain("overflow-wrap:anywhere");
    // ... and takes no width of its own there (--truncate-contain).
    expect(html).toContain("[contain:var(--truncate-contain,none)]");
    expect(html).toContain(`>${name}</span>`);
  });

  it("renders a div when asked and keeps extra classes", () => {
    const html = renderToStaticMarkup(
      <Truncate as="div" className="font-semibold">
        Revenue
      </Truncate>,
    );
    expect(html).toMatch(/^<div/);
    expect(html).toMatch(/class="[^"]*\bfont-semibold\b/);
  });

  it("passes its element to a caller's ref, and runs a returned cleanup once", async () => {
    const calls: (string | null)[] = [];
    const ref = (element: HTMLElement | null) => {
      calls.push(element ? element.textContent : null);
      return () => {
        calls.push("cleanup");
      };
    };
    const { rerender, unmount } = await mount(
      <Truncate ref={ref}>Revenue</Truncate>,
    );
    // A re-render with the same ref does not detach and attach again.
    await rerender(<Truncate ref={ref}>Revenue</Truncate>);
    await unmount();
    expect(calls).toEqual(["Revenue", "cleanup"]);
  });
});
