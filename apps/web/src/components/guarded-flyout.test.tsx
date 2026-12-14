// @vitest-environment jsdom
import { act, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { releaseHistoryGuard } from "@/lib/leave-guard";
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

function Editor({
  dirty,
  open = true,
  onOpenChange = () => {},
}: {
  dirty: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <GuardedFlyout
      open={open}
      onOpenChange={onOpenChange}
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

  describe("browser Back (#1152)", () => {
    const mark = () =>
      (window.history.state as Record<string, unknown> | null)?.[
        "netricsLeaveGuard"
      ];
    const path = () => window.location.pathname + window.location.search;
    const still = async () => {
      for (let i = 0, last = ""; i < 40; i++) {
        await settle();
        if (path() === last) return;
        last = path();
      }
    };
    const answer = async (text: string) => {
      const button = [
        ...(leaveQuestion()?.querySelectorAll("button") ?? []),
      ].find((element) => element.textContent === text)!;
      await act(async () => button.click());
    };
    async function start() {
      await new Promise((resolve) => setTimeout(resolve, 200));
      window.history.replaceState(null, "", "/list");
      window.history.pushState(null, "", "/list?flyout=edit");
    }
    afterEach(async () => {
      await releaseHistoryGuard();
    });

    it("a dirty GuardedFlyout asks on Back; a clean one pushes no sentinel", async () => {
      await start();
      const length = window.history.length;
      ({ unmount } = await mountI18n(<Editor dirty={false} />));
      await settle();
      expect(window.history.length).toBe(length);
      expect(mark()).toBeUndefined();
      await unmount();
      ({ unmount } = await mountI18n(<Editor dirty />));
      await settle();
      expect(typeof mark()).toBe("string");
      window.history.back();
      await still();
      expect(leaveQuestion()).not.toBeNull();
      expect(path()).toBe("/list?flyout=edit");
      await answer(commonEn.common.stay);
      await still();
      expect(path()).toBe("/list?flyout=edit");
    });

    it("Leave at Back with nothing below the page closes the flyout in place", async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      window.history.replaceState(null, "", "/list?flyout=edit");
      const closed = vi.fn();
      ({ unmount } = await mountI18n(<Editor dirty onOpenChange={closed} />));
      await settle();
      window.history.back();
      await still();
      expect(leaveQuestion()).not.toBeNull();
      await answer(commonEn.common.leave);
      for (let i = 0; i < 30; i++) await settle();
      expect(closed).toHaveBeenCalledExactlyOnceWith(false);
      expect(window.location.pathname).toBe("/list");
      expect(mark()).toBeUndefined();
    });
  });
});
