// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { cleanup, mount, press } from "../test/dom";

import { SplitPane } from "./split-pane";

const STACKED = { label: "Editor", startLabel: "Edit", endLabel: "Preview" };

function pane(props: Partial<Parameters<typeof SplitPane>[0]> = {}) {
  return (
    <SplitPane
      label="Resize panes"
      start={<p>Form</p>}
      end={<p>Table</p>}
      stacked={STACKED}
      {...props}
    />
  );
}

const separator = (root: ParentNode = document) =>
  root.querySelector<HTMLElement>('[role="separator"]')!;

beforeAll(() => {
  // jsdom has no matchMedia: the side-by-side form.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

describe("SplitPane", () => {
  it("renders both panes and a vertical separator at 50 %", async () => {
    const { container } = await mount(pane());
    const handle = separator(container);
    expect(handle.getAttribute("aria-orientation")).toBe("vertical");
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    expect(handle.getAttribute("aria-valuemin")).toBe("25");
    expect(handle.getAttribute("aria-valuemax")).toBe("75");
    expect(handle.getAttribute("aria-valuetext")).toBe("50 %");
    expect(handle.getAttribute("aria-label")).toBe("Resize panes");
    expect(handle.tabIndex).toBe(0);
    expect(container.textContent).toContain("Form");
    expect(container.textContent).toContain("Table");
  });

  it("starts at defaultRatio, clamped", async () => {
    const { container } = await mount(pane({ defaultRatio: 0.9 }));
    expect(separator(container).getAttribute("aria-valuenow")).toBe("75");
  });

  it("ArrowRight on the separator calls onRatioChange(0.52)", async () => {
    const onRatioChange = vi.fn();
    const { container } = await mount(pane({ onRatioChange }));
    const handle = separator(container);
    handle.focus();
    const event = await press("ArrowRight");
    expect(onRatioChange).toHaveBeenCalledWith(0.52);
    expect(event.defaultPrevented).toBe(true);
    expect(handle.getAttribute("aria-valuenow")).toBe("52");
  });

  it("End sets 75, a further ArrowRight stays 75", async () => {
    const onRatioChange = vi.fn();
    const { container } = await mount(pane({ onRatioChange }));
    const handle = separator(container);
    handle.focus();
    await press("End");
    expect(handle.getAttribute("aria-valuenow")).toBe("75");
    await press("ArrowRight");
    expect(handle.getAttribute("aria-valuenow")).toBe("75");
    await press("Home");
    expect(handle.getAttribute("aria-valuenow")).toBe("25");
    // Not reported again for a key that changes nothing.
    expect(onRatioChange.mock.calls).toEqual([[0.75], [0.25]]);
  });

  it("follows a controlled ratio and reports without moving on its own", async () => {
    const onRatioChange = vi.fn();
    const { container, rerender } = await mount(
      pane({ ratio: 0.4, onRatioChange }),
    );
    const handle = separator(container);
    handle.focus();
    await press("ArrowRight");
    expect(onRatioChange).toHaveBeenCalledWith(0.42);
    expect(handle.getAttribute("aria-valuenow")).toBe("40");
    await rerender(pane({ ratio: 0.42, onRatioChange }));
    expect(handle.getAttribute("aria-valuenow")).toBe("42");
  });

  it("a double click resets to an even split", async () => {
    const onRatioChange = vi.fn();
    const { container } = await mount(
      pane({ defaultRatio: 0.3, onRatioChange }),
    );
    const handle = separator(container);
    await act(async () => {
      handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(onRatioChange).toHaveBeenCalledWith(0.5);
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
  });

  it("sets the ratio as CSS variables on the container, not on the panes' children", async () => {
    const { container } = await mount(pane({ defaultRatio: 0.3 }));
    const body = container.querySelector<HTMLElement>(
      '[data-slot="split-pane-body"]',
    )!;
    expect(body.style.getPropertyValue("--split-start")).toBe("0.3");
    expect(body.style.getPropertyValue("--split-end")).toBe("0.7");
  });

  it("has the Edit | Preview tabs for the stacked form, both panes mounted", async () => {
    const { container } = await mount(pane());
    const list = container.querySelector('[role="tablist"]')!;
    expect(list.getAttribute("aria-label")).toBe("Editor");
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Edit", "Preview"]);
    const panes = container.querySelectorAll('[data-slot="split-pane-pane"]');
    expect(panes).toHaveLength(2);
    expect(tabs[0]!.getAttribute("aria-controls")).toBe(panes[0]!.id);
    expect(tabs[1]!.getAttribute("aria-controls")).toBe(panes[1]!.id);
    expect(panes[1]!.hasAttribute("data-inactive")).toBe(true);
    await act(async () => (tabs[1] as HTMLElement).click());
    expect(panes[0]!.hasAttribute("data-inactive")).toBe(true);
    expect(panes[1]!.hasAttribute("data-inactive")).toBe(false);
    // The hidden pane keeps its content (and with it, its state).
    expect(panes[0]!.textContent).toBe("Form");
  });

  it("passes native attributes to the separator", async () => {
    const { container } = await mount(
      pane({ "data-testid": "split", "aria-describedby": "hint", id: "s" }),
    );
    const handle = separator(container);
    expect(handle.getAttribute("data-testid")).toBe("split");
    expect(handle.getAttribute("aria-describedby")).toBe("hint");
    expect(handle.id).toBe("s");
  });
});
