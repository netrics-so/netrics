// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { studioEn } from "@/messages/studio/en";

import {
  LEAVE_GUARD_SELF,
  backLeavesFrom,
  backLeavesPage,
  backPageState,
  LeaveGuardLayer,
  pushPageState,
  releaseHistoryGuard,
  replacePageState,
  UnsavedWorkScope,
  useBackLeavesPage,
  useLeaveGuard,
} from "./leave-guard";
import { registerHistoryGuard } from "./leave-guard/back-guards";
import { placeOfHere } from "./leave-guard/entries";
import { armSentinel } from "./leave-guard/extra-entry";

let setDirty: (dirty: boolean) => void = () => {};
function Page() {
  const [dirty, set] = useState(false);
  setDirty = set;
  return <>{useLeaveGuard(dirty)}</>;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const question = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
const answer = async (text: string) => {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-slot="modal"] button',
    ),
  ].find((element) => element.textContent === text)!;
  await act(async () => button.click());
};

describe("useLeaveGuard and leaving from code", () => {
  it("lets code leave without asking while nothing is unsaved", async () => {
    ({ unmount } = await mountI18n(<Page />));
    expect(await confirmLeave()).toBe(true);
    expect(question()).toBeNull();
  });

  it("asks the link's question while changes are unsaved: Stay keeps, Leave goes", async () => {
    ({ unmount } = await mountI18n(<Page />));
    await act(async () => setDirty(true));
    let leaving!: Promise<boolean>;
    act(() => {
      leaving = confirmLeave();
    });
    await settle();
    expect(question()).toContain(studioEn.studio.editor.leaveConfirm);
    await answer("Stay");
    expect(await leaving).toBe(false);

    act(() => {
      leaving = confirmLeave();
    });
    await settle();
    await answer("Leave");
    expect(await leaving).toBe(true);
  });

  it("asks at a link while dirty, but not at a link the page closes itself", async () => {
    ({ unmount } = await mountI18n(<Page />));
    await act(async () => setDirty(true));
    const link = (self: boolean) => {
      const anchor = document.createElement("a");
      anchor.href = "/elsewhere";
      if (self) anchor.setAttribute(LEAVE_GUARD_SELF, "");
      document.body.append(anchor);
      return anchor;
    };
    const click = async (anchor: HTMLAnchorElement) => {
      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      await act(async () => anchor.dispatchEvent(event));
      await settle();
      return event;
    };
    // Its own close asks (once); the guard leaves it alone.
    const own = await click(link(true));
    expect(own.defaultPrevented).toBe(false);
    expect(question()).toBeNull();
    const other = await click(link(false));
    expect(other.defaultPrevented).toBe(true);
    expect(question()).toContain(studioEn.studio.editor.leaveConfirm);
    await answer("Stay");
  });

  it("no longer asks once the page is gone", async () => {
    ({ unmount } = await mountI18n(<Page />));
    await act(async () => setDirty(true));
    await unmount!();
    unmount = null;
    expect(await confirmLeave()).toBe(true);
  });
});

describe("two dirty guards on one page (a settings tab's forms)", () => {
  let setBoth: (dirty: boolean) => void = () => {};
  function TwoForms() {
    const [dirty, set] = useState(false);
    setBoth = set;
    const first = useLeaveGuard(dirty);
    const second = useLeaveGuard(dirty);
    return (
      <>
        <a href="/elsewhere">Elsewhere</a>
        {first}
        {second}
      </>
    );
  }
  const modals = () => document.querySelectorAll('[data-slot="modal"]').length;

  it("a link asks once, and Leave follows it without a second question", async () => {
    ({ unmount } = await mountI18n(<TwoForms />));
    await act(async () => setBoth(true));
    const followed: string[] = [];
    // Count the click that gets through to the page (no guard stopped it).
    document.addEventListener("click", (event) => {
      if (!(event.target instanceof HTMLAnchorElement)) return;
      if (!event.defaultPrevented) followed.push("click");
      event.preventDefault();
    });
    const link = document.querySelector("a")!;
    await act(async () => link.click());
    await settle();
    expect(modals()).toBe(1);
    await answer("Leave");
    await settle();
    await settle();
    expect(modals()).toBe(0);
    expect(followed).toEqual(["click"]);
  });

  it("palette: two dirty forms ask once; Stay asks nothing more", async () => {
    ({ unmount } = await mountI18n(<TwoForms />));
    await act(async () => setBoth(true));
    let leaving!: Promise<boolean>;
    act(() => {
      leaving = confirmLeave();
    });
    await settle();
    expect(modals()).toBe(1);
    await answer("Stay");
    expect(await leaving).toBe(false);
    await settle();
    expect(modals()).toBe(0);
  });
});

