// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FlyoutParam } from "@/components/page/use-flyout-param";
import type { UrlState } from "@/components/page/use-url-state";

import {
  describeHistory,
  model,
  routerPush,
  routerReplace,
  SETUPS,
  startHistory,
  user,
  type Setup,
} from "./leave-guard-test-history";

/*
 * The Back guard on the shapes the Build area builds, each walked by
 * hand in all six setups (Next's history patch not at all, outside or
 * inside the module's wrapper; with and without the Navigation API):
 *
 * - a GuardedFlyout opened by useFlyoutParam over a list with pushed
 *   pages and replaced filters: create, save, move to the created item
 *   in place (the router's replace, or the page's own write), type, Back
 * - the same over a dirty full-page editor
 * - a filter written in place while an editor is dirty, save, type
 * - a wizard with `?step=` and `entryKey`
 * - a detail page with link tabs, one tab holding a guarded form
 * - a flyout that saves, stays open, saves again, then navigates
 * - a deep link to a flyout, and a reload on a saved one
 * - a Leave that lands on an older entry of the same page (the state
 *   machine's seed 206903), and one whose landing renders late (M4-1)
 * - two pushes above a dirty editor's entry, the first by the router
 *   (C-X1)
 *
 * Typing never moves the page: the URL stays, the form is not mounted
 * again, and the module makes no traversal (fix round 4, I-B).
 */

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (changed: () => void) => {
    window.addEventListener("popstate", changed);
    window.addEventListener("model-navigation", changed);
    const off = (
      globalThis as { modelSubscribe?: (changed: () => void) => () => void }
    ).modelSubscribe?.(changed);
    return () => {
      window.removeEventListener("popstate", changed);
      window.removeEventListener("model-navigation", changed);
      off?.();
    };
  };
  return {
    useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
    usePathname: () =>
      useSyncExternalStore(
        subscribe,
        () => window.location.pathname,
        () => "/",
      ),
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          subscribe,
          () => window.location.search,
          () => "",
        ),
      ),
  };
});

const EDITOR_Q = "Leave the editor?";
const WIZARD_Q = "Leave the step?";
const SETTINGS_Q = "Leave the settings?";
const PROFILE_Q = "Leave the profile?";

