// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { studioEn } from "@/messages/studio/en";

import { useLeaveGuard } from "./use-leave-guard";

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
