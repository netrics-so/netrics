// @vitest-environment jsdom
import { act, useState, useSyncExternalStore, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  useFlyoutParam,
  type FlyoutParam,
} from "@/components/page/use-flyout-param";
import { mountI18n } from "@/lib/i18n/test-render";

import {
  LeaveGuardLayer,
  pushPageState,
  releaseHistoryGuard,
  subscribePageState,
  useLeaveGuard,
} from "./leave-guard";

/*
 * Fix round 2: the guard's marks outlive Next.js's own writes to the
 * entry (a router refresh replaces its state with router state only),
 * every leftover entry is known from the entry itself, and a page state
 * pushed before the editor was dirty is no reason to ask.
 */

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

/** What Next.js writes at `router.refresh()`: its own state, same URL. */
const refresh = () =>
  act(async () => {
    window.history.replaceState({ __NA: true }, "", window.location.href);
  });
/** A `router.push` to another page: Next's state on a new entry. */
const routerPush = (href: string) =>
  act(async () => {
    window.history.pushState({ __NA: true }, "", href);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });

const pause = (ms = 25) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const path = () => window.location.pathname + window.location.search;
const question = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
async function still() {
  let last = "";
  for (let i = 0; i < 40; i++) {
    await pause();
    const now = `${path()}|${question() ?? ""}`;
    if (now === last) return;
    last = now;
  }
}
async function back() {
  window.history.back();
  await still();
}
async function answer(text: "Stay" | "Leave") {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-slot="modal"] button',
    ),
  ].find((element) => element.textContent === text)!;
  await act(async () => button.click());
  await still();
}

const page: {
  flyout: FlyoutParam | null;
  setLayer: (dirty: boolean) => void;
  setEditor: (dirty: boolean) => void;
} = { flyout: null, setLayer: () => {}, setEditor: () => {} };

/** A list page with a flyout (URL state) whose guard is a layer. */
function ListPage() {
  const flyout = useFlyoutParam("flyout");
  const [layer, setLayer] = useState(false);
  page.flyout = flyout;
  page.setLayer = setLayer;
  return (
    <LeaveGuardLayer>
      <Layer dirty={layer} />
    </LeaveGuardLayer>
  );
}
function Layer({ dirty }: { dirty: boolean }) {
  return <>{useLeaveGuard(dirty, "Leave the flyout?", { history: true })}</>;
}
/** An editor page whose tabs are page states. */
function EditorPage() {
  const [dirty, setDirty] = useState(false);
  page.setEditor = setDirty;
  return <>{useLeaveGuard(dirty, "Leave the editor?", { history: true })}</>;
}
function App() {
  const pathname = useSyncExternalStore(
    subscribePageState,
    () => window.location.pathname,
    () => "/",
  );
  if (pathname === "/ed") return <EditorPage />;
  if (pathname.startsWith("/list") || pathname.startsWith("/page"))
    return <ListPage key={pathname} />;
  return <p>{pathname}</p>;
}

let unmount: (() => Promise<void>) | null = null;
async function start(first: string) {
  await new Promise((resolve) => setTimeout(resolve, 600));
  window.history.replaceState(null, "", "/before");
  window.history.pushState(null, "", first);
  ({ unmount } = await mountI18n(<App />));
  await still();
}
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  await releaseHistoryGuard();
});

/** Dirty the flyout's guard, then save (clean again). */
async function dirtyThenSave() {
  await act(async () => page.setLayer(true));
  await still();
  await act(async () => page.setLayer(false));
  await still();
}

describe("N1: Next's refresh rewrites the entry's state", () => {
  it("A: save then refresh, three times: one Back leaves, no dead press", async () => {
    await start("/list");
    const length = window.history.length;
    for (let i = 0; i < 3; i++) {
      await dirtyThenSave();
      await refresh();
    }
    expect(window.history.length).toBeLessThanOrEqual(length + 1);
    await back();
    expect(path()).toBe("/before");
  });

  it("B: a URL flyout dirtied, saved, the list refreshed, then closed: Back, not a dead entry", async () => {
    await start("/list");
    await act(async () => page.flyout!.open("x"));
    await still();
    await dirtyThenSave();
    await refresh();
    await act(async () => page.flyout!.close());
    await still();
    expect(path()).toBe("/list");
    await back();
    expect(path()).toBe("/before");
  });

  it("C: a clean URL flyout, any refresh, then closed: Back, not a dead entry", async () => {
    await start("/list");
    await act(async () => page.flyout!.open("x"));
    await still();
    await refresh();
    await act(async () => page.flyout!.close());
    await still();
    expect(path()).toBe("/list");
    await back();
    expect(path()).toBe("/before");
  });
});

describe("N2: every leftover entry is known", () => {
  it("a save on page 1, a link to page 2, a save there: Back, Back reach the page before", async () => {
    await start("/page1");
    await dirtyThenSave();
    await routerPush("/page2");
    await still();
    await dirtyThenSave();
    await back();
    expect(path()).toBe("/page1");
    await back();
    expect(path()).toBe("/before");
  });
});

