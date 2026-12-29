// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { PRESS_SETTLE_MS, usePressGate } from "./press-gate";

/*
 * The press gate of a step's action (usePressGate): a pointer press
 * counts only when it began PRESS_SETTLE_MS after the step showed, never
 * as a double click's second click; keyboard presses count at once, a
 * held key once.
 */

const pressed = vi.fn();
let show: (step: number) => void = () => {};
function Step() {
  const [step, setStep] = useState(1);
  show = setStep;
  const gate = usePressGate(step);
  return (
    <button
      type="button"
      {...gate.buttonProps}
      onClick={(event) => {
        if (gate.accept(event)) pressed(step);
      }}
    >
      Create
    </button>
  );
}

const button = () => document.querySelector("button")!;
/** A pointer press: down, then the click the browser sends. */
const pointerPress = (detail = 1) =>
  act(async () => {
    button().dispatchEvent(new Event("pointerdown", { bubbles: true }));
    button().dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
  });
/** Enter or assistive technology: a click with detail 0, no pointer. */
const keyPress = () =>
  act(async () => {
    button().dispatchEvent(
      new MouseEvent("click", { bubbles: true, detail: 0 }),
    );
  });
/** A mouse's pointer event on `target` (the button unless named). */
const mouse = (type: string, target: EventTarget = button()) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      pointerType: "mouse",
      relatedTarget: type === "pointerout" ? document.body : null,
    }),
  );
/** The browser's next task: what a press's release leaves for after it. */
const nextTask = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const later = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });

let unmount: () => Promise<void> = async () => {};
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["performance"] });
  pressed.mockClear();
  ({ unmount } = await mountI18n(<Step />));
  await act(async () => show(2));
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("usePressGate", () => {
  it("a mouse double click: its second click never counts", async () => {
    await later(PRESS_SETTLE_MS);
    await pointerPress(2);
    expect(pressed).not.toHaveBeenCalled();
  });

  it("a slow second click inside the moment after the step showed does not count", async () => {
    await later(PRESS_SETTLE_MS - 100);
    await pointerPress(1);
    expect(pressed).not.toHaveBeenCalled();
  });

  it("a click after the moment counts, once", async () => {
    await later(PRESS_SETTLE_MS);
    await pointerPress(1);
    expect(pressed).toHaveBeenCalledOnce();
    expect(pressed).toHaveBeenCalledWith(2);
  });

  it("a touch double tap that reports detail 1 does not count on the new step", async () => {
    await later(150);
    await pointerPress(1);
    expect(pressed).not.toHaveBeenCalled();
  });

  it("Enter (or assistive technology) counts at once; a held key does not repeat", async () => {
    await keyPress();
    expect(pressed).toHaveBeenCalledOnce();
    const repeat = new KeyboardEvent("keydown", {
      key: "Enter",
      repeat: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => button().dispatchEvent(repeat));
    expect(repeat.defaultPrevented).toBe(true);
  });

  it("a click with detail 1 and no pointer-down (a screen reader's in Firefox) counts at once", async () => {
    await act(async () => {
      button().dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(pressed).toHaveBeenCalledOnce();
  });

  it("a click with detail 0 and no pointer-down counts at once", async () => {
    await keyPress();
    expect(pressed).toHaveBeenCalledOnce();
  });

  it("a new step starts the moment again", async () => {
    await later(PRESS_SETTLE_MS);
    await act(async () => show(3));
    await later(100);
    await pointerPress(1);
    expect(pressed).not.toHaveBeenCalled();
  });
  it("a pointer-down on the step before, whose click comes after the step changed, does not count (N1: a touch double tap on a Continue that stays)", async () => {
    await later(PRESS_SETTLE_MS);
    // The second tap's pointer-down lands while step 2 still shows…
    await act(async () => {
      button().dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    // …the first tap's step change commits on the same button…
    await act(async () => show(3));
    // …and the second tap's click (detail 1) arrives on step 3.
    await act(async () => {
      button().dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(pressed).not.toHaveBeenCalled();
  });

  it("a pointer-down that never became a click does not refuse the next keyboard press (N2)", async () => {
    // Pressed early, then scrolled away (pointercancel): no click.
    await act(async () => {
      button().dispatchEvent(new Event("pointerdown", { bubbles: true }));
      button().dispatchEvent(new Event("pointercancel", { bubbles: true }));
    });
    await keyPress();
    expect(pressed).toHaveBeenCalledOnce();
  });

  it("a keyboard click (detail 0) counts even after a mouse press dragged off the button (N2)", async () => {
    await act(async () => {
      button().dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    await keyPress();
    expect(pressed).toHaveBeenCalledOnce();
  });

  it("a mouse press dragged off the button and released elsewhere is forgotten (N2)", async () => {
    await act(async () => {
      mouse("pointerdown");
      // React hears a leave from the pointer going out to another node.
      mouse("pointerout");
      // Released over another node: its click is not the button's.
      mouse("pointerup", document.body);
    });
    await nextTask();
    await later(PRESS_SETTLE_MS);
    // A click without a pointer-down of its own (a screen reader's).
    await act(async () => {
      button().dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(pressed).toHaveBeenCalledOnce();
  });

  it("an early mouse press dragged off the button and back before its release does not count", async () => {
    await act(async () => {
      mouse("pointerdown");
      mouse("pointerout");
      mouse("pointerover");
      mouse("pointerup");
      button().dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(pressed).not.toHaveBeenCalled();
  });

  it("a mouse double click across a step change whose click never reached the button leaves no early press behind", async () => {
    // The second press lands early on the new step; the browser sends
    // its click to an ancestor (its pointer-down began on the button the
    // step change replaced), never to this button.
    await act(async () => {
      mouse("pointerdown");
      mouse("pointerup");
    });
    await nextTask();
    await later(PRESS_SETTLE_MS);
    // A screen reader's click later: detail 1, no pointer-down.
    await act(async () => {
      button().dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(pressed).toHaveBeenCalledOnce();
  });
});
