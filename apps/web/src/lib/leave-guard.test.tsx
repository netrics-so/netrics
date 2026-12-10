// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { studioEn } from "@/messages/studio/en";

import {
  historyQuestionOpen,
  releaseHistoryGuard,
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

  it("no longer asks once the page is gone", async () => {
    ({ unmount } = await mountI18n(<Page />));
    await act(async () => setDirty(true));
    await unmount!();
    unmount = null;
    expect(await confirmLeave()).toBe(true);
  });
});

describe("useLeaveGuard with { history: true }: browser Back", () => {
  let setGuarded: (dirty: boolean) => void = () => {};
  function Guarded() {
    const [dirty, set] = useState(false);
    setGuarded = set;
    return <>{useLeaveGuard(dirty, undefined, { history: true })}</>;
  }
  // The guard absorbs the pops it handles: wait for the location instead.
  const back = async () => {
    window.history.back();
    for (let i = 0; i < 6; i++) await settle();
  };
  const marked = () =>
    typeof (window.history.state as Record<string, unknown> | null)?.[
      "netricsLeaveGuard"
    ] === "number";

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
  // A listener added after the guard's does not see the pops it absorbs
  // (the router, added first, does: the page holds its view instead).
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
    "absorbs %i Back presses while asking: one question, Stay keeps the page",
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
      expect(routerSaw).toEqual([]);
      // Meanwhile a page holds what it shows.
      expect(historyQuestionOpen()).toBe(true);
      await answer("Stay");
      await still();
      expect(historyQuestionOpen()).toBe(false);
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

  it("absorbs Back then Forward while asking", async () => {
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