describe("useLeaveGuard with { history: true }: browser Back", () => {
  let setGuarded: (dirty: boolean) => void = () => {};
  function Guarded() {
    const [dirty, set] = useState(false);
    setGuarded = set;
    return <>{useLeaveGuard(dirty, undefined, { history: true })}</>;
  }
  // A Back may land on the page's own URL (no navigation): wait for the
  // location to settle instead of for a navigation.
  const back = async () => {
    window.history.back();
    for (let i = 0; i < 6; i++) await settle();
  };
  const marked = () =>
    (window.history.state as Record<string, unknown> | null)?.[
      "netricsLeaveGuard"
    ] !== undefined;

  async function start() {
    // The history traversals an earlier test started have landed.
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.history.replaceState(null, "", "/list");
    window.history.pushState(null, "", "/editor?model=m");
    ({ unmount } = await mountI18n(<Guarded />));
  }
  afterEach(async () => {
    await releaseHistoryGuard();
  });

  it("adds no entry and asks nothing while clean: Back leaves", async () => {
    await start();
    const length = window.history.length;
    await back();
    expect(question()).toBeNull();
    expect(window.location.pathname).toBe("/list");
    expect(window.history.length).toBe(length);
  });

  it("while dirty, Back asks: Stay keeps the page, its URL and the guard", async () => {
    await start();
    await act(async () => setGuarded(true));
    await settle();
    expect(marked()).toBe(true);
    expect(window.location.pathname + window.location.search).toBe(
      "/editor?model=m",
    );
    await back();
    expect(question()).toContain(studioEn.studio.editor.leaveConfirm);
    await answer("Stay");
    await settle();
    expect(window.location.pathname + window.location.search).toBe(
      "/editor?model=m",
    );
    // Guarded again: the next Back asks again.
    expect(marked()).toBe(true);
    await back();
    expect(question()).toContain(studioEn.studio.editor.leaveConfirm);
  });

  it("while dirty, Back then Leave goes back past the page", async () => {
    await start();
    await act(async () => setGuarded(true));
    await settle();
    await back();
    await answer("Leave");
    for (let i = 0; i < 6; i++) await settle();
    expect(window.location.pathname).toBe("/list");
  });

  it("takes its entry back once the changes are saved", async () => {
    await start();
    const length = window.history.length;
    await act(async () => setGuarded(true));
    await settle();
    expect(window.history.length).toBe(length + 1);
    await act(async () => setGuarded(false));
    for (let i = 0; i < 6; i++) await settle();
    expect(marked()).toBe(false);
    expect(window.location.pathname).toBe("/editor");
    // Back now leaves without a question.
    await back();
    expect(question()).toBeNull();
    expect(window.location.pathname).toBe("/list");
  });

  // A guard turns clean as its page renders and retires its extra entry
  // in an effect after that render; a Back can land between the two
  // (#1290: Data & measures' editor typed back to how it opened, Back,
  // and the editor stayed). Forced here: the guard reads clean while its
  // extra entry is still live, as in that moment.
  it("a Back after the guard turned clean, before its extra entry was retired, goes past the page", async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.history.replaceState(null, "", "/list");
    window.history.pushState(null, "", "/editor?model=m");
    let dirty = true;
    const unregister = registerHistoryGuard({
      depth: 0,
      since: 1,
      keyed: false,
      home: placeOfHere().id,
      dirty: () => dirty,
      leaving: { current: false },
      ask: async () => false,
      leaveInPlace: () => undefined,
      alive: true,
      stopWatching: null,
    });
    try {
      armSentinel();
      expect(marked()).toBe(true);
      dirty = false;
      await back();
      expect(question()).toBeNull();
      expect(window.location.pathname).toBe("/list");
    } finally {
      unregister();
    }
  });

  it("guards no history without the option", async () => {
    window.history.replaceState(null, "", "/list");
    window.history.pushState(null, "", "/editor");
    ({ unmount } = await mountI18n(<Page />));
    const length = window.history.length;
    await act(async () => setDirty(true));
    await settle();
    expect(window.history.length).toBe(length);
    expect(marked()).toBe(false);
  });
});

