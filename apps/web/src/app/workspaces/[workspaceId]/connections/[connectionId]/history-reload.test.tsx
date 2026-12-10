// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionHistory } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { NotifyProvider, useNoticeView } from "@/lib/notify/notify-provider";
import { click, settle } from "@/test/interact";
import {
  accessibleDescription,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { HistoryReload } from "./history-reload";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const reload = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  requestHistoryReload: (...args: unknown[]) => reload(...args),
}));

// "Reload history" (#617) on the Sync tab (plan Task 14), in English and
// German: a confirmation first, the result as a notice, and the button
// disabled with its reason while it cannot run.

function history(
  overrides: Partial<ConnectionHistory> = {},
): ConnectionHistory {
  return {
    supportsBackfill: true,
    backfillDays: 365,
    backfill: "idle",
    incompleteDatasets: [],
    reloadAvailableAt: null,
    ...overrides,
  };
}

let notice: string | null = null;
function Probe() {
  notice = useNoticeView().current?.notice.title ?? null;
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  reload.mockReset();
  notice = null;
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function mount(
  value: ConnectionHistory,
  locale: Locale = "en",
  blockedReason: string | null = null,
) {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <HistoryReload
        workspaceId="w"
        connectionId="c"
        connectionName="Store"
        history={value}
        blockedReason={blockedReason}
      />
      <Probe />
    </NotifyProvider>,
    locale,
  ));
}

const button = (name = "Reload history") => byRole("button", name);
const disabled = (control: HTMLElement) =>
  control.getAttribute("aria-disabled") === "true";

describe("reload history (#617)", () => {
  it("offers the reload in each language, asks first, and tells the result", async () => {
    reload.mockResolvedValue(undefined);
    await mount(history());
    expect(disabled(button())).toBe(false);
    await click(button());
    const dialog = byRole("dialog", "Reload the history of “Store”?");
    expect(hasText("(365 days)", dialog)).toBe(true);
    await click(byRole("button", "Reload history", dialog));
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(notice).toBe(
      "History reload queued. It runs after the current sync.",
    );
    // Queued: no second reload from this page.
    expect(disabled(button())).toBe(true);
    await unmount!();
    unmount = null;
    await mount(history(), "de");
    expect(disabled(button("Verlauf neu laden"))).toBe(false);
  });

  it("asks once on a double click, and Cancel sends nothing", async () => {
    await mount(history());
    await act(async () => {
      button().click();
      button().click();
    });
    await settle();
    const dialogs = document.querySelectorAll('[role="dialog"]');
    expect(dialogs).toHaveLength(1);
    await click(byRole("button", "Cancel"));
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(queryByRole("dialog", "Reload the history of “Store”?")).toBeNull();
  });

  it("is disabled, with the reason, while a backfill waits or runs", async () => {
    for (const backfill of ["queued", "running"] as const) {
      await mount(history({ backfill }));
      expect(disabled(button())).toBe(true);
      expect(accessibleDescription(button())).toBe(
        "The history is loading now.",
      );
      await click(button());
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      await unmount!();
      unmount = null;
    }
  });

  it("is disabled until the rate limit allows the next one, and says when", async () => {
    vi.useFakeTimers({
      now: Date.parse("2026-12-10T10:00:00Z"),
      toFake: ["Date"],
    });
    const later = "2026-12-10T15:00:00.000Z";
    await mount(history({ reloadAvailableAt: later }));
    expect(disabled(button())).toBe(true);
    // The absolute time in the viewer's zone, named (the same on the
    // server and in the browser).
    expect(accessibleDescription(button())).toMatch(
      /^History can be reloaded again on Dec 10, 2026 at \d+:00 PM \S+\.$/,
    );
    expect(hasText("History can be reloaded again in 5 hours.")).toBe(true);
    await unmount!();
    unmount = null;
    await mount(history({ reloadAvailableAt: later }), "de");
    expect(
      hasText("Der Verlauf kann in 5 Stunden wieder neu geladen werden."),
    ).toBe(true);
  });

  it("follows the frame's rule: blocked with its reason", async () => {
    const reason = "Finish the setup first: nothing syncs until then.";
    await mount(history(), "en", reason);
    expect(disabled(button())).toBe(true);
    expect(accessibleDescription(button())).toBe(reason);
  });
});
