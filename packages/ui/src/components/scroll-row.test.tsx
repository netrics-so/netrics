// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount } from "../test/dom";

import { ScrollRow } from "./scroll-row";

afterEach(async () => {
  vi.unstubAllGlobals();
  await cleanup();
});

/** Gives an element a box, as a laid-out browser would. */
function box(
  element: HTMLElement,
  values: Partial<
    Record<"offsetLeft" | "offsetWidth" | "clientWidth" | "scrollWidth", number>
  >,
) {
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(element, name, { configurable: true, value });
}

describe("ScrollRow", () => {
  it("a focused item is scrolled whole into view, clear of the fade", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { container } = await mount(
      <ScrollRow aria-label="Filters">
        <button type="button">Region: All</button>
        <button type="button">Store: All</button>
        <button type="button">Channel: All</button>
      </ScrollRow>,
    );
    const row = container.querySelector<HTMLElement>(
      '[data-slot="scroll-row"]',
    )!;
    const [, , last] = [...row.querySelectorAll("button")];
    // 300 px of a 600 px row in sight; the last item at 480 to 600.
    box(row, { clientWidth: 300, scrollWidth: 600 });
    box(last!, { offsetLeft: 480, offsetWidth: 120 });
    row.scrollLeft = 0;
    await act(async () => last!.focus());
    // As far as the row scrolls (600 - 300): at the end, no end fade.
    expect(row.scrollLeft).toBe(300);
    expect(row.hasAttribute("data-fade-start")).toBe(true);
  });

  it("a focus inside an item reveals that item", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { container } = await mount(
      <ScrollRow>
        <span>
          <button type="button">Region: All</button>
        </span>
        <span>
          <button type="button">Store: All</button>
        </span>
      </ScrollRow>,
    );
    const row = container.querySelector<HTMLElement>(
      '[data-slot="scroll-row"]',
    )!;
    const first = row.children[0] as HTMLElement;
    box(row, { clientWidth: 200, scrollWidth: 400 });
    box(first, { offsetLeft: 0, offsetWidth: 100 });
    row.scrollLeft = 150;
    await act(async () => first.querySelector("button")!.focus());
    expect(row.scrollLeft).toBe(0);
    expect(row.hasAttribute("data-fade-start")).toBe(false);
  });
});