describe("useLeaveGuard history: Back while asking, refreshes, unmount", () => {
  let setGuarded: (dirty: boolean) => void = () => {};
  function Guarded() {
    const [dirty, set] = useState(false);
    setGuarded = set;
    return <>{useLeaveGuard(dirty, undefined, { history: true })}</>;
  }
  const pause = (ms = 30) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const path = () => window.location.pathname + window.location.search;
  const dialogs = () => document.querySelectorAll('[data-slot="modal"]').length;
  /** Waits until the location stops moving. */
  const still = async () => {
    for (let i = 0, last = ""; i < 40; i++) {
      await pause(25);
      if (path() === last) return;
      last = path();
    }
  };
  // What a router listening to popstate would see.
  const routerSaw: string[] = [];
  const router = () => routerSaw.push(path());

  async function start() {
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.history.replaceState(null, "", "/start");
    window.history.pushState(null, "", "/list");
    window.history.pushState(null, "", "/editor?model=m");
    ({ unmount } = await mountI18n(<Guarded />));
    window.addEventListener("popstate", router);
    routerSaw.length = 0;
    await act(async () => setGuarded(true));
    await still();
  }
  afterEach(async () => {
    window.removeEventListener("popstate", router);
    await releaseHistoryGuard();
  });

  it.each([2, 3])(
    "%i Back presses while asking each step off the re-pushed sentinel: one question, Stay keeps the page",
    async (presses) => {
      await start();
      window.history.back();
      await still();
      expect(dialogs()).toBe(1);
      routerSaw.length = 0;
      for (let i = 1; i < presses; i++) window.history.back();
      await still();
      expect(path()).toBe("/editor?model=m");
      expect(dialogs()).toBe(1);
      // The router saw only this page's own URL meanwhile.
      expect(new Set(routerSaw)).toEqual(new Set(["/editor?model=m"]));
      await answer("Stay");
      await still();
      expect(path()).toBe("/editor?model=m");
      // Guarded again, on the same history position.
      window.history.back();
      await still();
      expect(path()).toBe("/editor?model=m");
      expect(question()).toContain(studioEn.studio.editor.leaveConfirm);
    },
  );

  it("after a second Back while asking, Leave goes exactly one page back", async () => {
    await start();
    window.history.back();
    await still();
    window.history.back();
    await still();
    await answer("Leave");
    await still();
    expect(path()).toBe("/list");
  });

  it("Back then Forward while asking stay on the page's URL", async () => {
    await start();
    window.history.back();
    await still();
    window.history.back();
    window.history.forward();
    await still();
    expect(path()).toBe("/editor?model=m");
    expect(dialogs()).toBe(1);
    await answer("Leave");
    await still();
    expect(path()).toBe("/list");
  });

  it("survives a router refresh rewriting the entry's state", async () => {
    await start();
    // Next.js rewrites the current entry's state on a refresh.
    window.history.replaceState({ __NA: true }, "", window.location.href);
    await act(async () => setGuarded(true));
    const length = window.history.length;
    await act(async () => setGuarded(false));
    await still();
    // The sentinel was taken back: Back now leaves the editor.
    expect(window.history.length).toBe(length);
    window.history.back();
    await still();
    expect(path()).toBe("/list");
    expect(question()).toBeNull();
  });

  it("does not ask again in the browser once Leave was chosen", async () => {
    await start();
    window.history.back();
    await still();
    await answer("Leave");
    await still();
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  it("a release cut short by unmounting does not hang later ones", async () => {
    await start();
    const pending = releaseHistoryGuard();
    await unmount!();
    unmount = null;
    await expect(
      Promise.race([
        releaseHistoryGuard().then(() => "resolved"),
        new Promise((resolve) => setTimeout(() => resolve("hung"), 500)),
      ]),
    ).resolves.toBe("resolved");
    await pending;
  });
});

describe("useLeaveGuard without history: a page that stays after a leave", () => {
  it("asks the browser again at its next unsaved change", async () => {
    ({ unmount } = await mountI18n(<Page />));
    await act(async () => setDirty(true));
    const link = document.createElement("a");
    link.href = "/elsewhere";
    // Stand-in for the router: the click goes nowhere in jsdom.
    link.addEventListener("click", (event) => event.preventDefault());
    document.body.append(link);
    await act(async () => link.click());
    await settle();
    await answer("Leave");
    await settle();
    // The page stays (the navigation failed or was another view) and is
    // edited again: a reload must be asked about.
    await act(async () => setDirty(false));
    await act(async () => setDirty(true));
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    link.remove();
  });
});

describe("UnsavedWorkScope: the guards inside report whether work is unsaved", () => {
  let reported: boolean[] = [];
  let setInner: (dirty: boolean) => void = () => {};
  let setShown: (shown: boolean) => void = () => {};
  function Inner() {
    const [dirty, set] = useState(false);
    setInner = set;
    return <>{useLeaveGuard(dirty)}</>;
  }
  function Holder() {
    const [shown, set] = useState(true);
    setShown = set;
    return (
      <UnsavedWorkScope onChange={(dirty) => reported.push(dirty)}>
        {shown ? <Inner /> : null}
        <Page />
      </UnsavedWorkScope>
    );
  }

  it("says true while any guard inside is dirty, false once none is or it is gone", async () => {
    reported = [];
    ({ unmount } = await mountI18n(<Holder />));
    await settle();
    expect(reported.at(-1) ?? false).toBe(false);
    await act(async () => setInner(true));
    await settle();
    expect(reported.at(-1)).toBe(true);
    // A second dirty guard changes nothing; the first one clean, still dirty.
    await act(async () => setDirty(true));
    await act(async () => setInner(false));
    await settle();
    expect(reported.at(-1)).toBe(true);
    await act(async () => setDirty(false));
    await settle();
    expect(reported.at(-1)).toBe(false);
    // A dirty guard that unmounts holds no unsaved work any more.
    await act(async () => setInner(true));
    await settle();
    expect(reported.at(-1)).toBe(true);
    await act(async () => setShown(false));
    await settle();
    expect(reported.at(-1)).toBe(false);
  });
});

describe("useLeaveGuard history: one page of several steps (entryKey, pushPageState)", () => {
  let setState: (state: { dirty: boolean; key: string }) => void = () => {};
  function Steps() {
    const [state, set] = useState({ dirty: false, key: "a" });
    setState = set;
    return (
      <>
        {useLeaveGuard(state.dirty, undefined, {
          history: true,
          entryKey: state.key,
        })}
      </>
    );
  }
  const pause = (ms = 30) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const path = () => window.location.pathname + window.location.search;
  const still = async () => {
    for (let i = 0, last = ""; i < 40; i++) {
      await pause(25);
      if (path() === last) return;
      last = path();
    }
  };
  const dialogs = () => document.querySelectorAll('[data-slot="modal"]').length;

  async function start() {
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.history.replaceState(null, "", "/list");
    window.history.pushState(null, "", "/wizard");
    ({ unmount } = await mountI18n(<Steps />));
  }
  afterEach(async () => {
    await releaseHistoryGuard();
  });

  it("a step pushed from the guard's extra entry takes that entry over: no dead entry", async () => {
    await start();
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    const armed = window.history.length;
    await act(async () => pushPageState("/wizard?step=two"));
    await act(async () => setState({ dirty: false, key: "b" }));
    await still();
    expect(window.history.length).toBe(armed);
    expect(path()).toBe("/wizard?step=two");
    // Back walks to the previous step, then leaves: no question, no twin.
    window.history.back();
    await still();
    expect(path()).toBe("/wizard");
    expect(dialogs()).toBe(0);
  });

  it("a guarded entry that changes while dirty is guarded where the page stands now", async () => {
    await start();
    // Guarded on the first entry, then a later step is pushed above it
    // that is guarded itself: the dirty state never turns false.
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    window.history.pushState(null, "", "/wizard?step=two");
    await act(async () => setState({ dirty: true, key: "b" }));
    await still();
    expect(path()).toBe("/wizard?step=two");
    window.history.back();
    await still();
    // Back from the step asks once, on the step itself.
    expect(dialogs()).toBe(1);
    expect(path()).toBe("/wizard?step=two");
    await answer("Stay");
    await still();
    expect(path()).toBe("/wizard?step=two");
    window.history.back();
    await still();
    expect(dialogs()).toBe(1);
  });

  it("after a confirmed leave, the next guarded entry is guarded again", async () => {
    await start();
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    // Leaving from code (a link, the palette) was confirmed elsewhere.
    let left: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      left = confirmLeave();
    });
    await settle();
    await answer("Leave");
    expect(await left).toBe(true);
    await still();
    await act(async () => pushPageState("/wizard?step=two"));
    await act(async () => setState({ dirty: true, key: "b" }));
    await still();
    window.history.back();
    await still();
    expect(dialogs()).toBe(1);
  });

  // jsdom has no Navigation API: these read the page's own marks, as a
  // browser without it does.
  it("Back leaves the page from its first entry and from no entry the page put above it", async () => {
    await start();
    expect(backLeavesPage()).toBe(true);
    await act(async () => pushPageState("/wizard?step=two"));
    expect(backLeavesPage()).toBe(false);
    // Its URL changed in place: still an entry above another of the page.
    replacePageState("/wizard?step=two&q=x");
    expect(backLeavesPage()).toBe(false);
    window.history.back();
    await still();
    expect(backLeavesPage()).toBe(true);
    replacePageState("/wizard?q=x");
    expect(backLeavesPage()).toBe(true);
  });

  it("replacePageState keeps the guard's base mark on the entry it rewrites (plan Task 21)", async () => {
    await start();
    window.history.replaceState(
      { netricsLeaveGuardBase: "doc:1", netricsPageStep: true, other: 1 },
      "",
      "/wizard",
    );
    replacePageState("/wizard?draft=d");
    expect(window.location.search).toBe("?draft=d");
    expect(window.history.state).toEqual({
      netricsLeaveGuardBase: "doc:1",
      netricsPageStep: true,
    });
  });

  it("on the guard's extra entry, Back leaves as it does from the entry it stands for", async () => {
    await start();
    // Armed on the first entry: the page stands one above it.
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    expect(backLeavesPage()).toBe(true);
    // A search typed there changes the extra entry's URL, not the answer.
    replacePageState("/wizard?q=vercel");
    expect(backLeavesPage()).toBe(true);
    // The next step takes the extra entry over: a step of the page.
    await act(async () => pushPageState("/wizard?step=two"));
    expect(backLeavesPage()).toBe(false);
    // Armed on that step (its own form holds work): as the step.
    await act(async () => setState({ dirty: true, key: "b" }));
    await still();
    expect(backLeavesPage()).toBe(false);
    // The guard let go, its extra entry left above: Forward onto it is
    // still an entry above the page's own.
    await act(async () => setState({ dirty: false, key: "b" }));
    await still();
    window.history.forward();
    await still();
    expect(backLeavesPage()).toBe(false);
  });

  it("while the guard steps off its extra entry, the answer stays the one for the entry it stood for", async () => {
    await start();
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    // Let go (saved, or a leave by a link was confirmed): the Back it
    // makes itself has not landed yet.
    const released = releaseHistoryGuard();
    expect(backLeavesPage()).toBe(true);
    await released;
    expect(backLeavesPage()).toBe(true);
    // The same on a step: the wizard lies below it all along.
    await act(async () => setState({ dirty: false, key: "a" }));
    await act(async () => pushPageState("/wizard?step=two"));
    await act(async () => setState({ dirty: true, key: "b" }));
    await still();
    const again = releaseHistoryGuard();
    expect(backLeavesPage()).toBe(false);
    await again;
    expect(backLeavesPage()).toBe(false);
  });

  it("a confirmed Leave at Back keeps the answer until the history has moved", async () => {
    await start();
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    window.history.back();
    await still();
    expect(dialogs()).toBe(1);
    await answer("Leave");
    // Answered, on its way past the base: still the first entry's answer.
    expect(backLeavesPage()).toBe(true);
    await still();
    expect(path()).toBe("/list");
  });

  it("an entry whose mark is lost counts as leaving: a question too many, never one too few", async () => {
    await start();
    await act(async () => pushPageState("/wizard?step=two"));
    // What a router refresh does to the entry it is on.
    window.history.replaceState({ __NA: true }, "", "/wizard?step=two");
    expect(backLeavesPage()).toBe(true);
  });

  it("replacePageState on the extra entry writes only the guard's mark, for the router to add its own", async () => {
    await start();
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    // What a router keeps in an entry (Next.js: `__NA`, its tree).
    window.history.replaceState(
      { ...(window.history.state as object), __NA: true },
      "",
    );
    replacePageState("/wizard?q=vercel");
    const state = window.history.state as Record<string, unknown>;
    expect(Object.keys(state).sort()).toEqual([
      "netricsLeaveGuard",
      "netricsLeaveGuardUnder",
    ]);
  });

  it("replacePageState on the extra entry keeps it the guard's, with the new URL", async () => {
    await start();
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    replacePageState("/wizard?q=vercel");
    window.history.back();
    await still();
    expect(dialogs()).toBe(1);
    await answer("Stay");
    await still();
    expect(path()).toBe("/wizard?q=vercel");
  });
});

