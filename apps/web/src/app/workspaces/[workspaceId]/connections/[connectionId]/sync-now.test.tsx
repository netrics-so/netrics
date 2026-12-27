// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CommandRegistryProvider,
  useRegisteredCommands,
  type Command,
} from "@/lib/commands/registry";
import { mountI18n } from "@/lib/i18n/test-render";
import { NotifyProvider, useNoticeView } from "@/lib/notify/notify-provider";

import { SyncNowButton, SyncNowProvider, TryAgainButton } from "./sync-now";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh, replace: () => {} }),
}));
const sync = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  triggerConnectionSync: (...args: unknown[]) => sync(...args),
}));

let registered: readonly Command[] = [];
let notice: string | null = null;
function Probe() {
  registered = useRegisteredCommands();
  notice = useNoticeView().current?.notice.title ?? null;
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  sync.mockReset();
  refresh.mockReset();
  notice = null;
  document.body.innerHTML = "";
});

async function mount(reason: string | null = null, tryAgain = false) {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <CommandRegistryProvider>
        <SyncNowProvider
          workspaceId="w"
          connectionId="c"
          connectionName="Railway apps"
          disabledReason={reason}
        >
          {/* PageHeader renders its primary action twice (header, bar). */}
          <SyncNowButton />
          <SyncNowButton />
          {tryAgain ? <TryAgainButton /> : null}
        </SyncNowProvider>
        <Probe />
      </CommandRegistryProvider>
    </NotifyProvider>,
  ));
}

const labels = () => registered.map((command) => command.label);
const buttons = () =>
  [...document.querySelectorAll("button")].filter((element) =>
    element.textContent?.includes("Sync now"),
  );

describe("Sync now", () => {
  it("is one palette command, however many copies of the button show", async () => {
    await mount();
    expect(labels()).toEqual(["Sync Railway apps now"]);
    expect(buttons()).toHaveLength(2);
  });

  it("queues a sync, says so and reloads the page's data", async () => {
    sync.mockResolvedValue(undefined);
    await mount();
    await act(async () => buttons()[0]!.click());
    expect(sync).toHaveBeenCalledWith("w", "c");
    expect(notice).toBe("Sync queued — it will run on the next worker pass.");
    expect(refresh).toHaveBeenCalled();
  });

  it("is busy in both copies and leaves the palette meanwhile", async () => {
    let finish: () => void = () => {};
    sync.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    await mount();
    await act(async () => {
      void registered[0]!.run();
    });
    // Busy keeps the focus: aria-disabled and aria-busy, not disabled (#1457).
    for (const button of buttons()) {
      expect(button.getAttribute("aria-busy")).toBe("true");
      expect(button.getAttribute("aria-disabled")).toBe("true");
    }
    expect(labels()).toEqual([]);
    await act(async () => finish());
    expect(labels()).toEqual(["Sync Railway apps now"]);
  });

  it("tells a refused sync as an error", async () => {
    sync.mockRejectedValue(new Error("boom"));
    await mount();
    await act(async () => buttons()[0]!.click());
    expect(notice).not.toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("Try again (a failure banner's) is a quiet copy of the same action (#1190)", async () => {
    let finish: () => void = () => {};
    sync.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    await mount(null, true);
    const again = [...document.querySelectorAll("button")].find(
      (element) => element.textContent === "Try again",
    )!;
    expect(again.getAttribute("data-variant")).toBe("secondary");
    for (const button of buttons())
      expect(button.getAttribute("data-variant")).toBe("primary");
    // Still one palette command.
    expect(labels()).toEqual(["Sync Railway apps now"]);
    await act(async () => again.click());
    expect(sync).toHaveBeenCalledWith("w", "c");
    // Busy together with the header's copies.
    for (const button of [again, ...buttons()]) {
      expect(button.getAttribute("aria-busy")).toBe("true");
      expect(button.getAttribute("aria-disabled")).toBe("true");
    }
    await act(async () => finish());
    expect(again.disabled).toBe(false);
    expect(again.hasAttribute("aria-busy")).toBe(false);
  });

  it("Try again keeps the reason where it cannot sync", async () => {
    await mount("Finish the setup first.", true);
    const again = [...document.querySelectorAll("button")].find(
      (element) => element.textContent === "Try again",
    )!;
    expect(again.getAttribute("aria-disabled")).toBe("true");
    await act(async () => again.click());
    expect(sync).not.toHaveBeenCalled();
  });

  it("stays visible with its reason where it cannot sync, and is no command", async () => {
    await mount("Finish the setup first.");
    expect(labels()).toEqual([]);
    for (const button of buttons()) {
      expect(button.getAttribute("aria-disabled")).toBe("true");
      await act(async () => button.click());
    }
    expect(sync).not.toHaveBeenCalled();
    const described = buttons()[0]!.getAttribute("aria-describedby");
    expect(described).toBeTruthy();
    expect(document.getElementById(described!)?.textContent).toBe(
      "Finish the setup first.",
    );
  });
});
