// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { goalsEn } from "@/messages/goals/en";

import {
  GoalsList,
  GoalsListSkeleton,
  type GoalPermissions,
} from "./goals-table";

const deleteGoal = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  deleteGoal: (...args: unknown[]) => deleteGoal(...args) as unknown,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock(
  "@/components/studio-editor/inspector/fields/use-metric-choices",
  () => ({
    useResources: () => ({ resources: null, noun: null, error: null }),
    useCurrencies: () => ({ totals: null, error: null }),
    useDimensionValues: () => ({ values: null, error: null }),
  }),
);

const t = goalsEn.goals.list;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const CONNECTION = "00000000-0000-4000-8000-000000000002";

const visitors = {
  connectionId: CONNECTION,
  connectionName: "Demo sites",
  connectorId: "demo",
  key: "demo.visitors",
  name: "Visitors",
  description: "",
  kind: "gauge",
  unit: "visitors",
  granularity: "day",
  dimensions: ["resource"],
  aggregations: ["last"],
  better: "higher",
  role: "primary",
} as unknown as WorkspaceMetric;

let next = 10;
function goal(
  name: string,
  current: { value: number | null; progress: number | null } | null,
  overrides: Partial<Goal> = {},
): Goal {
  next += 1;
  return {
    id: `00000000-0000-4000-8000-0000000000${next}`,
    name,
    connectionId: CONNECTION,
    metricKey: "demo.visitors",
    aggregation: "last",
    period: "this_month",
    dimensions: {},
    displayCurrency: null,
    target: 1000,
    version: 1,
    resourceName: null,
    allResourcesName: "All sites",
    current: current && {
      ...current,
      target: 1000,
      reachedAt: null,
      periodEnd: "2027-01-01T00:00:00+01:00",
      currency: null,
      approximate: false,
    },
    dashboards: [],
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

const over = goal(
  "Visitors",
  { value: 1400, progress: 1.4 },
  {
    dashboards: [{ id: "00000000-0000-4000-8000-000000000099", name: "Lobby" }],
  },
);
const running = goal("Visitor stretch", { value: 370, progress: 0.37 });
const noData = goal("Signups", { value: null, progress: null });
const GOALS = [running, noData, over];

const OWNER: GoalPermissions = {
  create: true,
  edit: true,
  remove: true,
  createReason: null,
  removeReason: null,
};
const VIEWER: GoalPermissions = {
  create: false,
  edit: false,
  remove: false,
  createReason: "You can view this workspace.",
  removeReason: "You can view this workspace.",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

async function mount(goals: Goal[], can: GoalPermissions = OWNER, query = "") {
  window.history.replaceState(null, "", `/workspaces/w1/goals${query}`);
  ({ unmount } = await mountI18n(
    <GoalsList
      workspaceId={WORKSPACE}
      goals={goals}
      metrics={[visitors]}
      timeZone="UTC"
      currency={{ displayCurrency: null, convertible: [] }}
      can={can}
    />,
  ));
}

const table = () => document.querySelector("table")!;
const rows = () => [...table().querySelectorAll("tbody tr")];
const names = () =>
  rows().map(
    (row) =>
      row.querySelector('[data-slot="data-table-name"] [data-slot="truncate"]')
        ?.textContent,
  );
const button = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (candidate) => candidate.textContent === text,
  );

describe("GoalsList", () => {
  it("lists the goals by name, each with its line, period, bar, value and status", async () => {
    await mount(GOALS);
    expect(document.querySelector("h1")?.textContent).toBe("Goals");
    expect(document.body.textContent).toContain("3 goals, 1 reached");
    expect(names()).toEqual(["Signups", "Visitor stretch", "Visitors"]);
    const [signups, stretch, reached] = rows();
    expect(stretch!.textContent).toContain("Visitors · All sites · Demo sites");
    expect(stretch!.textContent).toContain("This month");
    expect(stretch!.textContent).toContain("370 of 1,000");
    expect(stretch!.textContent).toContain("630 to go");
    expect(signups!.textContent).toContain(t.status.noData);
    expect(reached!.textContent).toContain(t.status.reached);
    expect(reached!.textContent).toContain("1 dashboard");
    // The row opens its goal's flyout, the list's query kept.
    const link = stretch!.querySelector<HTMLAnchorElement>(
      '[data-slot="data-table-link"]',
    );
    expect(link?.getAttribute("href")).toBe(
      `/workspaces/w1/goals?goal=${running.id}`,
    );
    // Tiles count the same goals the table shows.
    const tiles = [
      ...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
    ].map((tile) => tile.textContent);
    expect(tiles).toEqual([
      `All3${t.tileDescriptions.all}`,
      `Reached1${t.tileDescriptions.reached}`,
      `In progress1${t.tileDescriptions.running}`,
      `No data1${t.tileDescriptions.nodata}`,
    ]);
  });

  it("the tiles count the whole list whatever the search; the toolbar says what it leaves", async () => {
    await mount(GOALS, OWNER, "?q=stretch");
    expect(names()).toEqual(["Visitor stretch"]);
    const tiles = [
      ...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
    ].map((tile) => tile.textContent);
    expect(tiles).toEqual([
      `All3${t.tileDescriptions.all}`,
      `Reached1${t.tileDescriptions.reached}`,
      `In progress1${t.tileDescriptions.running}`,
      `No data1${t.tileDescriptions.nodata}`,
    ]);
    expect(
      document.querySelector('[role="search"]')?.parentElement?.textContent,
    ).toContain("1 of 3");
  });

  it("a progress of 1.4 renders a full bar and “140%”", async () => {
    await mount([over]);
    const bar = rows()[0]!.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("100");
    expect(bar.getAttribute("aria-valuetext")).toBe("140%");
    expect(bar.getAttribute("aria-label")).toBe("Progress of Visitors");
    expect(rows()[0]!.textContent).toContain("140%");
  });

  it("no data renders the unknown bar", async () => {
    await mount([noData]);
    const bar = rows()[0]!.querySelector('[role="progressbar"]')!;
    expect(bar.hasAttribute("aria-valuenow")).toBe(false);
    // The target alone: "No data" is the chip's.
    expect(rows()[0]!.textContent).toContain("Target 1,000");
    expect(rows()[0]!.textContent).not.toContain("—");
  });

  it("is empty with New goal, and filtered-empty with Clear filters", async () => {
    await mount([]);
    expect(document.body.textContent).toContain(t.emptyTitle);
    expect(document.querySelector("button[aria-pressed]")).toBeNull();
    expect(document.querySelector('[role="search"]')).toBeNull();
    await unmount!();
    unmount = null;

    await mount(GOALS, OWNER, "?show=reached&q=signups");
    expect(rows()).toHaveLength(0);
    expect(document.body.textContent).toContain(t.filteredTitle);
    await act(async () => {
      button(t.clearFilters)!.click();
    });
    expect(names()).toEqual(["Signups", "Visitor stretch", "Visitors"]);
    expect(window.location.search).toBe("");
  });

  it("a viewer's New goal is disabled with the reason, and rows have no menu", async () => {
    await mount(GOALS, VIEWER);
    const newGoal = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot="page-header"] button',
      ),
    ].find((candidate) => candidate.textContent?.includes(t.newGoal))!;
    expect(newGoal.getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain(VIEWER.createReason);
    expect(
      table().querySelector(
        `[aria-label="${t.menuLabel.replace("{name}", "Visitors")}"]`,
      ),
    ).toBeNull();
    expect(table().querySelector('[data-slot="data-table-menu"]')).toBeNull();
    // A row still opens its goal (read-only).
    expect(
      rows()[0]!.querySelector('[data-slot="data-table-link"]'),
    ).not.toBeNull();
  });

  it("an editor's row menu has Edit, and Delete disabled with the reason", async () => {
    await mount(GOALS, {
      ...OWNER,
      remove: false,
      removeReason: t.cannotDelete,
    });
    const menuButton = table().querySelector<HTMLElement>(
      `[aria-label="Actions for Visitors"]`,
    );
    expect(menuButton).not.toBeNull();
    await act(async () => {
      menuButton!.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true }),
      );
      menuButton!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const items = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    expect(items.map((item) => item.textContent)).toEqual([t.edit, t.delete]);
    expect(items[1]!.getAttribute("aria-disabled")).toBe("true");
  });

  it("the skeleton keeps the table's shape", async () => {
    ({ unmount } = await mountI18n(<GoalsListSkeleton />));
    expect(document.querySelector("table")?.getAttribute("aria-busy")).toBe(
      "true",
    );
  });

  it("names a goal's filters in its line, and tells a viewer with no goals why", async () => {
    await mount([
      goal(
        "Visitors DE",
        { value: 10, progress: 0.01 },
        {
          dimensions: { country: "DE", resource: "site-1" },
          resourceName: "example.test",
        },
      ),
    ]);
    expect(rows()[0]!.textContent).toContain(
      "Visitors · example.test · Country: Germany · Demo sites",
    );
    await unmount!();
    unmount = null;
    await mount([], VIEWER);
    expect(document.body.textContent).toContain(t.emptyReadOnly);
    expect(document.body.textContent).not.toContain(t.emptyDescription);
  });
});

