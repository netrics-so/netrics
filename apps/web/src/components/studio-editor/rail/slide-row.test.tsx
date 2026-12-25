// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { slideDrawing } from "@/lib/screens";
import type { StudioSlide } from "@/lib/studio-document";

import { SlideRow, type SlideRowProps } from "./slide-row";
import {
  buttonNamed,
  click,
  descriptions,
  keyboardFocus,
  menuItem,
  press,
  stubLayout,
  tooltipText,
  waitFor,
} from "./test-dom";

// A slide's row in the rail (web UI redesign, stage 5, Task 10; spec "The
// slides rail"): one button that selects it, its facts, the compact
// row's name and tooltip (Review Focus 4), and its menu.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** A long German name without a break a narrow rail could use: 60 letters. */
const LONG = "Umsatzentwicklungsübersicht".repeat(3).slice(0, 60);

const slide = (extra: Partial<StudioSlide> = {}): StudioSlide => ({
  id: ID(2),
  name: "Sales",
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets: [],
  ...extra,
});

const noop = () => undefined;

function props(extra: Partial<SlideRowProps> = {}): SlideRowProps {
  return {
    slide: slide(),
    index: 2,
    count: 5,
    selected: false,
    seconds: 20,
    problems: false,
    cutOff: 0,
    drawing: slideDrawing(
      "16x9",
      { background: "#000", surface: "#111", border: "#222" },
      [],
    ),
    compact: false,
    canAdd: true,
    fullReason: "A dashboard has at most 12 slides.",
    drop: null,
    moving: false,
    itemRef: null,
    buttonRef: null,
    onSelect: noop,
    onKeyDown: noop,
    drag: {
      onPointerDown: noop,
      onPointerMove: noop,
      onPointerUp: noop,
      onPointerCancel: noop,
    },
    onDuplicate: noop,
    onMove: noop,
    onDelete: noop,
    ...extra,
  };
}

let unmount: (() => Promise<void>) | null = null;
async function mount(extra: Partial<SlideRowProps> = {}, locale?: Locale) {
  ({ unmount } = await mountI18n(
    <ol>
      <SlideRow {...props(extra)} />
    </ol>,
    locale,
  ));
}
beforeEach(stubLayout);
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** The row's button: the one that carries aria-current's place. */
const rowButton = () => document.querySelector<HTMLElement>("li > button")!;

describe("SlideRow", () => {
  it("the compact row's accessible name holds number, name, seconds and marks, and its tooltip the same", async () => {
    await mount(
      {
        compact: true,
        slide: slide({ name: LONG, enabled: false }),
        seconds: 45,
        problems: true,
        cutOff: 2,
      },
      "de",
    );
    const name = `3 von 5: ${LONG}, 45 Sekunden, auf Bildschirmen ausgeblendet, hat Probleme, 2 Widgets auf TVs abgeschnitten`;
    const button = buttonNamed(name)!;
    expect(button).not.toBeNull();
    await keyboardFocus(button);
    await waitFor(() => tooltipText() === name);
  });

  it("the full row shows no tooltip: its facts are on it", async () => {
    await mount({
      problems: true,
      cutOff: 2,
      slide: slide({ enabled: false }),
    });
    const button = buttonNamed(
      "3 of 5: Sales, 20 seconds, hidden on screens, has problems, 2 widgets cut off on TVs",
    )!;
    expect(button.textContent).toContain("Sales");
    expect(button.textContent).toContain("20 s");
    expect(button.textContent).toContain("Hidden");
    expect(button.textContent).toContain("Check");
    expect(button.textContent).toContain("2 cut off");
    await keyboardFocus(button);
    expect(tooltipText()).toBeNull();
  });

  it("marks the selected slide with aria-current and selects on click", async () => {
    const onSelect = vi.fn();
    await mount({ selected: true, onSelect });
    const button = rowButton();
    expect(button.getAttribute("aria-current")).toBe("true");
    await click(button);
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("the last slide's Delete is disabled with its reason", async () => {
    const onDelete = vi.fn();
    await mount({ count: 1, index: 0, onDelete });
    await click(buttonNamed("Actions for Sales")!);
    await waitFor(() => menuItem("Delete") !== null);
    const remove = menuItem("Delete")!;
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(descriptions(remove)).toContain(
      "A dashboard needs at least one slide.",
    );
    await click(remove);
    expect(onDelete).not.toHaveBeenCalled();
    // The only slide moves nowhere either.
    expect(menuItem("Move up")!.hasAttribute("data-disabled")).toBe(true);
    expect(menuItem("Move down")!.hasAttribute("data-disabled")).toBe(true);
  });

  it("the menu duplicates, moves and deletes; Duplicate says why not at the limit", async () => {
    const onMove = vi.fn();
    const onDelete = vi.fn();
    await mount({ onMove, onDelete, canAdd: false });
    const open = async () => {
      await click(buttonNamed("Actions for Sales")!);
      await waitFor(() => menuItem("Move up") !== null);
    };
    await open();
    expect(descriptions(menuItem("Duplicate")!)).toContain(
      "A dashboard has at most 12 slides.",
    );
    await click(menuItem("Move up")!);
    expect(onMove).toHaveBeenLastCalledWith(1);
    await open();
    await click(menuItem("Move down")!);
    expect(onMove).toHaveBeenLastCalledWith(3);
    await open();
    await click(menuItem("Delete")!);
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("Shift+F10 and the context menu key open the row's menu from the row", async () => {
    const onKeyDown = vi.fn();
    await mount({ compact: true, onKeyDown });
    const button = rowButton();
    button.focus();
    await press("F10", { shiftKey: true }, button);
    await waitFor(() => menuItem("Duplicate") !== null);
    // The menu takes the focus, as when its button opens it.
    await waitFor(
      () =>
        document
          .querySelector('[role="menu"]')
          ?.contains(document.activeElement) === true,
    );
    await press("Escape");
    await waitFor(() => menuItem("Duplicate") === null);
    // The focus is back on the row.
    await waitFor(() => document.activeElement === button);
    await press("ContextMenu", {}, button);
    await waitFor(() => menuItem("Duplicate") !== null);
    // Neither key reached the rail's own keys.
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it("in the compact rail a touch on the row scrolls, never drags; the handle takes touch on coarse pointers", async () => {
    const onPointerDown = vi.fn();
    await mount({
      compact: true,
      drag: {
        onPointerDown,
        onPointerMove: noop,
        onPointerUp: noop,
        onPointerCancel: noop,
      },
    });
    const press = async (target: Element, pointerType: string) => {
      const event = new MouseEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
      });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      Object.defineProperty(event, "pointerId", { value: 1 });
      await act(async () => {
        target.dispatchEvent(event);
      });
    };
    const button = rowButton();
    await press(button, "touch");
    expect(onPointerDown).not.toHaveBeenCalled();
    await press(button, "mouse");
    expect(onPointerDown).toHaveBeenCalledOnce();
    // The handle: hidden in the compact rail but on coarse pointers, and
    // only it stops the touch from scrolling.
    const handle = document.querySelector<HTMLElement>("li > span.touch-none")!;
    expect(handle.className).toContain("@max-[159px]/stage-rail:hidden");
    expect(handle.className).toContain(
      "@max-[159px]/stage-rail:pointer-coarse:grid",
    );
    expect(button.className).not.toContain("touch-none");
    await press(handle, "touch");
    expect(onPointerDown).toHaveBeenCalledTimes(2);
  });
});
