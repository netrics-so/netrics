// @vitest-environment jsdom
import { act, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { cleanup, mount, press } from "../test/dom";

import {
  StageFrame,
  useStageFrameLayout,
  type StageFrameProps,
  type StageSheet,
} from "./stage-frame";

/*
 * jsdom has no layout and no matchMedia: the window's width is `width`
 * below, `(min-width: Npx)` follows it, and a change of width tells the
 * listeners as a browser would. The frame's own width comes from a
 * ResizeObserver, called by hand (`resizeFrame`).
 */
let width = 1920;
const listeners = new Set<() => void>();
const observers = new Set<ResizeObserverCallback>();

beforeAll(() => {
  window.matchMedia = ((query: string) => {
    const min = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
    return {
      get matches() {
        return width >= min;
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: () => void) =>
        listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) =>
        listeners.delete(listener),
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    };
  }) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver = class {
    constructor(private callback: ResizeObserverCallback) {}
    observe() {
      observers.add(this.callback);
    }
    unobserve() {}
    disconnect() {
      observers.delete(this.callback);
    }
  } as unknown as typeof ResizeObserver;
});

afterEach(async () => {
  width = 1920;
  await cleanup();
  listeners.clear();
  observers.clear();
});

/** The window is now `px` wide. */
async function resizeWindow(px: number) {
  width = px;
  await act(async () => {
    for (const listener of [...listeners]) listener();
  });
}

/** The frame's own box is now `px` wide (its container). */
async function resizeFrame(px: number) {
  await act(async () => {
    for (const callback of [...observers])
      callback(
        [{ contentRect: { width: px } } as ResizeObserverEntry],
        {} as ResizeObserver,
      );
  });
}

/** What the hook says, inside the frame. */
function Probe() {
  const { layout, compactRail } = useStageFrameLayout();
  return (
    <span data-testid="probe">
      {layout} {compactRail ? "compact" : "full"}
    </span>
  );
}

/** A stateful child: a counter that remounting would reset. */
function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount((value) => value + 1)}>
      Count {count}
    </button>
  );
}

const LABELS = {
  divider: "Resize the inspector",
  sheetHandle: "Inspector height",
  sheetExpand: "Expand the inspector",
  sheetCollapse: "Collapse the inspector",
};

function frame(props: Partial<StageFrameProps> = {}) {
  return (
    <StageFrame
      bar={<button type="button">Save</button>}
      rail={<Probe />}
      stage={<p>Canvas</p>}
      inspector={<Counter />}
      railLabel="Slides"
      stageLabel="Slide"
      inspectorLabel="Inspector"
      railCollapsed={false}
      onRailCollapsedChange={() => {}}
      inspectorCollapsed={false}
      onInspectorCollapsedChange={() => {}}
      inspectorWidth={352}
      onInspectorWidthChange={() => {}}
      inspectorWidthLimits={[304, 480]}
      sheet="half"
      onSheetChange={() => {}}
      sheetTitle="Revenue"
      labels={LABELS}
      {...props}
    />
  );
}

const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const rail = () => q("nav");
const stage = () => q("section");
const inspector = () => q("aside");
const divider = () => q('[role="separator"]');
const handle = () =>
  q<HTMLButtonElement>(`button[aria-label="${LABELS.sheetHandle}"]`);
const probe = () => q('[data-testid="probe"]').textContent;

/** A pointer event (jsdom may lack PointerEvent), bubbling like React needs. */
async function pointer(
  target: Element,
  type: string,
  at: { clientX?: number; clientY?: number },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: at.clientX ?? 0,
    clientY: at.clientY ?? 0,
    button: 0,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "isPrimary", { value: true });
  await act(async () => {
    target.dispatchEvent(event);
  });
}

const box = (rect: Partial<DOMRect>) => () =>
  ({
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    x: 0,
    y: 0,
    ...rect,
  }) as DOMRect;

