// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";
import type { Notice } from "@/lib/notify/notice-queue";
import {
  NotifyProvider,
  useNotify,
  type NoticeHandle,
} from "@/lib/notify/notify-provider";

import {
  ANNOUNCE_AFTER_MS,
  OutsideShellNotices,
} from "./outside-shell-notices";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.useRealTimers();
});

let notify: (notice: Notice) => NoticeHandle;
function Probe() {
  notify = useNotify();
  return null;
}

describe("OutsideShellNotices", () => {
  it("renders nothing without a notice", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
          <NotifyProvider>
            <OutsideShellNotices />
          </NotifyProvider>
        </I18nProvider>,
      ),
    );
    // TV mode and the kiosk get no element, not even a wrapper.
    expect(container.innerHTML).toBe("");
  });

  it("puts the live region in the page empty, then the notice's text into it", async () => {
    vi.useFakeTimers();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
          <NotifyProvider>
            <Probe />
            <OutsideShellNotices />
          </NotifyProvider>
        </I18nProvider>,
      ),
    );
    const region = () =>
      container.querySelector('[data-testid="notice-announcer-polite"]');
    expect(region()).toBeNull();

    // Each change of the region, in order.
    const seen: string[] = [];
    const record = new MutationObserver(() => {
      const element = region();
      if (element) seen.push(`in page: "${element.textContent}"`);
    });
    record.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    await act(async () => void notify({ kind: "success", title: "Saved" }));
    expect(region()).not.toBeNull();
    expect(region()?.textContent).toBe("");
    await act(async () => {
      vi.advanceTimersByTime(ANNOUNCE_AFTER_MS);
    });
    expect(region()?.textContent).toBe("Saved");
    record.disconnect();
    expect(seen[0]).toBe('in page: ""');
    expect(seen.at(-1)).toBe('in page: "Saved"');
  });
});