describe("backLeavesFrom: Back by the entry below", () => {
  const wizard = "/workspaces/w/connections/new";
  const origin = "https://netrics.example";
  it.each([
    ["nothing below (the tab's first entry, or another site)", undefined, true],
    [
      "another page of the app",
      { sameDocument: true, url: `${origin}/workspaces/w/sources` },
      true,
    ],
    [
      "the same path in an earlier document (before a full load)",
      { sameDocument: false, url: `${origin}${wizard}` },
      true,
    ],
    [
      "an entry whose URL the browser withholds",
      { sameDocument: true, url: null },
      true,
    ],
    [
      "the same page in another state (another step)",
      { sameDocument: true, url: `${origin}${wizard}?connector=vercel` },
      false,
    ],
    [
      "the same page, however it got there (done, before Add another)",
      { sameDocument: true, url: `${origin}${wizard}?connection=c&step=done` },
      false,
    ],
    [
      "another workspace's wizard",
      { sameDocument: true, url: `${origin}/workspaces/x/connections/new` },
      true,
    ],
  ])("%s", (_, below, leaves) => {
    expect(backLeavesFrom(below, wizard)).toBe(leaves);
  });

  it("a page that shares its path narrows it: another tab of the same path leaves (plan Task 21)", () => {
    const definition = "/workspaces/w/custom-apis/d";
    const builderOnly = (url: URL) =>
      url.pathname === definition && url.searchParams.get("tab") === null;
    const below = (query: string) => ({
      sameDocument: true,
      url: `${origin}${definition}${query}`,
    });
    expect(backLeavesFrom(below("?step=login"), definition, builderOnly)).toBe(
      false,
    );
    expect(
      backLeavesFrom(below("?tab=connections"), definition, builderOnly),
    ).toBe(true);
    // Without the predicate the path alone decides, as before.
    expect(backLeavesFrom(below("?tab=connections"), definition)).toBe(false);
  });
});

