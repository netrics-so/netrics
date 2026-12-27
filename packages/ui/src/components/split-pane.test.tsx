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
      stackedLabels={STACKED}
      {...props}
    />
  );
}

const separator = (root: ParentNode = document) =>
  root.querySelector<HTMLElement>('[role="separator"]')!;
const body = (root: ParentNode = document) =>
  root.querySelector<HTMLElement>('[data-slot="split-pane-body"]')!;

/**
 * jsdom lays nothing out: a body 1016 px wide at x 0 and a 16 px divider
 * where the ratio puts it (1000 px share between the panes), so a
 * pointer at x moves the split to (x - 8) / 1000.
 */
function layout(root: ParentNode) {
  const handle = separator(root);
  Object.defineProperty(handle, "offsetWidth", { value: 16 });
  handle.setPointerCapture = vi.fn();
  handle.releasePointerCapture = vi.fn();
  const rect = (left: number, width: number) =>
    ({
      left,
      width,
      x: left,
      top: 0,
      y: 0,
      height: 400,
      right: left + width,
      bottom: 400,
    }) as DOMRect;
  body(root).getBoundingClientRect = () => rect(0, 1016);
  handle.getBoundingClientRect = () =>
    rect(Number(handle.getAttribute("aria-valuenow")) * 10, 16);
  return handle;
}

/** A pointer event (jsdom may lack PointerEvent), bubbling like React needs. */
async function pointer(
  target: Element,
  type: string,
  clientX: number,
  init: { button?: number; isPrimary?: boolean } = {},
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX,
    button: init.button ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "isPrimary", { value: init.isPrimary ?? true });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  await act(async () => {
    target.dispatchEvent(event);
  });
}

/** The window's width class: side by side (true) or stacked (false). */
let wide = true;

