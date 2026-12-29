// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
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

  it("watches only the field's own layer and the body's children, not the whole page (#1455)", async () => {
    const observed: Array<{ target: Node; options: MutationObserverInit }> = [];
    const Native = MutationObserver;
    vi.stubGlobal(
      "MutationObserver",
      class extends Native {
        override observe(target: Node, options: MutationObserverInit) {
          observed.push({ target, options });
          super.observe(target, options);
        }
      },
    );
    const resize = stubWindow(1280, 800);
    const hook = await renderHook<boolean, boolean | null>(
      useReviewModeValue,
      true,
    );
    ({ unmount } = hook);
    // A flyout portalled to the body, its field focused.
    const layer = document.createElement("div");
    const input = document.createElement("input");
    layer.append(input);
    document.body.append(layer);
    input.focus();
    await resize(1280, 400);
    await hook.rerender(false);
    await tick();
    expect(observed).toEqual([
      { target: layer, options: { childList: true, subtree: true } },
      { target: document.body, options: { childList: true } },
    ]);
    // Still works: the layer goes, the focus falls to the body.
    layer.remove();
    await tick();
    expect(hook.current()).toBe(true);
  });
});

describe("useReviewModeValue's hold (#1455)", () => {
  it("a window change in the same batch as a new hold keeps the mode: the hold is read as it renders", async () => {
    const size = { width: 1280, height: 800 };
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
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    let setHold!: (hold: boolean) => void;
    let shown: boolean | null = null;
    function Probe() {
      const [hold, set] = useState(false);
      setHold = set;
      shown = useReviewModeValue(hold);
      return null;
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<Probe />));
    await tick();
    unmount = async () => {
      await act(async () => root.unmount());
    };
    expect(shown).toBe(false);
    // A flyout turns dirty and, before that render is committed, the
    // window turns narrow: one batch. The editor (and the flyout) stays.
    await act(async () => {
      setHold(true);
      size.width = 400;
      for (const listener of [...listeners]) listener();
    });
    expect(shown).toBe(false);
    // Let go: the window decides again.
    await act(async () => setHold(false));
    await tick();
    expect(shown).toBe(true);
  });
});