describe("useStageFrameLayout", () => {
  it.each([
    [719, "stack full", "column"],
    [720, "sheet compact", "sheet"],
    [1019, "sheet compact", "sheet"],
    [1020, "narrow compact", "docked"],
    [1439, "narrow compact", "docked"],
    [1440, "wide full", "docked"],
    [1920, "wide full", "docked"],
  ])("at %i px says %s, the inspector %s", async (px, said, inspectorAs) => {
    width = px;
    await mount(frame());
    expect(probe()).toBe(said);
    const [layout, compact] = said.split(" ");
    expect(rail().hasAttribute("data-compact")).toBe(compact === "compact");
    expect(q('[data-slot="stage-frame"]').getAttribute("data-layout")).toBe(
      layout,
    );
    // The sheet's handle exists in every layout (its place in the
    // tree never changes); only the sheet's is shown and named.
    expect(handle()).not.toBeNull();
    expect(inspector().getAttribute("data-placement")).toBe(inspectorAs);
  });

  it("follows the window across a breakpoint", async () => {
    width = 1439;
    await mount(frame());
    expect(probe()).toBe("narrow compact");
    await resizeWindow(1440);
    expect(probe()).toBe("wide full");
    await resizeWindow(1019);
    expect(probe()).toBe("sheet compact");
  });

  it("says the rail is compact in a frame too narrow for the wide panels and a 360 px stage", async () => {
    await mount(frame());
    // 208 + 304 + 360 + 2 × 24 = 920 (the divider takes no width).
    await resizeFrame(920);
    expect(probe()).toBe("wide full");
    await resizeFrame(919);
    expect(probe()).toBe("wide compact");
    expect(rail().hasAttribute("data-compact")).toBe(true);
    // The inspector at its minimum, the divider's room with it.
    expect(divider().getAttribute("aria-valuenow")).toBe("304");
    expect(divider().getAttribute("aria-valuemax")).toBe("304");
  });

  it("shrinks the inspector before the rail goes compact", async () => {
    await mount(frame({ inspectorWidth: 480 }));
    // Room for 1000 - 208 - 408 = 384 px of inspector.
    await resizeFrame(1000);
    expect(probe()).toBe("wide full");
    expect(divider().getAttribute("aria-valuenow")).toBe("384");
    expect(divider().getAttribute("aria-valuemax")).toBe("384");
  });

  it("renders on the server as wide, without data-compact: draw visible differences with CSS", () => {
    const html = renderToStaticMarkup(frame());
    expect(html).toContain('data-layout="wide"');
    expect(html).not.toContain("data-compact");
    // The named containers a region's content draws its forms by, right
    // at first paint.
    const tag = (slot: string) =>
      new RegExp(`<[a-z]+[^>]*data-slot="${slot}"[^>]*>`).exec(html)?.[0] ?? "";
    expect(tag("stage-frame-bar")).toContain("@container/stage-bar");
    expect(tag("stage-frame-rail")).toContain("@container/stage-rail");
    expect(tag("stage-frame-inspector")).toContain(
      "@container/stage-inspector",
    );
  });

  it("renders on the server as wide whatever the window, then hydrates to the window's layout without a mismatch", async () => {
    // A tablet: the server cannot know it, so its HTML is the wide frame;
    // the client hydrates that HTML (React reads the server snapshot
    // while hydrating) and then renders the sheet.
    width = 768;
    const html = renderToString(frame());
    expect(html).toContain('data-layout="wide"');
    expect(html).not.toContain("data-compact");
    // What the hook says there: the wide frame's (React's text markers out).
    expect(html.replaceAll("<!-- -->", "")).toContain(
      '<span data-testid="probe">wide full</span>',
    );
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const recoverable = vi.fn();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(container, frame(), {
          onRecoverableError: recoverable,
        });
      });
      expect(recoverable).not.toHaveBeenCalled();
      expect(errors).not.toHaveBeenCalled();
      expect(
        container
          .querySelector('[data-slot="stage-frame"]')
          ?.getAttribute("data-layout"),
      ).toBe("sheet");
      expect(probe()).toBe("sheet compact");
      expect(rail().hasAttribute("data-compact")).toBe(true);
    } finally {
      errors.mockRestore();
      await act(async () => root?.unmount());
      container.remove();
    }
  });

  it("is only for the parts of a frame", () => {
    expect(() => renderToStaticMarkup(<Probe />)).toThrow(
      /inside a StageFrame/,
    );
  });
});