describe("O1: a page state pushed before the editor was dirty", () => {
  it("tab, then typing, then Back: back to the editor's first state without a question; the next Back asks; Leave leaves", async () => {
    await start("/ed");
    await act(async () => pushPageState("/ed?tab=a"));
    await still();
    await act(async () => page.setEditor(true));
    await still();
    await back();
    expect(question()).toBeNull();
    expect(path()).toBe("/ed");
    await back();
    expect(question()).toContain("Leave the editor?");
    await answer("Leave");
    expect(path()).toBe("/before");
  });

  it("tab, then typing, Back, Back, Stay: still guarded, nothing moved", async () => {
    await start("/ed");
    await act(async () => pushPageState("/ed?tab=a"));
    await still();
    await act(async () => page.setEditor(true));
    await still();
    await back();
    const length = window.history.length;
    await back();
    expect(question()).toContain("Leave the editor?");
    await answer("Stay");
    expect(path()).toBe("/ed");
    expect(window.history.length).toBe(length);
    await back();
    expect(question()).toContain("Leave the editor?");
  });
});

/*
 * Fix round 3 (I-A): a history guard mounted on only some states of a
 * route. Task 25's shape: one form per `?tab=`, each with its own guard,
 * the tab changed by the router's push; and an item editor under
 * `?item=` opened after a pushed filter.
 */
const forms: { setDirty: (dirty: boolean) => void } = { setDirty: () => {} };
function TabForm({ tab }: { tab: string }) {
  const [dirty, setDirty] = useState(false);
  forms.setDirty = setDirty;
  return (
    <>
      {useLeaveGuard(dirty, `Leave form ${tab}?`, { history: true })}
      <output data-testid="form">{tab}</output>
    </>
  );
}
function InstallPage() {
  const search = useSyncExternalStore(
    subscribePageState,
    () => window.location.search,
    () => "",
  );
  const tab = new URLSearchParams(search).get("tab") ?? "a";
  return <TabForm key={tab} tab={tab} />;
}
function ItemsPage() {
  const search = useSyncExternalStore(
    subscribePageState,
    () => window.location.search,
    () => "",
  );
  const item = new URLSearchParams(search).get("item");
  return item ? <TabForm key={item} tab={`item ${item}`} /> : <p>list</p>;
}
async function startPage(page: ReactElement, first: string) {
  await new Promise((resolve) => setTimeout(resolve, 600));
  window.history.replaceState(null, "", "/before");
  window.history.pushState(null, "", first);
  ({ unmount } = await mountI18n(page));
  await still();
}
const formShown = () =>
  document.querySelector('[data-testid="form"]')?.textContent ?? null;

describe("I-A: a guard mounted on only some states of a route", () => {
  it("one form per ?tab=, the router's push between tabs, typing in tab b, then Back: asked; Leave leaves", async () => {
    await startPage(<InstallPage />, "/inst?tab=a");
    await routerPush("/inst?tab=b");
    await still();
    expect(formShown()).toBe("b");
    await act(async () => forms.setDirty(true));
    await still();
    await back();
    expect(question()).toContain("Leave form b?");
    expect(formShown()).toBe("b");
    await answer("Leave");
    expect(formShown()).not.toBe("b");
  });

  it("the same, Stay: the URL, the history and the typed form stay exactly", async () => {
    await startPage(<InstallPage />, "/inst?tab=a");
    await routerPush("/inst?tab=b");
    await still();
    await act(async () => forms.setDirty(true));
    await still();
    const url = path();
    const length = window.history.length;
    await back();
    expect(question()).toContain("Leave form b?");
    await answer("Stay");
    expect(path()).toBe(url);
    expect(window.history.length).toBe(length);
    expect(formShown()).toBe("b");
    await back();
    expect(question()).toContain("Leave form b?");
  });

  it("an item editor under ?item= opened after a pushed filter: typing, then Back asks", async () => {
    await startPage(<ItemsPage />, "/items");
    await routerPush("/items?q=a");
    await still();
    await act(async () => pushPageState("/items?q=a&item=1"));
    await still();
    expect(formShown()).toBe("item 1");
    await act(async () => forms.setDirty(true));
    await still();
    await back();
    expect(question()).toContain("Leave form item 1?");
    expect(formShown()).toBe("item 1");
    await answer("Leave");
    expect(formShown()).toBeNull();
  });
});

describe("the development tripwire: a dirty guard gone after a quiet step", () => {
  it("tells it with console.error, and throws nothing", async () => {
    // A page that gets its own shape wrong: its guard is mounted on the
    // first state and on a tab pushed from it, but the page drops it
    // when it comes back to the first state with work typed.
    let typedOnce = false;
    function Odd() {
      const [dirty, setDirty] = useState(false);
      page.setEditor = (next) => {
        if (next) typedOnce = true;
        setDirty(next);
      };
      return <>{useLeaveGuard(dirty, "Leave odd?", { history: true })}</>;
    }
    function OddPage() {
      const search = useSyncExternalStore(
        subscribePageState,
        () => window.location.search,
        () => "",
      );
      return typedOnce && !search.includes("tab") ? <p>gone</p> : <Odd />;
    }
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await startPage(<OddPage />, "/odd");
      await act(async () => pushPageState("/odd?tab=a"));
      await still();
      await act(async () => page.setEditor(true));
      await still();
      await back();
      expect(question()).toBeNull();
      expect(path()).toBe("/odd");
      const told = error.mock.calls.filter((call) =>
        String(call[0]).includes("leave guard"),
      );
      expect(told).toHaveLength(1);
    } finally {
      error.mockRestore();
    }
  });
});
