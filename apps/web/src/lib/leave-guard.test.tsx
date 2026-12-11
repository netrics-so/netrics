// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { studioEn } from "@/messages/studio/en";

import {
  LEAVE_GUARD_SELF,
  guardEntryBase,
  pushPageState,
  releaseHistoryGuard,
  replacePageState,
  UnsavedWorkScope,
  useLeaveGuard,
} from "./leave-guard";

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

  it("says what entry its extra entry stands for, only while the page stands on it", async () => {
    await start();
    expect(guardEntryBase()).toBeNull();
    await act(async () => setState({ dirty: true, key: "a" }));
    await still();
    expect(guardEntryBase()).toEqual(
      expect.objectContaining({ href: expect.stringMatching(/\/wizard$/) }),
    );
    await act(async () => pushPageState("/wizard?step=two"));
    expect(guardEntryBase()).toBeNull();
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
    expect(Object.keys(state)).toEqual(["netricsLeaveGuard"]);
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