describe("StageFrame regions", () => {
  it("has the three landmarks with their labels, and the bar above them", async () => {
    await mount(frame());
    expect(rail().getAttribute("aria-label")).toBe("Slides");
    expect(stage().getAttribute("aria-label")).toBe("Slide");
    expect(inspector().getAttribute("aria-label")).toBe("Inspector");
    expect(q('[data-slot="stage-frame-bar"]').textContent).toBe("Save");
    // No main: the shell owns the page's.
    expect(document.querySelector("main")).toBeNull();
  });

  it("paints the stage, the picture's ground, subtle", async () => {
    await mount(frame());
    const stage = document.querySelector('[data-slot="stage-frame-stage"]')!;
    expect(stage.className.split(" ")).toContain("bg-subtle");
    expect(stage.className.split(" ")).not.toContain("bg-background");
  });

  it("shows one banner between the bar and the regions", async () => {
    const { rerender } = await mount(frame());
    expect(
      document.querySelector('[data-slot="stage-frame-banner"]'),
    ).toBeNull();
    await rerender(frame({ banner: <p>Someone else saved</p> }));
    const banner = q('[data-slot="stage-frame-banner"]');
    expect(banner.textContent).toBe("Someone else saved");
    expect(banner.previousElementSibling?.getAttribute("data-slot")).toBe(
      "stage-frame-bar",
    );
  });

  it("passes native attributes on to its root", async () => {
    await mount(
      frame({ "data-testid": "studio", "aria-describedby": "why", id: "f" }),
    );
    const root = q('[data-slot="stage-frame"]');
    expect(root.getAttribute("data-testid")).toBe("studio");
    expect(root.getAttribute("aria-describedby")).toBe("why");
    expect(root.id).toBe("f");
  });

  it("marks collapsed panels, keeping their content mounted", async () => {
    await mount(frame({ railCollapsed: true, inspectorCollapsed: true }));
    expect(rail().hasAttribute("data-collapsed")).toBe(true);
    expect(inspector().hasAttribute("data-collapsed")).toBe(true);
    expect(rail().textContent).toBe("wide full");
    expect(inspector().textContent).toContain("Count 0");
  });

  it("busy makes rail, stage and inspector inert, not the bar or the banner", async () => {
    const { rerender } = await mount(frame({ banner: <p>Saving</p> }));
    expect(stage().hasAttribute("inert")).toBe(false);
    await rerender(frame({ banner: <p>Saving</p>, busy: true }));
    expect(rail().hasAttribute("inert")).toBe(true);
    expect(stage().hasAttribute("inert")).toBe(true);
    expect(inspector().hasAttribute("inert")).toBe(true);
    expect(divider().closest("[inert]")).toBe(inspector());
    expect(q('[data-slot="stage-frame-bar"]').closest("[inert]")).toBeNull();
    expect(q('[data-slot="stage-frame-banner"]').closest("[inert]")).toBeNull();
    expect(q('[data-slot="stage-frame"]').getAttribute("aria-busy")).toBe(
      "true",
    );
  });
});

