// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { studioEn } from "@/messages/studio/en";

import { releaseHistoryGuard, useLeaveGuard } from "./leave-guard";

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
  const popped = () =>
    new Promise<void>((resolve) =>
      window.addEventListener("popstate", () => setTimeout(resolve, 0), {
        once: true,
      }),
    );
  const back = async () => {
    const done = popped();
    window.history.back();
    await done;
    await settle();
  };
  const marked = () =>
    (window.history.state as Record<string, unknown> | null)?.[
      "netricsLeaveGuard"
    ] === true;

  async function start() {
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
    const left = popped();
    await answer("Leave");
    await left;
    await settle();
    expect(window.location.pathname).toBe("/list");
  });

  it("takes its entry back once the changes are saved", async () => {
    await start();
    const length = window.history.length;
    await act(async () => setGuarded(true));
    await settle();
    expect(window.history.length).toBe(length + 1);
    const released = popped();
    await act(async () => setGuarded(false));
    await released;
    await settle();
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
