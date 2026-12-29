// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { AppsTab } from "./apps-tab";
import type { InstallScope } from "./use-install-scope";

/*
 * The Apps tab's review after the plan was read again (409 stale): what
 * became of the person's decisions is part of the announced Banner, so a
 * screen reader hears it with the news that the review was reloaded.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/w",
}));
const asks = vi.fn();
vi.mock("@/lib/leave-guard", async (original) => ({
  ...(await original<typeof import("@/lib/leave-guard")>()),
  useLeaveGuard: (dirty: boolean) => {
    asks(dirty);
    return null;
  },
}));
let form: Partial<InstallScope> = {};
vi.mock("./use-install-scope", () => ({
  useInstallScope: () => form,
}));

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

const reviewed = (dropped: string[]): Partial<InstallScope> => ({
  step: "review",
  plan: { records: [] } as unknown as InstallScope["plan"],
  reloaded: true,
  dropped,
  error: null,
  chosen: [],
  mode: "portfolio",
  saving: false,
  planning: false,
  decisions: {},
  edit: () => {},
});

const render = async () => {
  view = await mountI18n(
    <AppsTab
      workspaceId="w1"
      requestId="r1"
      scope={{ connections: [], appScope: null } as never}
      options={{ connections: [] }}
      locked={null}
      note={null}
      canFixSources
    />,
  );
};

describe("AppsTab after the plan was read again", () => {
  it("names the decisions that no longer apply inside the announced Banner", async () => {
    form = reviewed(["Downloads"]);
    await render();
    const status = [...document.querySelectorAll('[role="status"]')].find(
      (element) => element.textContent?.includes("review was reloaded"),
    );
    expect(status?.textContent).toContain(
      "Your decision on Downloads no longer applies: decide it again.",
    );
  });

  it("says the decisions still apply inside the announced Banner", async () => {
    form = reviewed([]);
    await render();
    const status = [...document.querySelectorAll('[role="status"]')].find(
      (element) => element.textContent?.includes("review was reloaded"),
    );
    expect(status?.textContent).toContain(
      "Your decisions still apply: check them and apply again.",
    );
  });

  it("while the apply is on its way, leaving does not ask to leave without saving: it lands", async () => {
    form = { ...reviewed([]), reloaded: false, dirty: true, saving: true };
    asks.mockClear();
    await render();
    expect(asks).toHaveBeenLastCalledWith(false);
    await view!.unmount();
    form = { ...reviewed([]), reloaded: false, dirty: true, saving: false };
    view = null;
    await render();
    expect(asks).toHaveBeenLastCalledWith(true);
  });
});