describe("the inspector's divider", () => {
  it("names the inspector, in px, between its limits", async () => {
    await mount(frame());
    const element = divider();
    expect(element.getAttribute("aria-label")).toBe(LABELS.divider);
    expect(element.getAttribute("aria-valuenow")).toBe("352");
    expect(element.getAttribute("aria-valuemin")).toBe("304");
    expect(element.getAttribute("aria-valuemax")).toBe("480");
    expect(element.getAttribute("aria-valuetext")).toBe("352 px");
    expect(element.getAttribute("aria-controls")).toBe(inspector().id);
  });

  it("the divider keeps 304 to 480 and calls onInspectorWidthChange once per key, once per double click, once per finished drag, never per move", async () => {
    const onInspectorWidthChange = vi.fn();
    const { rerender } = await mount(frame({ onInspectorWidthChange }));
    const element = divider();
    element.focus();
    await press("ArrowLeft");
    expect(onInspectorWidthChange.mock.calls).toEqual([[368]]);
    await rerender(frame({ onInspectorWidthChange, inspectorWidth: 480 }));
    await press("ArrowLeft");
    await press("End");
    expect(onInspectorWidthChange).toHaveBeenCalledTimes(1);
    await press("Home");
    expect(onInspectorWidthChange).toHaveBeenLastCalledWith(304);
    await rerender(frame({ onInspectorWidthChange, inspectorWidth: 304 }));
    await press("ArrowRight");
    expect(onInspectorWidthChange).toHaveBeenCalledTimes(2);

    // A double click: the default width.
    await act(async () => {
      element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(onInspectorWidthChange).toHaveBeenLastCalledWith(352);
    expect(onInspectorWidthChange).toHaveBeenCalledTimes(3);

    // A drag: the inspector's right edge at 1900, the divider (16 px)
    // centred 8 px left of its start edge.
    await rerender(frame({ onInspectorWidthChange, inspectorWidth: 352 }));
    inspector().getBoundingClientRect = box({ right: 1900 });
    element.setPointerCapture = vi.fn();
    element.getBoundingClientRect = box({ left: 1540, width: 16 });
    Object.defineProperty(element, "offsetWidth", { value: 16 });
    await pointer(element, "pointerdown", { clientX: 1548 });
    await pointer(element, "pointermove", { clientX: 1500 });
    await pointer(element, "pointermove", { clientX: 1300 });
    await pointer(element, "pointermove", { clientX: 1000 });
    expect(onInspectorWidthChange).toHaveBeenCalledTimes(3);
    // Shown during the drag, at its limit.
    expect(element.getAttribute("aria-valuenow")).toBe("480");
    await pointer(element, "pointerup", { clientX: 1000 });
    expect(onInspectorWidthChange).toHaveBeenCalledTimes(4);
    expect(onInspectorWidthChange).toHaveBeenLastCalledWith(480);
  });
});

describe("the sheet (720 to 1,019 px)", () => {
  /** A frame that keeps its sheet, as the Studio does. */
  function Sheeted({ onChange }: { onChange: (sheet: StageSheet) => void }) {
    const [sheet, setSheet] = useState<StageSheet>("peek");
    return frame({
      sheet,
      onSheetChange: (next) => {
        onChange(next);
        setSheet(next);
      },
    });
  }

  it("the sheet's detents by Enter: peek, half, full, half, peek", async () => {
    width = 768;
    const onChange = vi.fn();
    await mount(<Sheeted onChange={onChange} />);
    handle().focus();
    for (let index = 0; index < 4; index++) {
      const event = await press("Enter");
      expect(event.defaultPrevented).toBe(true);
    }
    expect(onChange.mock.calls.flat()).toEqual([
      "half",
      "full",
      "half",
      "peek",
    ]);
    await press(" ");
    expect(onChange).toHaveBeenLastCalledWith("half");
  });

  it("the expand button opens a peeking sheet to half, collapse goes back to peek", async () => {
    width = 768;
    const onChange = vi.fn();
    await mount(<Sheeted onChange={onChange} />);
    const expand = q<HTMLButtonElement>(
      `button[aria-label="${LABELS.sheetExpand}"]`,
    );
    // It says whether the sheet is open, as the handle does (#1455).
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(expand.getAttribute("aria-controls")).toBe(
      handle().getAttribute("aria-controls"),
    );
    await act(async () => expand.click());
    expect(onChange).toHaveBeenLastCalledWith("half");
    const collapse = q<HTMLButtonElement>(
      `button[aria-label="${LABELS.sheetCollapse}"]`,
    );
    expect(collapse.getAttribute("aria-expanded")).toBe("true");
    await act(async () => collapse.click());
    expect(onChange).toHaveBeenLastCalledWith("peek");
  });

  it("the sheet's detents by a drag past 4 px, settling on the nearest", async () => {
    width = 768;
    const onSheetChange = vi.fn();
    await mount(frame({ sheet: "peek", onSheetChange }));
    // The frame 900 px high, its regions 844 (under the 56 px bar):
    // peek 72, half 450, full 788.
    q('[data-slot="stage-frame"]').getBoundingClientRect = box({ height: 900 });
    q('[data-slot="stage-frame-body"]').getBoundingClientRect = box({
      height: 844,
    });
    inspector().getBoundingClientRect = box({ height: 72 });
    const element = handle();
    element.setPointerCapture = vi.fn();

    // 3 px: not a drag, and the click that follows cycles.
    await pointer(element, "pointerdown", { clientY: 800 });
    await pointer(element, "pointermove", { clientY: 797 });
    expect(inspector().style.height).toBe("");
    await pointer(element, "pointerup", { clientY: 797 });
    expect(onSheetChange).not.toHaveBeenCalled();

    // Up by 300 px: 372 px high, nearest to half (450).
    await pointer(element, "pointerdown", { clientY: 800 });
    await pointer(element, "pointermove", { clientY: 500 });
    expect(inspector().style.height).toBe("372px");
    await pointer(element, "pointerup", { clientY: 500 });
    // The click after a drag does not cycle.
    await act(async () => element.click());
    expect(onSheetChange.mock.calls).toEqual([["half"]]);
    expect(inspector().style.height).toBe("");

    // Up by 650 px: 722, nearest to full (788); beyond it, held at full.
    await pointer(element, "pointerdown", { clientY: 800 });
    await pointer(element, "pointermove", { clientY: 150 });
    await pointer(element, "pointerup", { clientY: 150 });
    expect(onSheetChange).toHaveBeenLastCalledWith("full");
    await pointer(element, "pointerdown", { clientY: 800 });
    await pointer(element, "pointermove", { clientY: -400 });
    expect(inspector().style.height).toBe("788px");
    await pointer(element, "pointercancel", { clientY: -400 });
    expect(inspector().style.height).toBe("");
    expect(onSheetChange).toHaveBeenCalledTimes(2);
  });

  it("Escape in the sheet goes to peek and focuses the handle", async () => {
    width = 768;
    const onSheetChange = vi.fn();
    await mount(frame({ sheet: "half", onSheetChange }));
    const counter = inspector().querySelector("button:not([aria-label])")!;
    (counter as HTMLElement).focus();
    await press("Escape");
    expect(onSheetChange).toHaveBeenCalledWith("peek");
    expect(document.activeElement).toBe(handle());
  });

  it("Escape in a docked inspector does nothing of the sheet's", async () => {
    const onSheetChange = vi.fn();
    await mount(frame({ onSheetChange }));
    (
      inspector().querySelector("button:not([aria-label])") as HTMLElement
    ).focus();
    await press("Escape");
    expect(onSheetChange).not.toHaveBeenCalled();
  });

  it("nothing behind the sheet is inert at half; the stage is inert at full", async () => {
    width = 768;
    const { rerender } = await mount(frame({ sheet: "half" }));
    expect(document.querySelectorAll("[inert]")).toHaveLength(0);
    expect(inspector().getAttribute("data-sheet")).toBe("half");
    await rerender(frame({ sheet: "full" }));
    expect(stage().hasAttribute("inert")).toBe(true);
    expect(rail().hasAttribute("inert")).toBe(false);
    expect(q('[data-slot="stage-frame-bar"]').closest("[inert]")).toBeNull();
    // Docked, a sheet of full means nothing.
    await resizeWindow(1280);
    expect(stage().hasAttribute("inert")).toBe(false);
  });

  it("a peeking sheet's content is out of reach, its handle and title in it", async () => {
    width = 768;
    await mount(frame({ sheet: "peek" }));
    const content = q('[data-slot="stage-frame-inspector-body"]');
    expect(content.hasAttribute("inert")).toBe(true);
    expect(handle().closest("[inert]")).toBeNull();
    expect(q('[data-slot="stage-frame-sheet-head"]').textContent).toContain(
      "Revenue",
    );
    expect(handle().getAttribute("aria-expanded")).toBe("false");
  });

  it("moves the focus to the handle when the sheet it was in goes to peek", async () => {
    width = 768;
    const { rerender } = await mount(frame({ sheet: "half" }));
    const counter = inspector().querySelector(
      "button:not([aria-label])",
    ) as HTMLElement;
    counter.focus();
    await rerender(frame({ sheet: "peek" }));
    expect(document.activeElement).toBe(handle());
  });
});

describe("the inspector across breakpoints (Review Focus 1)", () => {
  it("a stateful child of inspector keeps its state from 1,439 to 1,440 and from 1,020 to 1,019", async () => {
    width = 1439;
    await mount(frame());
    const counter = () =>
      inspector().querySelector<HTMLButtonElement>("button:not([aria-label])")!;
    const first = counter();
    await act(async () => first.click());
    await act(async () => first.click());
    expect(first.textContent).toBe("Count 2");

    await resizeWindow(1440);
    expect(probe()).toBe("wide full");
    expect(counter()).toBe(first);
    expect(counter().textContent).toBe("Count 2");

    await resizeWindow(1020);
    await act(async () => counter().click());
    await resizeWindow(1019);
    expect(probe()).toBe("sheet compact");
    expect(counter()).toBe(first);
    expect(counter().textContent).toBe("Count 3");

    // And down to one column and back.
    await resizeWindow(500);
    await resizeWindow(1920);
    expect(counter()).toBe(first);
    expect(counter().textContent).toBe("Count 3");
  });
});

describe("the divider takes no width", () => {
  it("lies over the inspector's start edge, inside the aside", async () => {
    await mount(frame());
    expect(inspector().contains(divider())).toBe(true);
    expect(divider().className).toContain("absolute");
    // Centred on the inspector's 1 px border (its outer edge).
    expect(divider().className).toContain("-left-[9px]");
  });
});

describe("focus in a region the frame hides (Review Focus 1)", () => {
  /** A text field that keeps what was typed (a stateful child). */
  function Field({ label }: { label: string }) {
    const [value, setValue] = useState("");
    return (
      <input
        aria-label={label}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    );
  }

  it("opens a collapsed inspector that holds the focus when the sheet becomes docked again", async () => {
    width = 768;
    const onInspectorCollapsedChange = vi.fn();
    await mount(
      frame({
        inspector: <Field label="Title" />,
        inspectorCollapsed: true,
        onInspectorCollapsedChange,
      }),
    );
    const input = q<HTMLInputElement>('input[aria-label="Title"]');
    input.focus();
    await resizeWindow(1024);
    expect(onInspectorCollapsedChange).toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(input);
  });

  it("opens a collapsed inspector whose field the browser blurred as it hid it, and gives the field its focus back", async () => {
    // A real window: the docked inspector's CSS hides the collapsed
    // region at the new width before the frame hears of the change, and
    // the browser moves the focus to the body
    // (studio-tablet-journey).
    width = 768;
    function Turned() {
      const [collapsed, setCollapsed] = useState(true);
      return frame({
        inspector: <Field label="Title" />,
        inspectorCollapsed: collapsed,
        onInspectorCollapsedChange: setCollapsed,
      });
    }
    await mount(<Turned />);
    const input = q<HTMLInputElement>('input[aria-label="Title"]');
    input.focus();
    // Hidden by the breakpoint's CSS, then dropped by the browser.
    input.checkVisibility = () => false;
    input.blur();
    expect(document.activeElement).toBe(document.body);
    await resizeWindow(1024);
    expect(
      q('[data-slot="stage-frame-inspector"]').hasAttribute("data-collapsed"),
    ).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it("leaves a collapsed inspector alone when its field was left for nothing while it showed", async () => {
    width = 768;
    const onInspectorCollapsedChange = vi.fn();
    await mount(
      frame({
        inspector: <Field label="Title" />,
        inspectorCollapsed: true,
        onInspectorCollapsedChange,
      }),
    );
    const input = q<HTMLInputElement>('input[aria-label="Title"]');
    input.focus();
    // A press on nothing: the field still showed when it lost the focus.
    input.checkVisibility = () => true;
    input.blur();
    await resizeWindow(1024);
    expect(onInspectorCollapsedChange).not.toHaveBeenCalled();
  });

  it("forgets a field the focus left for something outside the frame, and passes a caller's focus handlers on", async () => {
    width = 768;
    const onInspectorCollapsedChange = vi.fn();
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const outside = document.createElement("button");
    document.body.append(outside);
    await mount(
      frame({
        inspector: <Field label="Title" />,
        inspectorCollapsed: true,
        onInspectorCollapsedChange,
        ...({ onFocus, onBlur } as object),
      }),
    );
    const input = q<HTMLInputElement>('input[aria-label="Title"]');
    input.focus();
    expect(onFocus).toHaveBeenCalled();
    // To the shell's search, say; later that closes and the focus drops.
    input.checkVisibility = () => false;
    outside.focus();
    expect(onBlur).toHaveBeenCalled();
    outside.remove();
    expect(document.activeElement).toBe(document.body);
    await resizeWindow(1024);
    expect(onInspectorCollapsedChange).not.toHaveBeenCalled();
  });

  it("opens a collapsed rail that holds the focus", async () => {
    width = 768;
    const onRailCollapsedChange = vi.fn();
    await mount(
      frame({
        rail: <Field label="Slide name" />,
        railCollapsed: true,
        onRailCollapsedChange,
      }),
    );
    q<HTMLInputElement>('input[aria-label="Slide name"]').focus();
    await resizeWindow(1280);
    expect(onRailCollapsedChange).toHaveBeenCalledWith(false);
  });

  it("leaves collapsed regions alone when the focus is elsewhere", async () => {
    width = 768;
    const onInspectorCollapsedChange = vi.fn();
    const onRailCollapsedChange = vi.fn();
    await mount(
      frame({
        inspectorCollapsed: true,
        railCollapsed: true,
        onInspectorCollapsedChange,
        onRailCollapsedChange,
      }),
    );
    q<HTMLButtonElement>('[data-slot="stage-frame-bar"] button').focus();
    await resizeWindow(1280);
    expect(onInspectorCollapsedChange).not.toHaveBeenCalled();
    expect(onRailCollapsedChange).not.toHaveBeenCalled();
  });

  /** Types `text` into `input` as a person would (React hears it). */
  async function type(input: HTMLInputElement, text: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("a half-typed field in a collapsed inspector keeps its text and the focus when the sheet becomes docked", async () => {
    width = 768;
    function Turned() {
      const [collapsed, setCollapsed] = useState(true);
      return frame({
        inspector: <Field label="Title" />,
        inspectorCollapsed: collapsed,
        onInspectorCollapsedChange: setCollapsed,
      });
    }
    await mount(<Turned />);
    const input = q<HTMLInputElement>('input[aria-label="Title"]');
    input.focus();
    await type(input, "Revenue this mo");
    await resizeWindow(1024);
    expect(
      q('[data-slot="stage-frame-inspector"]').hasAttribute("data-collapsed"),
    ).toBe(false);
    // The same field: its text and its focus stayed.
    expect(q<HTMLInputElement>('input[aria-label="Title"]')).toBe(input);
    expect(input.value).toBe("Revenue this mo");
    expect(document.activeElement).toBe(input);
  });

  it("a collapsed rail that holds the focus opens, and its field keeps the focus and its text", async () => {
    width = 768;
    function Turned() {
      const [collapsed, setCollapsed] = useState(true);
      return frame({
        rail: <Field label="Slide name" />,
        railCollapsed: collapsed,
        onRailCollapsedChange: setCollapsed,
      });
    }
    await mount(<Turned />);
    const input = q<HTMLInputElement>('input[aria-label="Slide name"]');
    input.focus();
    await type(input, "Intro");
    await resizeWindow(1280);
    expect(rail().hasAttribute("data-collapsed")).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("Intro");
  });

  it("collapsing a region in the same layout, the focus inside, calls nothing back", async () => {
    // The toggles that collapse a region sit in the bar; the frame acts
    // only on a change of layout, never on a collapse it was told of.
    width = 1280;
    const onInspectorCollapsedChange = vi.fn();
    const onRailCollapsedChange = vi.fn();
    const view = (collapsed: boolean) =>
      frame({
        rail: <Field label="Slide name" />,
        inspector: <Field label="Title" />,
        railCollapsed: collapsed,
        inspectorCollapsed: collapsed,
        onInspectorCollapsedChange,
        onRailCollapsedChange,
      });
    const { rerender } = await mount(view(false));
    const title = q<HTMLInputElement>('input[aria-label="Title"]');
    title.focus();
    expect(document.activeElement).toBe(title);
    await rerender(view(true));
    expect(inspector().hasAttribute("data-collapsed")).toBe(true);
    expect(onInspectorCollapsedChange).not.toHaveBeenCalled();
    expect(onRailCollapsedChange).not.toHaveBeenCalled();
  });

  it("hands a focused divider's focus to the inspector below 1,440 px", async () => {
    await mount(frame());
    divider().focus();
    await resizeWindow(1439);
    expect(document.activeElement).toBe(inspector());
  });
});
