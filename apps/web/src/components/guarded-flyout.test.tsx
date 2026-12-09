// @vitest-environment jsdom
import { act, useRef, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { commonEn } from "@/messages/common/en";

import { GuardedFlyout } from "./guarded-flyout";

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
const leaveQuestion = () =>
  [...document.querySelectorAll('[data-slot="modal"]')].find((modal) =>
    modal.textContent?.includes(commonEn.common.leaveUnsaved),
  ) ?? null;

function Editor({ dirty, open = true }: { dirty: boolean; open?: boolean }) {
  return (
    <GuardedFlyout
      open={open}
      onOpenChange={() => {}}
      title="Edit source"
      closeLabel="Close"
      footer={null}
      dirty={dirty}
      onDiscardRequest={() => {}}
    >
      <input aria-label="Name" />
    </GuardedFlyout>
  );
}

describe("GuardedFlyout", () => {
  it("asks before leaving from code while it is open with unsaved changes", async () => {
    ({ unmount } = await mountI18n(<Editor dirty />));
    let leaving!: Promise<boolean>;
    act(() => {
      leaving = confirmLeave();
    });
    await settle();
    const question = leaveQuestion();
    expect(question).not.toBeNull();
    const stay = [...question!.querySelectorAll("button")].find(
      (button) => button.textContent === commonEn.common.stay,
    )!;
    await act(async () => stay.click());
    expect(await leaving).toBe(false);
  });

  it("lets code leave without asking when clean or closed", async () => {
    ({ unmount } = await mountI18n(<Editor dirty={false} />));
    expect(await confirmLeave()).toBe(true);
    await unmount();
    ({ unmount } = await mountI18n(<Editor dirty open={false} />));
    expect(await confirmLeave()).toBe(true);
    expect(leaveQuestion()).toBeNull();
  });

  it("passes returnFocusTo on: the focus goes back to it on close", async () => {
    function Row() {
      const [open, setOpen] = useState(false);
      const more = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button type="button" ref={more} data-testid="more">
            More
          </button>
          <button
            type="button"
            data-testid="open"
            onClick={() => setOpen(true)}
          >
            Edit
          </button>
          <GuardedFlyout
            open={open}
            onOpenChange={setOpen}
            title="Edit source"
            closeLabel="Close"
            footer={null}
            returnFocusTo={more}
          >
            <input aria-label="Name" />
          </GuardedFlyout>
        </>
      );
    }
    ({ unmount } = await mountI18n(<Row />));
    const byTestId = (id: string) =>
      document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    // Opened by a click that focused nothing (Safari, Firefox on macOS).
    expect(document.activeElement).toBe(document.body);
    await act(async () => byTestId("open").click());
    await settle();
    expect(document.querySelector('[data-slot="flyout"]')).not.toBeNull();
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    await settle();
    expect(document.querySelector('[data-slot="flyout"]')).toBeNull();
    expect(document.activeElement).toBe(byTestId("more"));
  });
});
