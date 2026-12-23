// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount, press } from "../test/dom";

import { PaneDivider, type PaneDividerProps } from "./pane-divider";

/*
 * The divider SplitPane and StageFrame share, alone: a width from 100 to
 * 300 px that follows the pointer's x one to one (a pointer at x gives
 * the divider's centre there, so the width is x).
 */

const LIMITS = [100, 300] as const;
const clamp = (px: number) =>
  Math.round(Math.min(LIMITS[1], Math.max(LIMITS[0], px)));

function divider(props: Partial<PaneDividerProps> = {}) {
  return (
    <PaneDivider
      slotPrefix="test"
      label="Resize the panel"
      controls="panel"
      value={200}
      valueMin={LIMITS[0]}
      valueMax={LIMITS[1]}
      announce={(px) => ({ now: px, text: `${px} px` })}
      valueAfterKey={(px, key) =>
        key === "ArrowLeft"
          ? clamp(px - 10)
          : key === "ArrowRight"
            ? clamp(px + 10)
            : key === "Home"
              ? LIMITS[0]
              : key === "End"
                ? LIMITS[1]
                : px
      }
      valueAtPointer={(centre) => clamp(centre)}
      resetValue={150}
      onPreview={() => {}}
      onCommit={() => {}}
      {...props}
    />
  );
}

const handle = () => document.querySelector<HTMLElement>('[role="separator"]')!;

/** jsdom lays nothing out: the divider 16 px wide, centred on its value. */
function layout() {
  const element = handle();
  element.setPointerCapture = vi.fn();
  element.releasePointerCapture = vi.fn();
  element.getBoundingClientRect = () => {
    const centre = Number(element.getAttribute("aria-valuenow"));
    return {
      left: centre - 8,
      width: 16,
      right: centre + 8,
      x: centre - 8,
      top: 0,
      y: 0,
      height: 400,
      bottom: 400,
    } as DOMRect;
  };
  return element;
}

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
  await act(async () => {
    target.dispatchEvent(event);
  });
}

afterEach(cleanup);

describe("PaneDivider", () => {
  it("is a named vertical separator with its value, limits and pane", async () => {
    await mount(divider());
    const element = handle();
    expect(element.getAttribute("aria-label")).toBe("Resize the panel");
    expect(element.getAttribute("aria-orientation")).toBe("vertical");
    expect(element.getAttribute("aria-valuenow")).toBe("200");
    expect(element.getAttribute("aria-valuemin")).toBe("100");
    expect(element.getAttribute("aria-valuemax")).toBe("300");
    expect(element.getAttribute("aria-valuetext")).toBe("200 px");
    expect(element.getAttribute("aria-controls")).toBe("panel");
    expect(element.tabIndex).toBe(0);
    expect(element.getAttribute("data-slot")).toBe("test-handle");
  });

  it("passes native attributes on to the separator", async () => {
    await mount(divider({ "data-testid": "split", "aria-describedby": "why" }));
    expect(handle().getAttribute("data-testid")).toBe("split");
    expect(handle().getAttribute("aria-describedby")).toBe("why");
  });

  it("commits once per key that changes the value, and none for one that does not", async () => {
    const onCommit = vi.fn();
    const { rerender } = await mount(divider({ onCommit }));
    handle().focus();
    const event = await press("ArrowRight");
    expect(event.defaultPrevented).toBe(true);
    expect(onCommit.mock.calls).toEqual([[210]]);
    await rerender(divider({ onCommit, value: 300 }));
    await press("End");
    await press("ArrowRight");
    expect(onCommit).toHaveBeenCalledTimes(1);
    await press("Home");
    expect(onCommit.mock.calls).toEqual([[210], [100]]);
    // Not its key: the page may scroll.
    expect((await press("ArrowUp")).defaultPrevented).toBe(false);
  });

  it("commits the reset value on a double click", async () => {
    const onCommit = vi.fn();
    await mount(divider({ onCommit }));
    await act(async () => {
      handle().dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(onCommit.mock.calls).toEqual([[150]]);
  });

  it("previews every move without committing, and commits once on release", async () => {
    const onCommit = vi.fn();
    const onPreview = vi.fn();
    const onDraggingChange = vi.fn();
    await mount(divider({ onCommit, onPreview, onDraggingChange }));
    const element = layout();
    await pointer(element, "pointerdown", 200);
    expect(element.setPointerCapture).toHaveBeenCalledWith(1);
    expect(element.hasAttribute("data-dragging")).toBe(true);
    expect(onDraggingChange.mock.calls).toEqual([[true]]);
    await pointer(element, "pointermove", 230);
    await pointer(element, "pointermove", 260);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onPreview.mock.calls).toEqual([[230], [260]]);
    expect(element.getAttribute("aria-valuenow")).toBe("260");
    expect(element.getAttribute("aria-valuetext")).toBe("260 px");
    await pointer(element, "pointerup", 260);
    expect(onCommit.mock.calls).toEqual([[260]]);
    expect(element.hasAttribute("data-dragging")).toBe(false);
    expect(onDraggingChange.mock.calls).toEqual([[true], [false]]);
    // A lost capture after the release reports nothing more.
    await pointer(element, "lostpointercapture", 260);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("keeps the offset at which it was grabbed", async () => {
    const onCommit = vi.fn();
    await mount(divider({ onCommit }));
    const element = layout();
    // Grabbed 5 px right of its centre: the centre follows at -5.
    await pointer(element, "pointerdown", 205);
    await pointer(element, "pointermove", 255);
    await pointer(element, "pointerup", 255);
    expect(onCommit.mock.calls).toEqual([[250]]);
  });

  it("goes back to the value before the drag on pointercancel", async () => {
    const onCommit = vi.fn();
    const onPreview = vi.fn();
    await mount(divider({ onCommit, onPreview }));
    const element = layout();
    await pointer(element, "pointerdown", 200);
    await pointer(element, "pointermove", 280);
    await pointer(element, "pointercancel", 280);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onPreview).toHaveBeenLastCalledWith(200);
    expect(element.getAttribute("aria-valuenow")).toBe("200");
  });

  it("ignores a second pointer, the right button and a click without movement", async () => {
    const onCommit = vi.fn();
    await mount(divider({ onCommit }));
    const element = layout();
    for (const init of [{ isPrimary: false }, { button: 2 }]) {
      await pointer(element, "pointerdown", 200, init);
      await pointer(element, "pointermove", 260, init);
      await pointer(element, "pointerup", 260, init);
    }
    expect(element.setPointerCapture).not.toHaveBeenCalled();
    await pointer(element, "pointerdown", 200);
    await pointer(element, "pointerup", 200);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("ignores a move its caller has no value for", async () => {
    const onPreview = vi.fn();
    await mount(divider({ onPreview, valueAtPointer: () => null }));
    const element = layout();
    await pointer(element, "pointerdown", 200);
    await pointer(element, "pointermove", 260);
    expect(onPreview).not.toHaveBeenCalled();
  });
});
