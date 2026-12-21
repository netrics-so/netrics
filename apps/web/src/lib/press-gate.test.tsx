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
      onPointerDown={gate.onPointerDown}
      onKeyDown={gate.onKeyDown}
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
});