describe("backLeavesPage with the Navigation API", () => {
  type Entry = { sameDocument: boolean; url: string };
  const fake = { index: 0, list: [] as Entry[] };
  const entry = (path: string, sameDocument = true): Entry => ({
    sameDocument,
    url: `${window.location.origin}${path}`,
  });
  function install() {
    Object.defineProperty(window, "navigation", {
      configurable: true,
      value: {
        get currentEntry() {
          return { index: fake.index };
        },
        entries: () => fake.list,
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
  }
  afterEach(async () => {
    await releaseHistoryGuard();
    delete (window as unknown as { navigation?: unknown }).navigation;
  });
  let arm: (dirty: boolean) => void = () => {};
  function Guarded() {
    const [dirty, set] = useState(false);
    arm = set;
    return <>{useLeaveGuard(dirty, undefined, { history: true })}</>;
  }

  it("reads the entry below, whatever the page's own marks say", async () => {
    window.history.replaceState(null, "", "/wizard");
    install();
    // Entered by a link in the app: another page lies below.
    fake.list = [entry("/list"), entry("/wizard")];
    fake.index = 1;
    expect(backLeavesPage()).toBe(true);
    // A step above it, also one the router pushed (no mark of the page).
    fake.list = [entry("/list"), entry("/wizard"), entry("/wizard?step=2")];
    fake.index = 2;
    expect(backLeavesPage()).toBe(false);
    // After a reload on the step: the page's entries are one document,
    // what lies below them is not.
    fake.list = [
      entry("/list", false),
      entry("/wizard"),
      entry("/wizard?step=2"),
    ];
    expect(backLeavesPage()).toBe(false);
    fake.index = 1;
    expect(backLeavesPage()).toBe(true);
    // The tab's first entry.
    fake.index = 0;
    expect(backLeavesPage()).toBe(true);
  });

  it("on the guard's extra entry reads what lies below the entry it stands for", async () => {
    window.history.replaceState(null, "", "/wizard");
    install();
    fake.list = [entry("/list"), entry("/wizard")];
    fake.index = 1;
    ({ unmount } = await mountI18n(<Guarded />));
    await act(async () => arm(true));
    await settle();
    // Armed: the extra entry above the first entry, the same URL.
    fake.list = [entry("/list"), entry("/wizard"), entry("/wizard")];
    fake.index = 2;
    expect(backLeavesPage()).toBe(true);
    // The same on a later step: the wizard lies below the entry it stands for.
    fake.list = [entry("/wizard"), entry("/wizard"), entry("/wizard")];
    expect(backLeavesPage()).toBe(false);
  });
});

describe("useBackLeavesPage", () => {
  let renders: boolean[] = [];
  function Reads() {
    const leaves = useBackLeavesPage();
    renders.push(leaves);
    return <output>{String(leaves)}</output>;
  }
  const shown = () => document.querySelector("output")?.textContent;
  const pause = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });

  it("renders again when the place in the history changes, also when the URL does not", async () => {
    window.history.replaceState(null, "", "/wizard");
    renders = [];
    ({ unmount } = await mountI18n(<Reads />));
    expect(shown()).toBe("true");
    // The page's own step: no popstate, and nothing else renders it.
    await act(async () => pushPageState("/wizard?step=two"));
    await pause();
    expect(shown()).toBe("false");
    // A twin of the first entry's URL above the step, then back to the
    // step and down to the first entry.
    await act(async () => pushPageState("/wizard"));
    await pause();
    expect(shown()).toBe("false");
    window.history.go(-2);
    await pause();
    expect(shown()).toBe("true");
    // Only changes render: once per answer.
    expect(renders).toEqual([true, false, true]);
  });
});

describe("two history guards on one page (a dirty flyout over a dirty editor, #1152 / I4)", () => {
  const closedInner = vi.fn();
  let setOuter: (dirty: boolean) => void = () => {};
  let setInner: (dirty: boolean) => void = () => {};
  function Inner({ dirty }: { dirty: boolean }) {
    return (
      <>
        {useLeaveGuard(dirty, "Leave the flyout?", {
          history: true,
          onLeaveInPlace: () => {
            closedInner();
            setInner(false);
          },
        })}
      </>
    );
  }
  function TwoLayers() {
    const [outer, setO] = useState(false);
    const [inner, setI] = useState(false);
    setOuter = setO;
    setInner = setI;
    const outerDialog = useLeaveGuard(outer, "Leave the editor?", {
      history: true,
    });
    return (
      <>
        {outerDialog}
        {/* The flyout is a layer above the page: asked about first. */}
        <LeaveGuardLayer>
          <Inner dirty={inner} />
        </LeaveGuardLayer>
      </>
    );
  }
  const pause = (ms = 30) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const path = () => window.location.pathname + window.location.search;
  const still = async () => {
    for (let i = 0, last = ""; i < 40; i++) {
      await pause(25);
      if (path() === last) return;
      last = path();
    }
  };
  const dialogs = () => document.querySelectorAll('[data-slot="modal"]').length;

  async function start(outer: boolean, inner: boolean) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    closedInner.mockClear();
    window.history.replaceState(null, "", "/list");
    window.history.pushState(null, "", "/editor?model=m");
    ({ unmount } = await mountI18n(<TwoLayers />));
    await act(async () => {
      setOuter(outer);
      setInner(inner);
    });
    await still();
  }
  afterEach(async () => {
    await releaseHistoryGuard();
  });

  it("one popstate listener for any number of history guards", async () => {
    const added = vi.spyOn(window, "addEventListener");
    await start(true, true);
    const popstate = added.mock.calls.filter(([type]) => type === "popstate");
    expect(popstate).toHaveLength(1);
    added.mockRestore();
  });

  it("neither dirty: Back leaves without a question", async () => {
    await start(false, false);
    window.history.back();
    await still();
    expect(dialogs()).toBe(0);
    expect(path()).toBe("/list");
  });

  it("only the editor dirty: Back asks about the editor; Leave goes back past the page", async () => {
    await start(true, false);
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
    await answer("Leave");
    await still();
    expect(path()).toBe("/list");
  });

  it("only the flyout dirty: Back asks about it; Leave closes it in place, on the page", async () => {
    await start(false, true);
    window.history.back();
    await still();
    expect(question()).toContain("Leave the flyout?");
    await answer("Leave");
    await still();
    expect(closedInner).toHaveBeenCalledOnce();
    expect(path()).toBe("/editor?model=m");
    // Nothing is guarded any more: the next Back leaves.
    window.history.back();
    await still();
    expect(dialogs()).toBe(0);
    expect(path()).toBe("/list");
  });

  it("both dirty: the flyout is asked about and closed first, then the editor", async () => {
    await start(true, true);
    window.history.back();
    await still();
    expect(dialogs()).toBe(1);
    expect(question()).toContain("Leave the flyout?");
    await answer("Leave");
    await still();
    expect(closedInner).toHaveBeenCalledOnce();
    expect(path()).toBe("/editor?model=m");
    // The editor is still dirty: the next Back asks about it.
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
    await answer("Stay");
    await still();
    expect(path()).toBe("/editor?model=m");
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
  });

  it("both dirty: Stay keeps both, and the next Back asks about the flyout again", async () => {
    await start(true, true);
    window.history.back();
    await still();
    await answer("Stay");
    await still();
    expect(closedInner).not.toHaveBeenCalled();
    expect(path()).toBe("/editor?model=m");
    window.history.back();
    await still();
    expect(question()).toContain("Leave the flyout?");
  });

  it("the flyout saved, the editor still dirty: the editor stays guarded", async () => {
    await start(true, true);
    await act(async () => setInner(false));
    await still();
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
  });

  it("the editor saved, the flyout still dirty: the flyout stays guarded", async () => {
    await start(true, true);
    await act(async () => setOuter(false));
    await still();
    window.history.back();
    await still();
    expect(question()).toContain("Leave the flyout?");
  });
});

