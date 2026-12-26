// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderHook } from "../test-hook";
import { useReviewModeValue } from "./use-review-mode";

/*
 * The review-mode switch's wait for a typing focus (web UI redesign,
 * stage 5, Task 22, from Task 17's re-review 3, m1 and m2): when a dirty
 * layer lets go while a field that takes typing has the focus, the switch
 * waits for the focus to leave that field. It must not stick when the
 * field leaves the page with its layer (no focusout comes then), and the
 * wait must not outlive its release.
 */

/** A window the test resizes (min-width and min-height queries). */
function stubWindow(width: number, height: number) {
  const size = { width, height };
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return [...query.matchAll(/min-(width|height): (\d+)px/g)].every(
        ([, side, px]) => size[side as "width" | "height"] >= Number(px),
      );
    },
    media: query,
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  return async (nextWidth: number, nextHeight: number) => {
    size.width = nextWidth;
    size.height = nextHeight;
    await act(async () => {
      for (const listener of [...listeners]) listener();
    });
  };
}

const tick = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

function field(type: "text" | "button" = "text") {
  const element = document.createElement(type === "text" ? "input" : "button");
  document.body.append(element);
  return element;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("useReviewModeValue's wait for a typing focus", () => {
  it("ends when the focused field leaves the page with its layer (no focusout)", async () => {
    // A laptop window made low while a flyout holds the editor.
    const resize = stubWindow(1280, 800);
    const hook = await renderHook<boolean, boolean | null>(
      useReviewModeValue,
      true,
    );
    ({ unmount } = hook);
    const input = field();
    input.focus();
    await resize(1280, 400);
    expect(hook.current()).toBe(false);
    // The layer turns clean while its field has the focus: the editor
    // stays while the person types there.
    await hook.rerender(false);
    await tick();
    expect(hook.current()).toBe(false);
    // Enter saves and closes the layer: its field goes, the focus falls
    // to the body without a focusout.
    input.remove();
    await tick();
    expect(document.activeElement).toBe(document.body);
    expect(hook.current()).toBe(true);
  });

  it("does not outlive its release: a later hold's release decides again", async () => {
    const resize = stubWindow(1280, 800);
    const hook = await renderHook<boolean, boolean | null>(
      useReviewModeValue,
      true,
    );
    ({ unmount } = hook);
    const input = field();
    input.focus();
    await resize(1280, 400);
    // Let go while typing: the wait starts.
    await hook.rerender(false);
    await tick();
    expect(hook.current()).toBe(false);
    // Typing makes the layer dirty again, then the focus moves to a
    // button and the layer lets go there: review mode.
    await hook.rerender(true);
    await tick();
    const button = field("button");
    await act(async () => button.focus());
    await tick();
    expect(hook.current()).toBe(false);
    await hook.rerender(false);
    await tick();
    expect(hook.current()).toBe(true);
    // In review mode someone types in a field and the window grows back:
    // the editor comes (no wait is left over from the first release).
    const other = field();
    await act(async () => other.focus());
    await tick();
    await resize(1280, 800);
    await tick();
    expect(hook.current()).toBe(false);
  });
});