describe("focus after a delete", () => {
  let setGoals: (goals: Goal[]) => void = () => {};
  function Harness({ initial }: { initial: Goal[] }) {
    const [goals, set] = useState(initial);
    setGoals = set;
    return (
      <GoalsList
        workspaceId={WORKSPACE}
        goals={goals}
        metrics={[visitors]}
        timeZone="UTC"
        currency={{ displayCurrency: null, convertible: [] }}
        can={OWNER}
      />
    );
  }
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  const linkOf = (goal: Goal) =>
    [...table().querySelectorAll<HTMLAnchorElement>("a[href]")].find(
      (anchor) =>
        !anchor.hasAttribute("aria-hidden") &&
        anchor.getAttribute("href")!.includes(goal.id),
    )!;
  async function deleteFromMenu(goal: Goal) {
    const menu = table().querySelector<HTMLElement>(
      `[aria-label="Actions for ${goal.name}"]`,
    )!;
    await act(async () => {
      menu.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      menu.click();
    });
    await settle();
    const item = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((candidate) => candidate.textContent === t.delete)!;
    await act(async () => item.click());
    await settle();
    const confirm = [
      ...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button'),
    ].find((button) => button.textContent === t.deleteConfirm)!;
    await act(async () => confirm.click());
    await settle();
  }
  async function start(goals: Goal[]) {
    deleteGoal.mockReset();
    deleteGoal.mockResolvedValue({ dashboards: [] });
    window.history.replaceState(null, "", "/workspaces/w1/goals");
    ({ unmount } = await mountI18n(<Harness initial={goals} />));
  }

  it("goes to the next row, the previous for the last, New goal when none is left", async () => {
    await start(GOALS);
    // Signups, Visitor stretch, Visitors: delete the middle one.
    await deleteFromMenu(running);
    expect(deleteGoal).toHaveBeenCalledWith(WORKSPACE, running.id);
    await act(async () => setGoals([noData, over]));
    await settle();
    expect(document.activeElement).toBe(linkOf(over));

    await deleteFromMenu(over);
    await act(async () => setGoals([noData]));
    await settle();
    expect(document.activeElement).toBe(linkOf(noData));

    await deleteFromMenu(noData);
    await act(async () => setGoals([]));
    await settle();
    expect(document.activeElement?.textContent).toContain(t.newGoal);
    expect(document.activeElement?.hasAttribute("data-goals-new")).toBe(true);
  });

  it("stays put when the row is still there after the refresh, or the reader moved on", async () => {
    await start(GOALS);
    await deleteFromMenu(running);
    // A refresh that does not have the delete yet: no move, and none later.
    await act(async () => setGoals([...GOALS]));
    await settle();
    const before = document.activeElement;
    await act(async () => setGoals([noData, over]));
    await settle();
    expect(document.activeElement).not.toBe(linkOf(over));
    expect(
      document.activeElement === before ||
        document.activeElement === document.body,
    ).toBe(true);

    await deleteFromMenu(noData);
    // The reader went to the search meanwhile.
    const search = document.querySelector<HTMLInputElement>(
      'input[type="search"]',
    )!;
    await act(async () => search.focus());
    await act(async () => setGoals([over]));
    await settle();
    expect(document.activeElement).toBe(search);
  });
});