type Kit = Awaited<ReturnType<typeof loadKit>>;
/** A fresh module graph: the guard as a new document has it. */
async function loadKit() {
  vi.resetModules();
  const React = await import("react");
  const guard = await import("./leave-guard");
  (
    globalThis as { modelSubscribe?: (changed: () => void) => () => void }
  ).modelSubscribe = guard.subscribePageState;
  const { useFlyoutParam } = await import("@/components/page/use-flyout-param");
  const { useUrlState } = await import("@/components/page/use-url-state");
  const { GuardedFlyout } = await import("@/components/guarded-flyout");
  const { mountI18n } = await import("@/lib/i18n/test-render");
  const { commonEn } = await import("@/messages/common/en");
  const { useState, useEffect, createElement: h, Fragment, act } = React;
  const page = {
    goal: null as FlyoutParam | null,
    url: null as UrlState | null,
    /** How often a goal form mounted: once per value it shows. */
    goalMounts: 0,
    typeGoal: (_: string) => {},
    typeEditor: (_: string) => {},
    typeWizard: (_: string) => {},
    typeSettings: (_: string) => {},
    typeProfile: (_: string) => {},
    /** The detail page shows a tab's form one task after the tab (a gap). */
    gap: false,
    /** How long the detail page still shows the tab it is leaving. */
    renderDelay: 0,
  };

  /** A goal's form in a GuardedFlyout, one per value of `?goal=`. */
  function Goal({ value, close }: { value: string; close: () => void }) {
    const [text, setText] = useState("");
    useState(() => (page.goalMounts += 1));
    page.typeGoal = setText;
    return h(GuardedFlyout, {
      open: true,
      onOpenChange: (open: boolean) => (open ? undefined : close()),
      dirty: text !== "",
      title: `Goal ${value}`,
      closeLabel: "Close",
      footer: null,
      onDiscardRequest: () => {},
      children: h(
        "output",
        { "data-testid": "goal", "data-value": value },
        text,
      ),
    });
  }
  function GoalHost() {
    const goal = useFlyoutParam("goal");
    page.goal = goal;
    page.url = useUrlState();
    return goal.value === null
      ? null
      : h(Goal, { key: goal.value, value: goal.value, close: goal.close });
  }
  function Editor() {
    const [text, setText] = useState("");
    page.typeEditor = setText;
    return h(
      Fragment,
      null,
      h("output", { "data-testid": "editor" }, text),
      guard.useLeaveGuard(text !== "", EDITOR_Q, { history: true }),
      h(GoalHost),
    );
  }
  function useSearch() {
    const [search, setSearch] = useState(window.location.search);
    useEffect(() => {
      const moved = () => setSearch(window.location.search);
      window.addEventListener("popstate", moved);
      window.addEventListener("model-navigation", moved);
      const off = guard.subscribePageState(moved);
      return () => {
        window.removeEventListener("popstate", moved);
        window.removeEventListener("model-navigation", moved);
        off();
      };
    }, []);
    return new URLSearchParams(search);
  }
  /** One guard for the wizard, standing for the step it is on. */
  function Wizard() {
    const [text, setText] = useState("");
    page.typeWizard = setText;
    const step = useSearch().get("step") ?? "1";
    return h(
      Fragment,
      null,
      h("output", { "data-testid": "wizard", "data-step": step }, text),
      guard.useLeaveGuard(text !== "", WIZARD_Q, {
        history: true,
        entryKey: step,
      }),
    );
  }
  function Settings() {
    const [text, setText] = useState("");
    page.typeSettings = setText;
    return h(
      Fragment,
      null,
      h("output", { "data-testid": "settings" }, text),
      guard.useLeaveGuard(text !== "", SETTINGS_Q, { history: true }),
    );
  }
  function Profile() {
    const [text, setText] = useState("");
    page.typeProfile = setText;
    return h(
      Fragment,
      null,
      h("output", { "data-testid": "profile" }, text),
      guard.useLeaveGuard(text !== "", PROFILE_Q, { history: true }),
    );
  }
  /** Link tabs; the settings and profile tabs hold a form each. */
  function Detail() {
    const asked = useSearch().get("tab") ?? "overview";
    // A slow page: the tab it leaves stays for a while (a transition
    // holding the old view, a tab that suspends).
    const [late, setLate] = useState(asked);
    useEffect(() => {
      if (page.renderDelay === 0) {
        setLate(asked);
        return;
      }
      const timer = setTimeout(() => setLate(asked), page.renderDelay);
      return () => clearTimeout(timer);
    }, [asked]);
    const tab = page.renderDelay === 0 ? asked : late;
    // With a gap: the tab's form in a later commit than the tab itself.
    const [ready, setReady] = useState(tab);
    useEffect(() => {
      if (ready === tab) return;
      const timer = setTimeout(() => setReady(tab), 0);
      return () => clearTimeout(timer);
    }, [ready, tab]);
    if (page.gap && ready !== tab) return null;
    return tab === "settings"
      ? h(Settings)
      : tab === "profile"
        ? h(Profile)
        : h("p", null, tab);
  }
  function App() {
    const [path, setPath] = useState(window.location.pathname);
    useEffect(() => {
      const moved = () => setPath(window.location.pathname);
      window.addEventListener("popstate", moved);
      window.addEventListener("model-navigation", moved);
      const off = guard.subscribePageState(moved);
      return () => {
        window.removeEventListener("popstate", moved);
        window.removeEventListener("model-navigation", moved);
        off();
      };
    }, []);
    return path === "/items"
      ? h(GoalHost)
      : path === "/ed"
        ? h(Editor)
        : path === "/wiz"
          ? h(Wizard)
          : path === "/det"
            ? h(Detail)
            : h("p", null, path);
  }
  const { unmount } = await mountI18n(h(App));
  return { act, guard, page, unmount, flyoutQuestion: commonEn.common };
}

let kit: Kit | null = null;
afterEach(async () => {
  vi.useRealTimers();
  await kit?.unmount();
  kit = null;
  document.body.innerHTML = "";
});

const url = () => window.location.pathname + window.location.search;
const question = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
const shown = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const view = () =>
  `${url()}|${shown("goal")?.textContent ?? "-"}|${question() ?? ""}|${window.history.length}`;