describe("a flyout pushed as a page state over a dirty editor (useFlyoutParam)", () => {
  let setOuter: (dirty: boolean) => void = () => {};
  let setInner: (dirty: boolean) => void = () => {};
  const open = () => new URLSearchParams(window.location.search).has("flyout");
  function Inner({ dirty }: { dirty: boolean }) {
    return (
      <>
        {useLeaveGuard(dirty, "Leave the flyout?", {
          history: true,
          onLeaveInPlace: () => {
            setInner(false);
            backPageState();
          },
        })}
      </>
    );
  }
  function Page() {
    const [outer, setO] = useState(false);
    const [inner, setI] = useState(false);
    setOuter = setO;
    setInner = setI;
    const dialog = useLeaveGuard(outer, "Leave the editor?", {
      history: true,
    });
    return (
      <>
        {dialog}
        <LeaveGuardLayer>
          <Inner dirty={inner} />
        </LeaveGuardLayer>
      </>
    );
  }
  const pause = (ms = 30) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const path = () => window.location.pathname + window.location.search;
  const still = async () => {
    for (let i = 0, last = ""; i < 40; i++) {
      await pause(25);
      if (path() === last) return;
      last = path();
    }
  };
  const dialogs = () => document.querySelectorAll('[data-slot="modal"]').length;

  async function start() {
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.history.replaceState(null, "", "/list");
    window.history.pushState(null, "", "/editor?model=m");
    ({ unmount } = await mountI18n(<Page />));
    await act(async () => setOuter(true));
    await still();
    // The flyout opens: a page state pushed from the guard's extra entry.
    await act(async () => pushPageState("/editor?model=m&flyout=new"));
    await still();
  }
  afterEach(async () => {
    await releaseHistoryGuard();
  });

  it("clean, Back closes it without a question; the editor stays guarded", async () => {
    await start();
    window.history.back();
    await still();
    expect(dialogs()).toBe(0);
    expect(path()).toBe("/editor?model=m");
    expect(open()).toBe(false);
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
  });

  it("dirty, Back asks about it; Leave closes it, and the editor stays guarded", async () => {
    await start();
    await act(async () => setInner(true));
    await still();
    window.history.back();
    await still();
    expect(question()).toContain("Leave the flyout?");
    await answer("Leave");
    await still();
    expect(path()).toBe("/editor?model=m");
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
    await answer("Stay");
    await still();
    expect(path()).toBe("/editor?model=m");
  });
});