beforeAll(() => {
  // jsdom has no matchMedia: `(min-width: 1020px)` follows `wide`.
  window.matchMedia = ((query: string) => ({
    matches: wide,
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

afterEach(async () => {
  wide = true;
  await cleanup();
});

describe("SplitPane", () => {
  it("its stacked tabs are 44 px high wherever they show (below 1020 px), not only below 720 px", async () => {
    await mount(pane());
    const tabs = [
      ...document.querySelectorAll<HTMLElement>('[data-slot="tabs-trigger"]'),
    ];
    expect(tabs).toHaveLength(2);
    for (const tab of tabs)
      expect(tab.className.split(/\s+/)).toContain("min-h-11");
  });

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

  it("follows a controlled ratio and holds a reported change until the parent renders again", async () => {
    const onRatioChange = vi.fn();
    const { container, rerender } = await mount(
      pane({ ratio: 0.4, onRatioChange }),
    );
    const handle = separator(container);
    handle.focus();
    await press("ArrowRight");
    expect(onRatioChange).toHaveBeenCalledWith(0.42);
    // An asynchronous parent: the new value stays on screen meanwhile.
    expect(handle.getAttribute("aria-valuenow")).toBe("42");
    await rerender(pane({ ratio: 0.42, onRatioChange }));
    expect(handle.getAttribute("aria-valuenow")).toBe("42");
  });

  it("snaps back when a controlled parent renders again without taking the change", async () => {
    const onRatioChange = vi.fn();
    const { container, rerender } = await mount(
      pane({ ratio: 0.4, onRatioChange }),
    );
    const handle = separator(container);
    handle.focus();
    await press("ArrowRight");
    expect(handle.getAttribute("aria-valuenow")).toBe("42");
    await rerender(pane({ ratio: 0.4, onRatioChange }));
    expect(handle.getAttribute("aria-valuenow")).toBe("40");
    expect(body(container).style.getPropertyValue("--split-start")).toBe("0.4");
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
    const scrolls = container.querySelectorAll(
      '[data-slot="split-pane-scroll"]',
    );
    expect(tabs[0]!.getAttribute("aria-controls")).toBe(scrolls[0]!.id);
    expect(tabs[1]!.getAttribute("aria-controls")).toBe(scrolls[1]!.id);
    expect(panes[1]!.hasAttribute("data-inactive")).toBe(true);
    await act(async () => (tabs[1] as HTMLElement).click());
    expect(panes[0]!.hasAttribute("data-inactive")).toBe(true);
    expect(panes[1]!.hasAttribute("data-inactive")).toBe(false);
    // The hidden pane keeps its content (and with it, its state).
    expect(panes[0]!.textContent).toBe("Form");
  });

  it("names the start pane as what the separator controls", async () => {
    const { container } = await mount(pane());
    const controls = separator(container).getAttribute("aria-controls")!;
    const start = document.getElementById(controls)!;
    expect(start.getAttribute("role")).toBe("group");
    expect(start.textContent).toBe("Form");
  });

  it("shows the stacked pane its parent asks for, and reports the user's choice", async () => {
    wide = false;
    const onPaneChange = vi.fn();
    const { container, rerender } = await mount(
      pane({ pane: "end", onPaneChange }),
    );
    const panels = () => container.querySelectorAll('[role="tabpanel"]');
    // The parent shows the preview…
    expect(panels()[0]!.hasAttribute("inert")).toBe(true);
    expect(panels()[1]!.hasAttribute("inert")).toBe(false);
    // …and brings the form forward (an editor showing a problem there).
    await rerender(pane({ pane: "start", onPaneChange }));
    expect(panels()[0]!.hasAttribute("inert")).toBe(false);
    expect(panels()[1]!.hasAttribute("inert")).toBe(true);
    // A tab the user picks is reported; the parent decides.
    const tabs = container.querySelectorAll<HTMLElement>('[role="tab"]');
    await act(async () => tabs[1]!.click());
    expect(onPaneChange).toHaveBeenCalledWith("end");
    expect(panels()[0]!.hasAttribute("inert")).toBe(false);
  });

  it("is a pair of tab panels when stacked, the separator still naming the start pane", async () => {
    wide = false;
    const { container } = await mount(pane());
    const controls = separator(container).getAttribute("aria-controls")!;
    const start = document.getElementById(controls)!;
    expect(start.getAttribute("role")).toBe("tabpanel");
    expect(start.textContent).toBe("Form");
    expect(start.tabIndex).toBe(0);
    const end = container.querySelectorAll('[role="tabpanel"]')[1]!;
    expect(end.hasAttribute("inert")).toBe(true);
    // The hidden pane is no Tab stop.
    expect(end.hasAttribute("tabindex")).toBe(false);
    // Each tab controls its pane.
    const tabs = container.querySelectorAll('[role="tab"]');
    expect(tabs[0]!.getAttribute("aria-controls")).toBe(start.id);
    expect(tabs[1]!.getAttribute("aria-controls")).toBe(end.id);
  });

  it("draws a focused pane's ring inside it and gives it no padding or margin", async () => {
    const { container } = await mount(pane());
    for (const scroll of container.querySelectorAll(
      '[data-slot="split-pane-scroll"]',
    )) {
      const classes = scroll.className.split(" ");
      expect(classes).toContain("focus-visible:focus-ring-inset");
      expect(
        classes.filter((c) => /^-?(narrow:)?-?[pm][xytrblse]?-/.test(c)),
      ).toEqual([]);
    }
  });

  it("is two named groups side by side", async () => {
    const { container } = await mount(pane());
    expect(container.querySelectorAll('[role="tabpanel"]')).toHaveLength(0);
    const groups = container.querySelectorAll('[role="group"]');
    expect(groups).toHaveLength(2);
    for (const group of groups) {
      // Scrollable by keyboard, even without a control inside.
      expect((group as HTMLElement).tabIndex).toBe(0);
      const tab = document.getElementById(
        group.getAttribute("aria-labelledby")!,
      );
      expect(tab?.getAttribute("role")).toBe("tab");
    }
  });

  it("shows a new controlled ratio over a held value (a reset after a key press)", async () => {
    const onRatioChange = vi.fn();
    const { container, rerender } = await mount(
      pane({ ratio: 0.5, onRatioChange }),
    );
    const handle = separator(container);
    handle.focus();
    await press("End");
    expect(handle.getAttribute("aria-valuenow")).toBe("75");
    await rerender(pane({ ratio: 0.3, onRatioChange }));
    expect(handle.getAttribute("aria-valuenow")).toBe("30");
    expect(body(container).style.getPropertyValue("--split-start")).toBe("0.3");
  });

  describe("drag", () => {
    it("shows a new controlled ratio over a held value (a reset after a drag)", async () => {
      const onRatioChange = vi.fn();
      const { container, rerender } = await mount(
        pane({ ratio: 0.5, onRatioChange }),
      );
      const handle = layout(container);
      await pointer(handle, "pointerdown", 508);
      await pointer(handle, "pointermove", 608);
      await pointer(handle, "pointerup", 608);
      expect(handle.getAttribute("aria-valuenow")).toBe("60");
      await rerender(pane({ ratio: 0.3, onRatioChange }));
      expect(handle.getAttribute("aria-valuenow")).toBe("30");
      expect(body(container).style.getPropertyValue("--split-start")).toBe(
        "0.3",
      );
    });

    it("reports once, on release, never per move", async () => {
      const onRatioChange = vi.fn();
      const { container } = await mount(pane({ onRatioChange }));
      const handle = layout(container);
      await pointer(handle, "pointerdown", 508);
      expect(handle.setPointerCapture).toHaveBeenCalledWith(1);
      expect(body(container).hasAttribute("data-dragging")).toBe(true);
      await pointer(handle, "pointermove", 558);
      await pointer(handle, "pointermove", 608);
      expect(onRatioChange).not.toHaveBeenCalled();
      // Shown at once, through the variables and the value.
      expect(body(container).style.getPropertyValue("--split-start")).toBe(
        "0.6",
      );
      expect(handle.getAttribute("aria-valuenow")).toBe("60");
      await pointer(handle, "pointerup", 608);
      expect(onRatioChange.mock.calls).toEqual([[0.6]]);
      expect(body(container).hasAttribute("data-dragging")).toBe(false);
      expect(handle.getAttribute("aria-valuenow")).toBe("60");
      // A lost capture after the release reports nothing more.
      await pointer(handle, "lostpointercapture", 608);
      expect(onRatioChange).toHaveBeenCalledTimes(1);
    });

    it("stops at the limits however far the pointer goes", async () => {
      const onRatioChange = vi.fn();
      const { container } = await mount(pane({ onRatioChange }));
      const handle = layout(container);
      await pointer(handle, "pointerdown", 508);
      await pointer(handle, "pointermove", 5000);
      await pointer(handle, "pointerup", 5000);
      expect(onRatioChange).toHaveBeenLastCalledWith(0.75);
    });

    it("reverts to the split before the drag on pointercancel", async () => {
      const onRatioChange = vi.fn();
      const { container } = await mount(
        pane({ defaultRatio: 0.4, onRatioChange }),
      );
      const handle = layout(container);
      await pointer(handle, "pointerdown", 408);
      await pointer(handle, "pointermove", 608);
      expect(handle.getAttribute("aria-valuenow")).toBe("60");
      await pointer(handle, "pointercancel", 608);
      expect(onRatioChange).not.toHaveBeenCalled();
      expect(handle.getAttribute("aria-valuenow")).toBe("40");
      expect(body(container).style.getPropertyValue("--split-start")).toBe(
        "0.4",
      );
      expect(body(container).hasAttribute("data-dragging")).toBe(false);
    });

    it("ignores a second pointer and the right button", async () => {
      const onRatioChange = vi.fn();
      const { container } = await mount(pane({ onRatioChange }));
      const handle = layout(container);
      for (const init of [{ isPrimary: false }, { button: 2 }]) {
        await pointer(handle, "pointerdown", 508, init);
        await pointer(handle, "pointermove", 608, init);
        await pointer(handle, "pointerup", 608, init);
      }
      expect(handle.setPointerCapture).not.toHaveBeenCalled();
      expect(onRatioChange).not.toHaveBeenCalled();
      expect(handle.getAttribute("aria-valuenow")).toBe("50");
    });

    it("commits nothing for a click without movement", async () => {
      const onRatioChange = vi.fn();
      const { container } = await mount(pane({ onRatioChange }));
      const handle = layout(container);
      await pointer(handle, "pointerdown", 512);
      await pointer(handle, "pointerup", 512);
      expect(onRatioChange).not.toHaveBeenCalled();
      expect(handle.getAttribute("aria-valuenow")).toBe("50");
    });

    it("holds the dragged split for a controlled parent until it renders again", async () => {
      const onRatioChange = vi.fn();
      const { container, rerender } = await mount(
        pane({ ratio: 0.5, onRatioChange }),
      );
      const handle = layout(container);
      await pointer(handle, "pointerdown", 508);
      await pointer(handle, "pointermove", 608);
      await pointer(handle, "pointerup", 608);
      expect(onRatioChange).toHaveBeenCalledWith(0.6);
      // Not yet taken: no step back to 50 % in between.
      expect(handle.getAttribute("aria-valuenow")).toBe("60");
      expect(body(container).style.getPropertyValue("--split-start")).toBe(
        "0.6",
      );
      // The parent ignores it: back to its value.
      await rerender(pane({ ratio: 0.5, onRatioChange }));
      expect(handle.getAttribute("aria-valuenow")).toBe("50");
      expect(body(container).style.getPropertyValue("--split-start")).toBe(
        "0.5",
      );
    });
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