/** Time passes: real, or the test's own clock (vi.useFakeTimers). */
const passes = (ms: number) =>
  kit!.act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms);
    else await new Promise((resolve) => setTimeout(resolve, ms));
  });
async function settle() {
  let last = "";
  for (let i = 0; i < 80; i++) {
    await passes(15);
    const now = view();
    if (now === last) break;
    last = now;
  }
}
/** The reader goes on working: a key pressed somewhere on the page. */
const pressesKey = () =>
  does(() =>
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", bubbles: true }),
    ),
  );
async function does(action: () => void) {
  await kit!.act(async () => action());
  await settle();
  // LEAVE_GUARD_MODEL_TRACE=1 prints the history after every step.
  if (process.env.LEAVE_GUARD_MODEL_TRACE) console.log(describeHistory());
}
async function back() {
  user.back();
  await settle();
}
async function answer(text: "Stay" | "Leave") {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-slot="modal"] button',
    ),
  ].find((element) => element.textContent === text)!;
  await kit!.act(async () => button.click());
  await settle();
}
/** Typing: the URL stays, nothing mounts again, no traversal. */
async function types(action: () => void) {
  const before = { url: url(), mounts: kit!.page.goalMounts };
  model.codeMoves = 0;
  model.pops = 0;
  await does(action);
  const where = `\n${describeHistory()}`;
  expect(url(), `typing changed the URL${where}`).toBe(before.url);
  expect(kit!.page.goalMounts, `typing mounted the form again${where}`).toBe(
    before.mounts,
  );
  expect(model.codeMoves, `typing moved through the history${where}`).toBe(0);
  expect(model.pops, `a traversal at typing${where}`).toBe(0);
}
const start = async (setup: Setup, entries: string[]) => {
  kit = await startHistory(setup, entries, loadKit);
  await settle();
};

