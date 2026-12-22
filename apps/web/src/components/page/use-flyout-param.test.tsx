// @vitest-environment jsdom
import { act, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import {
  pushPageState,
  replacePageState,
  subscribePageState,
} from "@/lib/leave-guard";

import {
  useCloseWhenGone,
  useFlyoutParam,
  type FlyoutParam,
} from "./use-flyout-param";

// The router as Next.js has it: the search parameters follow the
// history's pushState, replaceState and traversals.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () =>
    useSyncExternalStore(
      subscribePageState,
      () => window.location.pathname,
      () => "/",
    ),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        subscribePageState,
        () => window.location.search,
        () => "",
      ),
    ),
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", () => ({
  useNotify: () => notify,
}));

let flyout: FlyoutParam | null = null;
function Probe({
  name,
  options,
}: {
  name: string;
  options?: Parameters<typeof useFlyoutParam>[1];
}) {
  flyout = useFlyoutParam(name, options);
  return null;
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
const path = () => window.location.pathname + window.location.search;
const still = async () => {
  for (let i = 0, last = ""; i < 20; i++) {
    await settle();
    if (path() === last) return;
    last = path();
  }
};

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  // The traversals of an earlier test have landed.
  await new Promise((resolve) => setTimeout(resolve, 100));
  notify.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  flyout = null;
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("useFlyoutParam", () => {
  it("open pushes one entry and close goes back", async () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w1/dashboards?view=grid",
    );
    ({ unmount } = await mountI18n(<Probe name="new" />));
    expect(flyout?.value).toBeNull();
    const length = window.history.length;
    await act(async () => flyout?.open("blank"));
    await settle();
    expect(window.history.length).toBe(length + 1);
    expect(path()).toBe("/workspaces/w1/dashboards?view=grid&new=blank");
    expect(flyout?.value).toBe("blank");
    await act(async () => flyout?.close());
    await still();
    expect(path()).toBe("/workspaces/w1/dashboards?view=grid");
    expect(flyout?.value).toBeNull();
    // Back, not a second entry: Forward would open it again.
    expect(window.history.length).toBe(length + 1);
  });

  it("close after a direct load replaces and drops the also-parameters", async () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w1/screens?pair=1&dashboard=d1&code=ABC123&keep=1",
    );
    ({ unmount } = await mountI18n(
      <Probe name="pair" options={{ also: ["dashboard", "code"] }} />,
    ));
    expect(flyout?.value).toBe("1");
    const length = window.history.length;
    await act(async () => flyout?.close());
    await still();
    expect(path()).toBe("/workspaces/w1/screens?keep=1");
    expect(window.history.length).toBe(length);
    expect(flyout?.value).toBeNull();
  });

  it("an invalid value reads null, is dropped by replace and notifies once", async () => {
    window.history.replaceState(null, "", "/workspaces/w1/goals?goal=nope&q=x");
    const length = window.history.length;
    ({ unmount } = await mountI18n(
      <Probe
        name="goal"
        options={{
          valid: (value) => value === "new" || UUID.test(value),
          invalidNotice: "That goal no longer exists.",
        }}
      />,
    ));
    expect(flyout?.value).toBeNull();
    await still();
    expect(path()).toBe("/workspaces/w1/goals?q=x");
    expect(window.history.length).toBe(length);
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      kind: "error",
      title: "That goal no longer exists.",
    });
    // A valid one opens, and tells nothing.
    await act(async () => flyout?.open("new"));
    await settle();
    expect(flyout?.value).toBe("new");
    expect(notify).toHaveBeenCalledOnce();
  });

  it("href keeps the page's other parameters", async () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w1/dashboards?view=grid&q=rev",
    );
    ({ unmount } = await mountI18n(
      <Probe name="onscreens" options={{ also: ["mode"] }} />,
    ));
    expect(flyout?.href("d1")).toBe(
      "/workspaces/w1/dashboards?view=grid&q=rev&onscreens=d1",
    );
    expect(flyout?.href("d1", { mode: "pick", q: null })).toBe(
      "/workspaces/w1/dashboards?view=grid&onscreens=d1&mode=pick",
    );
  });

  it("I1: opened by a link to href() (a ShallowLink), close goes back: no dead entry", async () => {
    window.history.replaceState(null, "", "/start");
    window.history.pushState(null, "", "/workspaces/w1/screens?view=all");
    ({ unmount } = await mountI18n(<Probe name="screen" />));
    const length = window.history.length;
    // What ShallowLink does with the href: a page state of its own.
    await act(async () => pushPageState(flyout!.href("s1")));
    await settle();
    expect(flyout?.value).toBe("s1");
    expect(window.history.length).toBe(length + 1);
    await act(async () => flyout?.close());
    await still();
    expect(path()).toBe("/workspaces/w1/screens?view=all");
    expect(flyout?.value).toBeNull();
    expect(window.history.length).toBe(length + 1);
    // No twin of the page below: the next Back leaves it.
    window.history.back();
    await still();
    expect(path()).toBe("/start");
  });

  it("I1: after a reload (the hook mounted anew) or a write in place, close still goes back", async () => {
    window.history.replaceState(null, "", "/start");
    window.history.pushState(null, "", "/workspaces/w1/goals");
    ({ unmount } = await mountI18n(<Probe name="goal" />));
    await act(async () => flyout?.open("new"));
    await settle();
    // A write in place while open (a tab inside the flyout).
    await act(async () =>
      replacePageState("/workspaces/w1/goals?goal=new&step=2"),
    );
    // A reload: the hook mounts anew, the entry keeps its marks.
    await unmount?.();
    ({ unmount } = await mountI18n(<Probe name="goal" />));
    expect(flyout?.value).toBe("new");
    const length = window.history.length;
    await act(async () => flyout?.close());
    await still();
    expect(path()).toBe("/workspaces/w1/goals");
    expect(window.history.length).toBe(length);
    window.history.back();
    await still();
    expect(path()).toBe("/start");
  });
});

describe("useCloseWhenGone", () => {
  const close = vi.fn();
  let closeOnce: () => void = () => {};
  function Gone({ value, shown }: { value: string | null; shown: unknown }) {
    const param: FlyoutParam = {
      value,
      open: () => {},
      close,
      href: () => "",
    };
    closeOnce = useCloseWhenGone(param, shown);
    return null;
  }
  let root: Root | null = null;
  const show = (value: string | null, shown: unknown) =>
    act(async () => {
      root ??= createRoot(document.createElement("div"));
      root.render(<Gone value={value} shown={shown} />);
    });

  afterEach(async () => {
    close.mockReset();
    await act(async () => root?.unmount());
    root = null;
  });

  it("closes once by itself when the shown thing left the list", async () => {
    await show("p1", { id: "p1" });
    expect(close).not.toHaveBeenCalled();
    await show("p1", null);
    await show("p1", null);
    expect(close).toHaveBeenCalledTimes(1);
    // The flyout's own close for the same opening steps back no more.
    act(() => closeOnce());
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes once per opening", async () => {
    await show("p1", { id: "p1" });
    act(() => closeOnce());
    act(() => closeOnce());
    expect(close).toHaveBeenCalledTimes(1);
    await show(null, null);
    await show("p1", { id: "p1" });
    act(() => closeOnce());
    expect(close).toHaveBeenCalledTimes(2);
  });
});
