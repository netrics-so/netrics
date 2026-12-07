// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { NOTICE_MS, type Notice } from "@/lib/notify/notice-queue";
import {
  NotifyProvider,
  useNotify,
  type NoticeHandle,
} from "@/lib/notify/notify-provider";

import { NoticeAnnouncer, useNoticeAction } from "./notice-parts";

let notify: (notice: Notice) => NoticeHandle;
function Caller() {
  notify = useNotify();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  // Reduced motion: no rest between two notices.
  document.documentElement.style.setProperty("--dur-slow", "0ms");
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.useRealTimers();
  document.documentElement.style.removeProperty("--dur-slow");
  document.body.innerHTML = "";
});

const region = (kind: "polite" | "assertive") =>
  document.querySelector<HTMLElement>(
    `[data-testid="notice-announcer-${kind}"]`,
  )!;

describe("NoticeAnnouncer", () => {
  it("announces each notice, also the same text twice in a row", async () => {
    ({ unmount } = await mountI18n(
      <NotifyProvider>
        <Caller />
        <NoticeAnnouncer />
      </NotifyProvider>,
    ));
    vi.useFakeTimers();
    const saved: Notice = { kind: "success", title: "Saved", detail: "Stripe" };
    await act(async () => {
      notify(saved);
      notify(saved);
    });
    const first = region("polite").firstElementChild;
    expect(first?.textContent).toBe("Saved Stripe");
    await act(async () => {
      vi.advanceTimersByTime(NOTICE_MS);
    });
    // The same text, as new content: the live region hears a change.
    const second = region("polite").firstElementChild;
    expect(second?.textContent).toBe("Saved Stripe");
    expect(second).not.toBe(first);
    expect(first?.isConnected).toBe(false);
  });

  it("reads errors assertively and the rest politely", async () => {
    ({ unmount } = await mountI18n(
      <NotifyProvider>
        <Caller />
        <NoticeAnnouncer />
      </NotifyProvider>,
    ));
    await act(async () => void notify({ kind: "error", title: "Failed" }));
    expect(region("assertive").textContent).toBe("Failed");
    expect(region("polite").textContent).toBe("");
  });
});

describe("useNoticeAction", () => {
  let run: ReturnType<typeof useNoticeAction>;
  function Runner() {
    run = useNoticeAction();
    return null;
  }
  const entry = (id: number, onAction: () => void) => ({
    id,
    notice: {
      kind: "success" as const,
      title: "Source deleted",
      action: { label: "Undo", onAction },
    },
  });

  it("runs once per notice however often it is pressed, then closes", async () => {
    ({ unmount } = await mountI18n(<Runner />));
    const onAction = vi.fn();
    const close = vi.fn();
    const shown = entry(1, onAction);
    run(shown, true, close);
    run(shown, true, close);
    expect(onAction).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    // The next notice's action runs again.
    run(entry(2, onAction), true, close);
    expect(onAction).toHaveBeenCalledTimes(2);
  });

  it("does nothing for a notice that is leaving", async () => {
    ({ unmount } = await mountI18n(<Runner />));
    const onAction = vi.fn();
    const close = vi.fn();
    run(entry(1, onAction), false, close);
    expect(onAction).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("closes the notice when the action throws, and lets the error through", async () => {
    ({ unmount } = await mountI18n(<Runner />));
    const close = vi.fn();
    const failing = entry(1, () => {
      throw new Error("undo failed");
    });
    expect(() => run(failing, true, close)).toThrow("undo failed");
    expect(close).toHaveBeenCalledOnce();
  });
});
