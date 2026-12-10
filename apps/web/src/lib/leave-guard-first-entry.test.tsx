// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { studioEn } from "@/messages/studio/en";

import { releaseHistoryGuard, useLeaveGuard } from "./leave-guard";

// Its own file: a fresh history, whose first entry is the page.

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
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

describe("useLeaveGuard history: Leave with nothing below the page", () => {
  const leftHere = vi.fn();
  let setGuarded: (dirty: boolean) => void = () => {};
  function FirstEntry({ withClose }: { withClose: boolean }) {
    const [dirty, set] = useState(false);
    setGuarded = set;
    return (
      <>
        {useLeaveGuard(dirty, undefined, {
          history: true,
          ...(withClose ? { onLeaveInPlace: leftHere } : {}),
        })}
      </>
    );
  }
  const pause = (ms = 30) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  // jsdom has no Navigation API: the first entry is told by a Back that
  // goes nowhere, as in a browser without it.
  async function start(withClose: boolean) {
    leftHere.mockClear();
    // The editor opened as the tab's first page.
    window.history.replaceState(null, "", "/editor?model=m");
    ({ unmount } = await mountI18n(<FirstEntry withClose={withClose} />));
    await act(async () => setGuarded(true));
    await pause(60);
  }
  afterEach(async () => {
    await releaseHistoryGuard();
  });

  it("closes the page in place (onLeaveInPlace) when Leave has nowhere to go", async () => {
    await start(true);
    window.history.back();
    await pause(100);
    await answer("Leave");
    await pause(700);
    expect(leftHere).toHaveBeenCalledOnce();
    // Off the sentinel: the page's own entry is the one left.
    expect(
      (window.history.state as Record<string, unknown> | null)?.[
        "netricsLeaveGuard"
      ],
    ).toBeUndefined();
  });

  it("without onLeaveInPlace keeps guarding: the next Back asks again", async () => {
    await start(false);
    window.history.back();
    await pause(100);
    await answer("Leave");
    await pause(700);
    window.history.back();
    await pause(100);
    expect(question()).toContain(studioEn.studio.editor.leaveConfirm);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });
});
