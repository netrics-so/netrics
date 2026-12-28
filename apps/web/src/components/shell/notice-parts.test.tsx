// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { NOTICE_MS, type Notice } from "@/lib/notify/notice-queue";
import {
  NotifyProvider,
  useNoticeView,
  useNotify,
  type NoticeHandle,
} from "@/lib/notify/notify-provider";

import {
  NoticeAnnouncer,
  useNoticeAction,
  useNoticeHolds,
} from "./notice-parts";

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

/** Shown at every width; stable, as the views' own checks. */
const always = () => true;

/** A view of the notices with its holds, as the pill and the bar. */
function HeldView() {
  const { current } = useNoticeView();
  const holds = useNoticeHolds("view", always, current?.id ?? null);
  return (
    <div data-testid="view" {...holds}>
      <span data-testid="title">{current?.notice.title ?? ""}</span>
      <button type="button" data-slot="notice-control">
        Dismiss
      </button>
    </div>
  );
}

describe("useNoticeHolds", () => {
  const title = () =>
    document.querySelector('[data-testid="title"]')?.textContent;
  const advance = (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms);
    });
  async function mountView() {
    ({ unmount } = await mountI18n(
      <NotifyProvider>
        <Caller />
        <HeldView />
      </NotifyProvider>,
    ));
    vi.useFakeTimers();
  }

  it("keeps the focus's hold when another notice takes the place of the one it was on", async () => {
    await mountView();
    // A notice that waits for the person; the focus on its control.
    await act(async () => {
      notify({ kind: "info", title: "Update ready", sticky: true });
    });
    const control = document.querySelector<HTMLElement>(
      '[data-slot="notice-control"]',
    )!;
    await act(async () => control.focus());
    // A result arrives: it shows at once, in the same place, the sticky
    // one waiting behind it; the focus has not moved.
    await act(async () => {
      notify({ kind: "success", title: "Saved" });
    });
    expect(title()).toBe("Saved");
    expect(document.activeElement).toBe(control);
    await advance(NOTICE_MS * 3);
    expect(title()).toBe("Saved");
    // The focus leaves: the time runs again.
    await act(async () => control.blur());
    await advance(NOTICE_MS);
    expect(title()).toBe("Update ready");
  });

  /** A pointermove over the view that moved `distance` px. */
  async function move(distance: number) {
    const event = new MouseEvent("pointermove", { bubbles: true });
    Object.defineProperty(event, "movementX", { value: distance });
    Object.defineProperty(event, "movementY", { value: 0 });
    await act(async () => {
      document.querySelector('[data-testid="title"]')!.dispatchEvent(event);
    });
  }

  it("is not held by a pointermove that did not move (a pointer at rest, a script)", async () => {
    await mountView();
    await act(async () => {
      notify({ kind: "success", title: "Saved" });
    });
    await move(0);
    await advance(NOTICE_MS);
    expect(title()).toBe("");
  });

  it("is held by a pointer that moves over it", async () => {
    await mountView();
    await act(async () => {
      notify({ kind: "success", title: "Saved" });
    });
    await move(3);
    await advance(NOTICE_MS * 3);
    expect(title()).toBe("Saved");
  });
});