describe("fix round 1: page states over a dirty editor, saves that navigate", () => {
  let setDirty: (dirty: boolean) => void = () => {};
  function Editor() {
    const [dirty, set] = useState(false);
    setDirty = set;
    return <>{useLeaveGuard(dirty, "Leave the editor?", { history: true })}</>;
  }
  const pause = (ms = 30) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const path = () => window.location.pathname + window.location.search;
  const still = async () => {
    for (let i = 0, last = ""; i < 40; i++) {
      await pause(25);
      if (path() === last) return;
      last = path();
    }
  };
  const dialogs = () => document.querySelectorAll('[data-slot="modal"]').length;

  async function start() {
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.history.replaceState(null, "", "/list");
    window.history.pushState(null, "", "/editor?model=m");
    ({ unmount } = await mountI18n(<Editor />));
    await act(async () => setDirty(true));
    await still();
  }
  afterEach(async () => {
    await releaseHistoryGuard();
  });

  it("I3: two page states pushed over a dirty editor: Back, Back return to it quietly; the next Back asks; Leave really leaves", async () => {
    await start();
    await act(async () => pushPageState("/editor?model=m&tab=a"));
    await still();
    await act(async () => pushPageState("/editor?model=m&tab=b"));
    await still();
    window.history.back();
    await still();
    expect(dialogs()).toBe(0);
    expect(path()).toBe("/editor?model=m&tab=a");
    window.history.back();
    await still();
    expect(dialogs()).toBe(0);
    expect(path()).toBe("/editor?model=m");
    // Back to the editor's own entry: the next Back would leave it.
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
    await answer("Leave");
    await still();
    expect(path()).toBe("/list");
  });

  it("I3: Stay after the question keeps the editor guarded, at the same place in the history", async () => {
    await start();
    await act(async () => pushPageState("/editor?model=m&tab=a"));
    await still();
    await act(async () => pushPageState("/editor?model=m&tab=b"));
    await still();
    window.history.back();
    await still();
    window.history.back();
    await still();
    const length = window.history.length;
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
    await answer("Stay");
    await still();
    expect(path()).toBe("/editor?model=m");
    expect(window.history.length).toBe(length);
    window.history.back();
    await still();
    expect(question()).toContain("Leave the editor?");
  });

  it("I2: a save that turns the guard clean does not undo the navigation that follows", async () => {
    await start();
    await act(async () => setDirty(false));
    // The router's push lands right after the commit, before any
    // traversal of the guard's could.
    window.history.pushState(null, "", "/detail");
    await still();
    await pause(200);
    expect(path()).toBe("/detail");
    // Back returns to the editor, then past it, without a dead press.
    window.history.back();
    await still();
    expect(window.location.pathname).toBe("/editor");
    window.history.back();
    await still();
    expect(path()).toBe("/list");
  });
});
