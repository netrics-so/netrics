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

const at = vi.hoisted(() => ({ path: "/status" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path }));

let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.useRealTimers();
  at.path = "/status";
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

  it.each([
    ["TV mode", "/workspaces/w1/dashboards/d1/tv"],
    ["the kiosk", "/kiosk"],
  ])(
    "a notice raised just before the tab moves to %s does not show there",
    async (_, wall) => {
      at.path = "/workspaces/w1/dashboards";
      const container = document.createElement("div");
      document.body.append(container);
      root = createRoot(container);
      const tree = () => (
        <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
          <NotifyProvider>
            <Probe />
            <OutsideShellNotices />
          </NotifyProvider>
        </I18nProvider>
      );
      await act(async () => root!.render(tree()));
      await act(
        async () => void notify({ kind: "success", title: "Duplicated" }),
      );
      expect(container.textContent).toContain("Duplicated");

      // The same tab, a client navigation onto the wall: the queue still
      // holds the notice, nothing draws it, not even an empty region.
      at.path = wall;
      await act(async () => root!.render(tree()));
      expect(container.innerHTML).toBe("");
    },
  );

  it("dismissed by keyboard, the bar gives the focus back to where it was, not to the page's body", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
          <NotifyProvider>
            <button type="button" data-testid="page-button">
              Send again
            </button>
            <Probe />
            <OutsideShellNotices />
          </NotifyProvider>
        </I18nProvider>,
      ),
    );
    const pageButton = container.querySelector<HTMLElement>(
      '[data-testid="page-button"]',
    )!;
    pageButton.focus();
    await act(async () => void notify({ kind: "info", title: "Sent again" }));
    const dismiss = container.querySelector<HTMLElement>(
      '[data-slot="notice-control"]',
    )!;
    await act(async () => dismiss.focus());
    await act(async () => dismiss.click());
    expect(document.activeElement).toBe(pageButton);
  });
});
