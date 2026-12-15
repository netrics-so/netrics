// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { releaseHistoryGuard, useLeaveGuard } from "@/lib/leave-guard";

import { HashFocus } from "./hash-focus";

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

const frames = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });

function Page() {
  return (
    <>
      <HashFocus ids={["danger-zone"]} />
      <a href="#danger-zone">Delete…</a>
      <a href="#other">Other</a>
      <section id="danger-zone">
        <h2>Danger zone</h2>
      </section>
      <section id="other">
        <h2>Other</h2>
      </section>
    </>
  );
}

describe("HashFocus", () => {
  it("opened on #danger-zone: its heading has the focus", async () => {
    Element.prototype.scrollIntoView = () => {};
    window.history.replaceState(null, "", "/#danger-zone");
    ({ unmount } = await mountI18n(<Page />));
    await frames();
    expect(document.activeElement?.textContent).toBe("Danger zone");
    expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  });

  it("a malformed hash is ignored, without an error", async () => {
    Element.prototype.scrollIntoView = () => {};
    window.history.replaceState(null, "", "/#%E0%A4");
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => errors.push(event.error);
    window.addEventListener("error", onError);
    try {
      ({ unmount } = await mountI18n(<Page />));
      await frames();
      expect(errors).toEqual([]);
      expect(document.activeElement).toBe(document.body);
    } finally {
      window.removeEventListener("error", onError);
    }
  });

  it("a link to it moves the focus there; other anchors are left alone", async () => {
    Element.prototype.scrollIntoView = () => {};
    ({ unmount } = await mountI18n(<Page />));
    await frames();
    expect(document.activeElement).toBe(document.body);
    const [toDanger, toOther] = [...document.querySelectorAll("a")];
    await act(async () => toOther!.click());
    await frames();
    expect(document.activeElement).toBe(document.body);
    await act(async () => toDanger!.click());
    await frames();
    expect(document.activeElement?.textContent).toBe("Danger zone");
  });

  // #1267: the work it schedules (a frame, then a timer) must not run once
  // it is gone: a test's environment may be torn down by then. The page
  // stays (it is outside the root), so work that ran would move the focus.
  describe.each([
    { when: "opening on the hash", settled: false, start: () => {} },
    {
      when: "a link to it",
      settled: true,
      start: () => document.querySelector<HTMLAnchorElement>("a")!.click(),
    },
    {
      when: "Back or Forward",
      settled: true,
      start: () => window.dispatchEvent(new PopStateEvent("popstate")),
    },
    {
      when: "a hash change",
      settled: true,
      start: () => window.dispatchEvent(new HashChangeEvent("hashchange")),
    },
  ])("unmounted while $when is pending", ({ settled, start }) => {
    // Its two stages: the frame is pending, then (the frame has run) the
    // timer that lands; #1267 was the timer.
    it.each(["frame", "timer"] as const)(
      "in its %s: nothing runs afterwards",
      (stage) => {
        vi.useFakeTimers({
          toFake: [
            "setTimeout",
            "clearTimeout",
            "requestAnimationFrame",
            "cancelAnimationFrame",
          ],
        });
        const scrolled = vi.fn();
        Element.prototype.scrollIntoView = scrolled;
        window.history.replaceState(null, "", "/#danger-zone");
        document.body.innerHTML =
          '<a href="#danger-zone">Delete…</a>' +
          '<section id="danger-zone"><h2>Danger zone</h2></section>';
        (
          globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
        ).IS_REACT_ACT_ENVIRONMENT = true;
        const container = document.createElement("div");
        document.body.append(container);
        const root = createRoot(container);
        let mounted = true;
        const gone = () => {
          if (mounted) act(() => root.unmount());
          mounted = false;
        };
        // afterEach: unmounted even when an assertion below fails.
        unmount = async () => {
          gone();
          vi.useRealTimers();
        };
        act(() => root.render(<HashFocus ids={["danger-zone"]} />));
        if (settled) {
          // The landing on mount is done; the focus goes back.
          act(() => vi.runAllTimers());
          expect(scrolled).toHaveBeenCalledOnce();
          (document.activeElement as HTMLElement).blur();
          scrolled.mockClear();
        }
        start();
        if (stage === "timer") {
          vi.advanceTimersToNextFrame();
          expect(scrolled).not.toHaveBeenCalled();
        }
        expect(vi.getTimerCount()).toBeGreaterThan(0);
        gone();
        expect(vi.getTimerCount()).toBe(0);
        expect(() => vi.runAllTimers()).not.toThrow();
        expect(scrolled).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(document.body);
      },
    );
  });

  it("a leave guard's own history step (its extra entry taken back) moves no focus", async () => {
    Element.prototype.scrollIntoView = () => {};
    await new Promise((resolve) => setTimeout(resolve, 100));
    window.history.replaceState(null, "", "/settings#danger-zone");
    let setDirty: (dirty: boolean) => void = () => {};
    function Guarded() {
      const [dirty, set] = useState(false);
      setDirty = set;
      return (
        <>
          {useLeaveGuard(dirty, undefined, { history: true })}
          <button type="button">Replace key</button>
        </>
      );
    }
    ({ unmount } = await mountI18n(
      <>
        <Page />
        <Guarded />
      </>,
    ));
    await frames();
    expect(document.activeElement?.textContent).toBe("Danger zone");
    const opener = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Replace key",
    )!;
    await act(async () => setDirty(true));
    await frames();
    opener.focus();
    // Saved: the guard takes its extra entry back (a popstate, same URL).
    await act(async () => setDirty(false));
    for (let i = 0; i < 5; i++) await frames();
    expect(window.location.hash).toBe("#danger-zone");
    expect(document.activeElement).toBe(opener);
    await releaseHistoryGuard();
  });
});
