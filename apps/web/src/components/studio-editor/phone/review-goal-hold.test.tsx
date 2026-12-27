// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DashboardWidget,
  Goal,
  WorkspaceMetric,
} from "@netrics/contracts";

import { widgetTargetId } from "../shared/studio-targets";
import { typeInto } from "@/test/interact";
import { allByRole, byRole } from "@/test/roles";
import { studioEn } from "@/messages/studio/en";

import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
} from "../inspector/test-studio";

/*
 * The goal flyout is the first real guarded layer with typed work in the
 * Studio (web UI redesign, stage 5, Task 17, fix round 3): a dirty one
 * registers through its GuardedFlyout's leave guard into the frame's
 * UnsavedWorkScope (Task 20), so crossing into review mode waits until
 * its discard question was answered, and then comes without another
 * resize, the focus on review mode's heading.
 */

const updateGoal = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateGoal: (...args: unknown[]) => updateGoal(...args) as unknown,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio;

function stubWindow(width: number, height: number) {
  const size = { width, height };
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return [...query.matchAll(/min-(width|height): (\d+)px/g)].every(
        ([, side, px]) => size[side as "width" | "height"] >= Number(px),
      );
    },
    media: query,
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  return async (nextWidth: number, nextHeight: number) => {
    size.width = nextWidth;
    size.height = nextHeight;
    await act(async () => {
      for (const listener of [...listeners]) listener();
    });
    await settle();
  };
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const visits = {
  connectionId: ID(9),
  connectionName: "Shop",
  key: "shop.visits",
  name: "Visits",
  description: "",
  kind: "gauge",
  unit: "visits",
  granularity: "day",
  dimensions: [],
  aggregations: ["last"],
  better: "higher",
  role: "primary",
} as unknown as WorkspaceMetric;

const monthly: Goal = {
  id: ID(60),
  name: "Monthly visits",
  connectionId: ID(9),
  metricKey: "shop.visits",
  aggregation: "last",
  period: "this_month",
  dimensions: {},
  displayCurrency: null,
  target: 1000,
  version: 1,
  resourceName: null,
  allResourcesName: null,
  current: null,
  dashboards: [],
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const gauge = {
  type: "gauge",
  id: ID(11),
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  title: null,
  goalId: monthly.id,
  goalName: monthly.name,
  filterExclusions: [],
  options: { showTimeLeft: true },
} as unknown as DashboardWidget;

const note = () =>
  [...document.querySelectorAll("span")].find(
    (element) => element.textContent === t.review.note,
  ) ?? null;

describe("a dirty goal flyout at the switch into review mode", () => {
  it("holds the editor while it has typed work; after Discard review mode comes without another resize, the focus on its heading", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [gauge] }]),
      testLoad({
        metrics: [visits],
        degradable: {
          projects: [],
          devices: [],
          convertible: [],
          goals: [monthly],
        },
      } as never),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(gauge.id))!);
    const panel = inspector().querySelector<HTMLElement>(
      '[role="tabpanel"]:not([hidden]):not([data-hidden])',
    )!;
    await click(byRole("button", "Edit goal", panel));
    await settle(50);
    const flyout = () => allByRole("dialog", "Monthly visits")[0] ?? null;
    const name = () => byRole("textbox", "Name", flyout()!) as HTMLInputElement;
    await typeInto(name(), "Monthly visits, typed");

    // Narrow: the editor, the flyout and the typed name stay.
    await resize(375, 812);
    expect(note()).toBeNull();
    expect(flyout()).not.toBeNull();
    expect(name().value).toBe("Monthly visits, typed");

    // Cancel asks; Discard closes it, and review mode comes by itself.
    await click(byRole("button", "Cancel", flyout()!));
    await click(
      byRole(
        "button",
        "Discard",
        byRole("alertdialog", "Discard your changes?"),
      ),
    );
    await settle(400);
    expect(flyout()).toBeNull();
    expect(note()).not.toBeNull();
    const heading = document.activeElement as HTMLElement;
    expect(heading.tagName).toBe("H1");
    expect(heading.textContent).toContain("Sales");
  });

  it("after Save likewise: review mode comes by itself, the focus on its heading", async () => {
    const resize = stubWindow(1280, 800);
    updateGoal.mockResolvedValueOnce({
      goal: { ...monthly, name: "Monthly visits 2", version: 2 },
    });
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [gauge] }]),
      testLoad({
        metrics: [visits],
        degradable: {
          projects: [],
          devices: [],
          convertible: [],
          goals: [monthly],
        },
      } as never),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(gauge.id))!);
    const panel = inspector().querySelector<HTMLElement>(
      '[role="tabpanel"]:not([hidden]):not([data-hidden])',
    )!;
    await click(byRole("button", "Edit goal", panel));
    await settle(50);
    const flyout = () => allByRole("dialog", "Monthly visits")[0] ?? null;
    await typeInto(
      byRole("textbox", "Name", flyout()!) as HTMLInputElement,
      "Monthly visits 2",
    );
    await resize(375, 812);
    expect(note()).toBeNull();
    await click(byRole("button", "Save goal", flyout()!));
    await settle(400);
    expect(updateGoal).toHaveBeenCalledTimes(1);
    expect(flyout()).toBeNull();
    expect(note()).not.toBeNull();
    const heading = document.activeElement as HTMLElement;
    expect(heading.tagName).toBe("H1");
  });
});
