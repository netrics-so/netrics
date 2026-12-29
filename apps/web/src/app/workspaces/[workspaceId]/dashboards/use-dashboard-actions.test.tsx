// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { useDashboardActions } from "./use-dashboard-actions";

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace, refresh }),
}));

const deleteDashboard = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  deleteDashboard: (...args: unknown[]) => deleteDashboard(...args) as unknown,
}));

type Notice = { kind: string; title: string };
const notices: Notice[] = [];
const updates: Notice[] = [];
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => (notice: Notice) => {
    notices.push(notice);
    return {
      update: (next: Notice) => updates.push(next),
      dismiss: () => {},
    };
  },
}));

const LOBBY = { id: "d1", name: "Lobby", screenCount: 2 };

let actions: ReturnType<typeof useDashboardActions>;
function Harness() {
  actions = useDashboardActions("w1");
  return <>{actions.dialog}</>;
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  push.mockReset();
  replace.mockReset();
  refresh.mockReset();
  deleteDashboard.mockReset();
  deleteDashboard.mockResolvedValue(undefined);
  notices.length = 0;
  updates.length = 0;
  ({ unmount } = await mountI18n(<Harness />));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

const question = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"]');

async function confirmDelete() {
  await settle();
  const button = [...question()!.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === "Delete dashboard",
  )!;
  await act(async () => button.click());
  await settle();
}

describe("useDashboardActions.remove", () => {
  it("asks with the number of screens that go dark, shows progress, then refreshes the list by default", async () => {
    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = actions.remove(LOBBY);
    });
    await settle();
    expect(question()!.textContent).toContain(
      "The 2 screens that show it will show nothing.",
    );
    await confirmDelete();
    expect(await result).toBe(true);
    expect(deleteDashboard).toHaveBeenCalledWith("w1", "d1");
    expect(notices[0]).toMatchObject({
      kind: "progress",
      title: "Deleting Lobby…",
    });
    expect(updates[0]).toMatchObject({
      kind: "success",
      title: "Lobby is deleted.",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    // Released: the next delete asks again.
    await act(async () => {
      void actions.remove(LOBBY);
    });
    await settle();
    expect(question()).not.toBeNull();
  });

  it("navigates instead when the caller asks, without refreshing, and stays busy until the page has left", async () => {
    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = actions.remove(LOBBY, {
        after: { navigate: "/workspaces/w1/dashboards" },
      });
    });
    await confirmDelete();
    expect(await result).toBe(true);
    expect(replace).toHaveBeenCalledWith("/workspaces/w1/dashboards");
    expect(refresh).not.toHaveBeenCalled();
    // A second Delete while the page leaves does nothing.
    let second: Promise<boolean> | undefined;
    await act(async () => {
      second = actions.remove(LOBBY);
    });
    await settle();
    expect(await second).toBe(false);
    expect(question()).toBeNull();
    expect(deleteDashboard).toHaveBeenCalledTimes(1);
    // Back from the next page restores this one from the cache: free again.
    await act(async () => {
      const event = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(event, "persisted", { value: true });
      window.dispatchEvent(event);
    });
    await act(async () => {
      void actions.remove(LOBBY);
    });
    await settle();
    expect(question()).not.toBeNull();
  });

  it("keeps the dashboard and frees the action when the delete fails", async () => {
    deleteDashboard.mockRejectedValue(new Error("boom"));
    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = actions.remove(LOBBY, {
        after: { navigate: "/workspaces/w1/dashboards" },
      });
    });
    await confirmDelete();
    expect(await result).toBe(false);
    expect(updates[0]?.kind).toBe("error");
    expect(replace).not.toHaveBeenCalled();
    await act(async () => {
      void actions.remove(LOBBY);
    });
    await settle();
    expect(question()).not.toBeNull();
  });
});