describe.each(SETUPS)("the Build area's shapes: $name", (setup) => {
  it("I-B: a create flyout over a paged, filtered list, saved, moved to its item by the router's replace, then typing: the URL and the form stay; Back asks; Leave closes it", async () => {
    await start(setup, ["/before", "/items"]);
    await does(() => routerPush("/items?page=2"));
    await does(() => kit!.page.url!.shallow({ q: "a" }, "replace"));
    await does(() => kit!.page.goal!.open("new"));
    expect(url()).toBe("/items?page=2&q=a&goal=new");
    await types(() => kit!.page.typeGoal("draft"));
    await does(() => kit!.page.typeGoal(""));
    // Saved: the flyout stays open and shows what it made.
    await does(() => routerReplace("/items?page=2&q=a&goal=7"));
    expect(shown("goal")?.dataset.value).toBe("7");

    await types(() => kit!.page.typeGoal("edit"));
    expect(shown("goal")?.textContent).toBe("edit");

    const place = { index: model.index, length: window.history.length };
    await back();
    expect(question()).toContain(kit!.flyoutQuestion.leaveUnsaved);
    expect(url()).toBe("/items?page=2&q=a&goal=7");
    await answer("Stay");
    expect(url()).toBe("/items?page=2&q=a&goal=7");
    expect(shown("goal")?.textContent).toBe("edit");
    expect({ index: model.index, length: window.history.length }).toEqual(
      place,
    );

    await back();
    expect(question()).toContain(kit!.flyoutQuestion.leaveUnsaved);
    await answer("Leave");
    expect(shown("goal")).toBeNull();
    expect(url()).toBe("/items?page=2&q=a");
    // No way back into the create form, and no press that shows nothing.
    await back();
    expect(url()).toBe("/items");
    await back();
    expect(url()).toBe("/before");
    expect(question()).toBeNull();
  });

  it("I-B: the same, moved by the page's own write (replacePageState): the URL and the form stay", async () => {
    await start(setup, ["/before", "/items"]);
    await does(() => routerPush("/items?page=2"));
    await does(() => kit!.page.goal!.open("new"));
    await types(() => kit!.page.typeGoal("draft"));
    await does(() => kit!.page.typeGoal(""));
    await does(() => kit!.page.url!.shallow({ goal: "7" }, "replace"));
    expect(shown("goal")?.dataset.value).toBe("7");

    await types(() => kit!.page.typeGoal("edit"));
    expect(url()).toBe("/items?page=2&goal=7");
    expect(shown("goal")?.textContent).toBe("edit");

    // Saved again and closed: Back from the list never shows the create
    // form again.
    await does(() => kit!.page.typeGoal(""));
    await does(() => kit!.page.goal!.close());
    expect(url()).toBe("/items?page=2");
    await back();
    expect(url()).toBe("/items");
    expect(question()).toBeNull();
  });

  it("I-B: a filter written in place while the editor is dirty, saved, then typing: the URL keeps the filter; Back asks; Leave leaves", async () => {
    await start(setup, ["/before", "/ed"]);
    await types(() => kit!.page.typeEditor("a"));
    await does(() => kit!.guard.replacePageState("/ed?q=x"));
    await does(() => kit!.page.typeEditor(""));

    await types(() => kit!.page.typeEditor("b"));
    expect(url()).toBe("/ed?q=x");

    await back();
    expect(question()).toContain(EDITOR_Q);
    await answer("Stay");
    expect(url()).toBe("/ed?q=x");
    expect(shown("editor")?.textContent).toBe("b");
    await back();
    await answer("Leave");
    expect(url()).toBe("/before");
  });

  it("a create flyout over a dirty full-page editor, saved, moved, typed in: Back asks about the flyout, then about the editor", async () => {
    await start(setup, ["/before", "/ed"]);
    await types(() => kit!.page.typeEditor("e"));
    await does(() => kit!.page.goal!.open("new"));
    await types(() => kit!.page.typeGoal("draft"));
    await does(() => kit!.page.typeGoal(""));
    await does(() => routerReplace("/ed?goal=7"));
    await types(() => kit!.page.typeGoal("edit"));
    expect(url()).toBe("/ed?goal=7");
    const mounts = kit!.page.goalMounts;

    await back();
    expect(question()).toContain(kit!.flyoutQuestion.leaveUnsaved);
    expect(question()).not.toContain(EDITOR_Q);
    await answer("Stay");
    expect(shown("goal")?.textContent).toBe("edit");
    expect(kit!.page.goalMounts).toBe(mounts);
    await back();
    await answer("Leave");
    expect(shown("goal")).toBeNull();
    expect(url()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e");

    await back();
    expect(question()).toContain(EDITOR_Q);
    await answer("Stay");
    expect(url()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e");
    await back();
    await answer("Leave");
    expect(url()).toBe("/before");
  });

  it("a wizard with ?step= and entryKey: Back from a step asks; Stay keeps it; Leave lands on the step before, guarded again", async () => {
    await start(setup, ["/before", "/wiz"]);
    await types(() => kit!.page.typeWizard("w"));
    await does(() => kit!.guard.pushPageState("/wiz?step=2"));
    expect(shown("wizard")?.dataset.step).toBe("2");

    const place = { index: model.index, length: window.history.length };
    await back();
    expect(question()).toContain(WIZARD_Q);
    expect(url()).toBe("/wiz?step=2");
    await answer("Stay");
    expect(url()).toBe("/wiz?step=2");
    expect({ index: model.index, length: window.history.length }).toEqual(
      place,
    );

    await back();
    await answer("Leave");
    expect(url()).toBe("/wiz");
    expect(shown("wizard")?.textContent).toBe("w");
    await back();
    expect(question()).toContain(WIZARD_Q);
    await answer("Leave");
    expect(url()).toBe("/before");
  });

  it("a detail page with link tabs, one tab holding a guarded form: Back from it asks; Leave returns to the tab before", async () => {
    await start(setup, ["/before", "/det"]);
    await does(() => routerPush("/det?tab=settings"));
    await types(() => kit!.page.typeSettings("s"));

    await back();
    expect(question()).toContain(SETTINGS_Q);
    await answer("Stay");
    expect(url()).toBe("/det?tab=settings");
    expect(shown("settings")?.textContent).toBe("s");
    await back();
    await answer("Leave");
    expect(shown("settings")).toBeNull();
    expect(url()).toBe("/det");
    await back();
    expect(question()).toBeNull();
    expect(url()).toBe("/before");
  });

  it("a flyout that saves, stays open, saves again, then navigates: Back walks back with no question and no press that shows nothing", async () => {
    await start(setup, ["/before", "/items"]);
    await does(() => routerPush("/items?page=2"));
    const length = window.history.length;
    await does(() => kit!.page.goal!.open("3"));
    await types(() => kit!.page.typeGoal("one"));
    await does(() => kit!.page.typeGoal(""));
    await types(() => kit!.page.typeGoal("two"));
    await does(() => kit!.page.typeGoal(""));
    // The flyout's entry and one extra entry, however often it saved.
    expect(window.history.length).toBe(length + 2);
    await does(() => routerPush("/det"));

    await back();
    expect(url()).toBe("/items?page=2&goal=3");
    await back();
    expect(url()).toBe("/items?page=2");
    await back();
    expect(url()).toBe("/items");
    await back();
    expect(url()).toBe("/before");
    expect(question()).toBeNull();
  });

  it("a deep link to a flyout: typing, Back asks; Leave closes it in place; the next Back leaves", async () => {
    await start(setup, ["/before", "/items?goal=7"]);
    await types(() => kit!.page.typeGoal("edit"));
    await back();
    expect(question()).toContain(kit!.flyoutQuestion.leaveUnsaved);
    await answer("Leave");
    expect(shown("goal")).toBeNull();
    expect(url()).toBe("/items");
    await back();
    expect(url()).toBe("/before");
  });

  it("a reload on a saved flyout, then typing: no traversal, at most one new entry; Back asks; Leave closes it by going back", async () => {
    await start(setup, ["/before", "/items"]);
    await does(() => kit!.page.goal!.open("7"));
    await types(() => kit!.page.typeGoal("one"));
    await does(() => kit!.page.typeGoal(""));
    await kit!.unmount();
    kit = await loadKit();
    await settle();
    const length = window.history.length;

    await types(() => kit!.page.typeGoal("two"));
    // With the Navigation API the saved entry is taken up again; without
    // it nothing tells that no entry lies above, so one is pushed.
    expect(window.history.length).toBe(length + (setup.navigation ? 0 : 1));

    await back();
    expect(question()).toContain(kit!.flyoutQuestion.leaveUnsaved);
    await answer("Stay");
    expect(shown("goal")?.textContent).toBe("two");
    await back();
    await answer("Leave");
    expect(shown("goal")).toBeNull();
    expect(url()).toBe("/items");
    await back();
    expect(url()).toBe("/before");
  });

  it("seed 206903: a tab pushed from a guard's entry left behind by an earlier load is a state of the same page: Leave really leaves", async () => {
    await start(setup, ["/before", "/ed"]);
    await types(() => kit!.page.typeEditor("a"));
    // The router's push while dirty leaves the guard's extra entry below.
    await does(() => routerPush("/ed?tab=9"));
    await does(() => kit!.page.typeEditor(""));
    await kit!.unmount();
    kit = await loadKit();
    await settle();
    await back();
    expect(url()).toBe("/ed");
    await does(() => routerPush("/ed?tab=21"));
    await types(() => kit!.page.typeEditor("b"));

    await back();
    expect(question()).toContain(EDITOR_Q);
    await answer("Leave");
    expect(shown("editor"), describeHistory()).toBeNull();
    expect(url()).toBe("/before");
  });

  it("seed 206903: a Leave that lands on an older entry of the same page has not left: the editor keeps its work and Back asks again", async () => {
    // Two entries of the page from before the module knew them.
    await start(setup, ["/before", "/ed?tab=1", "/ed?tab=2"]);
    await types(() => kit!.page.typeEditor("a"));
    await back();
    expect(question()).toContain(EDITOR_Q);
    await answer("Leave");
    // Still on the editor, with its work. The reader goes on working:
    // guarded again.
    expect(url()).toBe("/ed?tab=1");
    expect(shown("editor")?.textContent).toBe("a");
    await types(pressesKey);
    await back();
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    await answer("Leave");
    expect(url()).toBe("/before");
  });

  it("the same, and the reader touches nothing: the work was asked about once, the next Back goes", async () => {
    await start(setup, ["/before", "/ed?tab=1", "/ed?tab=2"]);
    await types(() => kit!.page.typeEditor("a"));
    await back();
    await answer("Leave");
    expect(url()).toBe("/ed?tab=1");
    const length = window.history.length;
    await passes(2000);
    // No entry of the module's own appeared meanwhile.
    expect(window.history.length).toBe(length);
    await back();
    expect(question()).toBeNull();
    expect(url()).toBe("/before");
  });

  it("C-X1: two router pushes above a dirty editor's entry, then Back three times: the third asks, the work stays", async () => {
    await start(setup, ["/before", "/ed"]);
    await types(() => kit!.page.typeEditor("e"));
    await does(() => routerPush("/ed?tab=b"));
    await does(() => routerPush("/ed?tab=c"));
    await back();
    expect(url()).toBe("/ed?tab=b");
    await back();
    expect(url()).toBe("/ed");
    expect(question()).toBeNull();
    await back();
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    expect(url()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e");
    await answer("Stay");
    expect(shown("editor")?.textContent).toBe("e");
    await back();
    await answer("Leave");
    expect(url()).toBe("/before");
  });

  it("C-X1: a router push, then a flyout opened above a dirty editor's entry, then Back three times: the third asks, the work stays", async () => {
    await start(setup, ["/before", "/ed"]);
    await types(() => kit!.page.typeEditor("e"));
    await does(() => routerPush("/ed?tab=b"));
    await does(() => kit!.page.goal!.open("3"));
    expect(url()).toBe("/ed?tab=b&goal=3");
    await back();
    expect(url()).toBe("/ed?tab=b");
    expect(shown("goal")).toBeNull();
    await back();
    expect(url()).toBe("/ed");
    expect(question()).toBeNull();
    await back();
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    expect(shown("editor")?.textContent).toBe("e");
    await answer("Stay");
    expect(url()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e");
  });

  it("two router pushes above a dirty editor's entry, the second back to its URL, then saved and typed in again: Back steps to the tab before without a question, the URL never flips", async () => {
    await start(setup, ["/before", "/ed"]);
    await types(() => kit!.page.typeEditor("e"));
    await does(() => routerPush("/ed?tab=b"));
    await does(() => routerPush("/ed"));
    // A render of the editor on the entry that shows the floor's URL.
    await types(() => kit!.page.typeEditor("ee"));
    await does(() => kit!.page.typeEditor(""));
    await types(() => kit!.page.typeEditor("e2"));
    expect(url()).toBe("/ed");

    await back();
    if (!setup.navigation) {
      // A known limit without the Navigation API: the router's entry
      // that shows the floor's URL is taken for the extra entry, so the
      // question comes one Back early; Stay keeps everything.
      expect(question(), describeHistory()).toContain(EDITOR_Q);
      await answer("Stay");
      expect(url()).toBe("/ed");
      expect(shown("editor")?.textContent).toBe("e2");
      return;
    }
    expect(question(), describeHistory()).toBeNull();
    expect(url(), describeHistory()).toBe("/ed?tab=b");
    expect(shown("editor")?.textContent).toBe("e2");
    await back();
    await back();
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    expect(url(), describeHistory()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e2");
  });

  it("a jump through the history list past a dirty editor's floor: asked; Stay keeps the work; Leave goes on with the jump", async () => {
    await start(setup, ["/a", "/before", "/ed"]);
    await types(() => kit!.page.typeEditor("e"));
    const place = { index: model.index, length: window.history.length };

    await does(() => user.jump(-3));
    if (!setup.navigation) {
      // The known limit without the Navigation API: nothing tells a jump
      // from a Back, and the jump is not asked about.
      expect(url()).toBe("/a");
      return;
    }
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    expect(url()).toBe("/ed");
    await answer("Stay");
    expect(url()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e");
    expect({ index: model.index, length: window.history.length }).toEqual(
      place,
    );

    await does(() => user.jump(-3));
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    await answer("Leave");
    expect(url(), describeHistory()).toBe("/a");
    expect(shown("editor")).toBeNull();
  });

  it("Leave for a jump whose traversal fails (the entry is gone): the work stays guarded, the next Back asks", async () => {
    if (!setup.navigation) return;
    await start(setup, ["/a", "/before", "/ed"]);
    await types(() => kit!.page.typeEditor("e"));
    await does(() => user.jump(-3));
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    model.traverseFails = true;
    await answer("Leave");
    expect(url()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e");
    model.traverseFails = false;
    await back();
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    expect(url()).toBe("/ed");
  });

  it("a jump the browser would not hold, onto an earlier entry of the dirty editor's page: the work is guarded again there, the next Back asks", async () => {
    await start(setup, ["/before", "/ed"]);
    await does(() => routerPush("/ed?tab=b"));
    await types(() => kit!.page.typeEditor("e"));

    await does(() => user.jump(-2, false));
    expect(question()).toBeNull();
    expect(url()).toBe("/ed");
    expect(shown("editor")?.textContent).toBe("e");
    if (!setup.navigation) return;
    await back();
    expect(question(), describeHistory()).toContain(EDITOR_Q);
    expect(url()).toBe("/ed");
    await answer("Stay");
    expect(shown("editor")?.textContent).toBe("e");
    await back();
    await answer("Leave");
    expect(url(), describeHistory()).toBe("/before");
  });

  it("a jump the browser would not hold, onto the tab before where the form is not shown: no entry is left behind, the next Back leaves the page", async () => {
    await start(setup, ["/before", "/det"]);
    await does(() => routerPush("/det?tab=settings"));
    await types(() => kit!.page.typeSettings("s"));

    await does(() => user.jump(-2, false));
    expect(question()).toBeNull();
    expect(url()).toBe("/det");
    expect(shown("settings")).toBeNull();
    await back();
    expect(question(), describeHistory()).toBeNull();
    expect(url(), describeHistory()).toBe("/before");
  });

  describe.each([
    ["in the same commit", false],
    ["in a later commit", true],
  ])(
    "a jump the browser would not hold, onto a tab with a guarded form of its own (the forms swap %s)",
    (_, gap) => {
      async function jumpToProfile() {
        await start(setup, ["/a", "/before", "/det?tab=profile"]);
        kit!.page.gap = gap;
        await does(() => routerPush("/det?tab=settings"));
        await types(() => kit!.page.typeSettings("s"));
        const profile = model.index - 2;
        await does(() => user.jump(-2, false));
        return profile;
      }

      it("stays where the reader jumped; one Back leaves the page", async () => {
        const profile = await jumpToProfile();
        expect(question()).toBeNull();
        expect(url(), describeHistory()).toBe("/det?tab=profile");
        expect(shown("profile")).not.toBeNull();
        if (setup.navigation)
          expect(model.index, describeHistory()).toBe(profile);
        await back();
        expect(question(), describeHistory()).toBeNull();
        expect(url(), describeHistory()).toBe("/before");
      });

      it("typing there, then Back: the profile's question; Leave leaves", async () => {
        await jumpToProfile();
        expect(url(), describeHistory()).toBe("/det?tab=profile");
        await types(() => kit!.page.typeProfile("p"));
        await back();
        expect(question(), describeHistory()).toContain(PROFILE_Q);
        expect(url()).toBe("/det?tab=profile");
        await answer("Stay");
        expect(shown("profile")?.textContent).toBe("p");
        await back();
        await answer("Leave");
        expect(url(), describeHistory()).toBe("/before");
      });
    },
  );

  it("two jumps the browser would not hold, one after the other: the page stands where each went", async () => {
    await start(setup, ["/a", "/before", "/det?tab=profile"]);
    await does(() => routerPush("/det?tab=settings"));
    await types(() => kit!.page.typeSettings("s"));
    const before = model.index - 3;
    await does(() => user.jump(-2, false));
    expect(url(), describeHistory()).toBe("/det?tab=profile");
    await does(() => user.jump(before - model.index, false));
    expect(question()).toBeNull();
    expect(url(), describeHistory()).toBe("/before");
    if (setup.navigation) expect(model.index, describeHistory()).toBe(before);
    await back();
    expect(url(), describeHistory()).toBe("/a");
  });

  it.each([0, 50, 120, 2000])(
    "M4-1: Leave from a tab's form while the page still shows that tab for %i ms: no entry is left behind, the next Back leaves the page",
    async (delay) => {
      await start(setup, ["/before", "/det"]);
      await does(() => routerPush("/det?tab=settings"));
      await types(() => kit!.page.typeSettings("s"));
      await back();
      expect(question()).toContain(SETTINGS_Q);
      const length = window.history.length;
      kit!.page.renderDelay = delay;
      vi.useFakeTimers();
      await answer("Leave");
      expect(url()).toBe("/det");
      await passes(delay + 2500);
      expect(shown("settings")).toBeNull();
      expect(window.history.length, describeHistory()).toBe(length);
      await back();
      expect(question()).toBeNull();
      expect(url(), describeHistory()).toBe("/before");
    },
  );
});
