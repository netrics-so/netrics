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

import { NoticeAnnouncer } from "./notice-parts";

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
