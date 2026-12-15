// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { releaseHistoryGuard, useLeaveGuard } from "@/lib/leave-guard";

import { useUrlState } from "./use-url-state";

const push = vi.fn();
const replace = vi.fn();
let search = "result=failed&page=3&keep=me";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh: () => {} }),
  usePathname: () => "/workspaces/w1/sync",
  useSearchParams: () => new URLSearchParams(search),
}));

let state: ReturnType<typeof useUrlState> | null = null;
function Probe() {
  state = useUrlState();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  push.mockClear();
  replace.mockClear();
  ({ unmount } = await mountI18n(<Probe />));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  search = "result=failed&page=3&keep=me";
});

describe("useUrlState", () => {
  it("builds the href of a change without navigating", () => {
    expect(state?.href({ page: "4", result: null })).toBe(
      "/workspaces/w1/sync?page=4&keep=me",
    );
    expect(push).not.toHaveBeenCalled();
    expect(state?.pending).toBe(false);
  });

  it("reads a parameter, null when missing", () => {
    expect(state?.get("result")).toBe("failed");
    expect(state?.get("page")).toBe("3");
    expect(state?.get("source")).toBeNull();
  });

  it("pushes the changed query, keeping the rest and dropping nulls", () => {
    act(() => state?.set({ result: "succeeded", page: null }));
    expect(push).toHaveBeenCalledWith(
      "/workspaces/w1/sync?result=succeeded&keep=me",
      { scroll: false },
    );
    expect(replace).not.toHaveBeenCalled();
  });

  it("writes a shallow change with history.replaceState(null): no navigation, the rest of the current URL kept", () => {
    const spy = vi.spyOn(window.history, "replaceState");
    window.history.replaceState(null, "", "/workspaces/w1/sync?keep=me&q=a");
    spy.mockClear();
    state?.shallow({ q: "ab", filter: "setup" });
    expect(spy).toHaveBeenCalledExactlyOnceWith(
      null,
      "",
      "/workspaces/w1/sync?keep=me&q=ab&filter=setup",
    );
    state?.shallow({ q: null, filter: null, keep: null });
    expect(window.location.pathname + window.location.search).toBe(
      "/workspaces/w1/sync",
    );
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("keeps the URL's fragment in a shallow change (an old anchor still to follow)", () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w1/connections/c1?oauth=reauthorized#finish-setup",
    );
    state?.shallow({ oauth: null });
    expect(
      window.location.pathname + window.location.search + window.location.hash,
    ).toBe("/workspaces/w1/connections/c1#finish-setup");
  });

  it("pushes a shallow change as its own history entry when asked (a tab)", () => {
    window.history.replaceState(null, "", "/workspaces/w1/data?q=a&page=2");
    const length = window.history.length;
    const replaced = vi.spyOn(window.history, "replaceState");
    state?.shallow({ section: "models", q: null, page: null }, "push");
    expect(window.history.length).toBe(length + 1);
    expect(window.location.pathname + window.location.search).toBe(
      "/workspaces/w1/data?section=models",
    );
    expect(replaced).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    replaced.mockRestore();
  });

  it("pushes nothing when the URL would not change (the current tab again)", () => {
    window.history.replaceState(null, "", "/workspaces/w1/data?section=models");
    const length = window.history.length;
    state?.shallow({ section: "models", q: null }, "push");
    expect(window.history.length).toBe(length);
  });

  it("replaces instead when asked, and leaves no bare ? behind", () => {
    act(() => state?.set({ result: null, page: null, keep: null }, "replace"));
    expect(replace).toHaveBeenCalledWith("/workspaces/w1/sync", {
      scroll: false,
    });
  });

  describe("on the leave guard's extra entry (#1152)", () => {
    function Guarded() {
      return <>{useLeaveGuard(true, undefined, { history: true })}</>;
    }
    const settle = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
    const mark = () =>
      (window.history.state as Record<string, unknown> | null)?.[
        "netricsLeaveGuard"
      ];
    let unmountGuard: (() => Promise<void>) | null = null;
    beforeEach(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      window.history.replaceState(null, "", "/workspaces/w1/data?model=m");
      ({ unmount: unmountGuard } = await mountI18n(<Guarded />));
      await settle();
    });
    afterEach(async () => {
      await unmountGuard?.();
      unmountGuard = null;
      await releaseHistoryGuard();
    });

    it("shallow replace on the guard's entry keeps the guard's mark in history.state", async () => {
      const armed = mark();
      expect(typeof armed).toBe("string");
      state?.shallow({ q: "rev" });
      expect(window.location.pathname + window.location.search).toBe(
        "/workspaces/w1/data?model=m&q=rev",
      );
      expect(mark()).toBe(armed);
    });

    it("shallow push on the guard's entry replaces it and leaves one entry", async () => {
      const length = window.history.length;
      expect(typeof mark()).toBe("string");
      state?.shallow({ tab: "fields" }, "push");
      expect(window.location.pathname + window.location.search).toBe(
        "/workspaces/w1/data?model=m&tab=fields",
      );
      // The extra entry became the new one: no twin of the page below.
      expect(window.history.length).toBe(length);
      expect(mark()).toBeUndefined();
    });
  });
});
