// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import type { Notice } from "@/lib/notify/notice-queue";
import { studioEn } from "@/messages/studio/en";

import { widgetTargetId } from "../../shared/studio-targets";
import { allByRole, byRole, queryByRole } from "@/test/roles";

import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  type,
  focusOn,
  undoAll,
} from "../test-studio";

/*
 * A metric binding's filter rows: one
 * ordered list that never reorders by itself, a row that keeps its place
 * and the focus when its dimension changes, and the focus moved to the
 * next sensible place on Add and Remove (spec "Consistency rules").
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

// The values of each dimension, as the breakdown would answer.
vi.mock("./use-metric-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-metric-choices")>()),
  useDimensionValues: (_: string, __: unknown, dimension: string) => ({
    values:
      dimension === "territory"
        ? [
            { key: "DE", label: "Germany" },
            { key: "FR", label: "France" },
          ]
        : dimension === "device"
          ? [{ key: "ios", label: "iPhone" }]
          : [{ key: "17", label: "17" }],
    error: null,
    list: { status: "ready", retry: () => undefined },
  }),
}));

const api = vi.hoisted(() => ({ saveDashboard: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));

const notices = vi.hoisted(() => [] as Notice[]);
// One function, as the app's provider gives one.
const notify = vi.hoisted(() => (notice: Notice) => {
  notices.push(notice);
  return { dismiss() {}, update() {} };
});
vi.mock("@/lib/notify/notify-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  notices.length = 0;
  api.saveDashboard.mockReset();
  stubStudioBrowser();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const sessions = {
  connectionId: ID(9),
  connectionName: "Shop",
  key: "sessions",
  name: "Sessions",
  description: "",
  kind: "delta",
  unit: "count",
  granularity: "day",
  dimensions: ["territory", "device", "os"],
  aggregations: ["sum"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;

const widget = (dimensions: Record<string, string> = {}) =>
  ({
    type: "metric",
    id: ID(11),
    x: 0,
    y: 0,
    w: 4,
    h: 3,
    title: null,
    connectionId: ID(9),
    metricKey: "sessions",
    aggregation: "sum",
    period: "last_30_days",
    dimensions,
    displayCurrency: null,
    resourceName: null,
    allResourcesName: null,
    options: { showSparkline: true, showChange: false },
  }) as DashboardWidget;

async function open(dimensions: Record<string, string> = {}) {
  const w = widget(dimensions);
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets: [w] }]),
    testLoad({ metrics: [sessions] }),
  ));
  await settle(20);
  await click(document.getElementById(widgetTargetId(w.id))!);
}

const filters = () => byRole("group", "Filters", inspector());
const dimension = (n: number) =>
  byRole("combobox", `Filter ${n}: dimension`, filters());
const value = (n: number) =>
  byRole("combobox", `Filter ${n}: value`, filters());
const add = () => byRole("button", "Add filter", filters());
const bar = () =>
  document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;

/** Opens a Select or Combobox and clicks the option named `name`. */
async function choose(control: HTMLElement, name: string | RegExp) {
  await click(control);
  const option = allByRole("option", name)[0];
  if (!option) throw new Error(`no option ${name}`);
  await click(option);
  await settle(20);
}

describe("filter rows keep their place and the focus", () => {
  it("Add filter puts the focus on the new row's dimension", async () => {
    await open();
    await click(add());
    expect(document.activeElement).toBe(dimension(1));
    await click(add());
    expect(document.activeElement).toBe(dimension(2));
  });

  it("changing a row's dimension keeps the row, its number and the focus", async () => {
    await open({ territory: "DE" });
    await choose(dimension(1), "Device");
    expect(dimension(1).textContent).toContain("Device");
    expect(document.activeElement).toBe(dimension(1));
    expect(
      queryByRole("combobox", "Filter 2: dimension", filters()),
    ).toBeNull();
  });

  it("Undo of a dimension change brings the filter back in its own row and place", async () => {
    await open({ territory: "DE", device: "ios" });
    // The first row (Territory = Germany) changes to OS, waiting for a value.
    await choose(dimension(1), "Os");
    expect(dimension(1).textContent).toContain("Os");
    await click(byRole("button", "Undo", bar()));
    await settle(20);
    // Territory = Germany is back as Filter 1, no empty row is left, and
    // Device stays second.
    expect(dimension(1).textContent).toContain("Territory");
    expect(value(1).textContent).toContain("Germany");
    expect(dimension(2).textContent).toContain("Device");
    expect(allByRole("button", /^Remove filter/, filters())).toHaveLength(2);
    // Redo takes the change again: the row waits for a value once more.
    await click(byRole("button", "Redo", bar()));
    await settle(20);
    expect(dimension(1).textContent).toContain("Os");
    expect(allByRole("button", /^Remove filter/, filters())).toHaveLength(2);
  });

  it("Undo of a value chosen after a dimension change empties the row, and the next Undo brings the first filter back in it", async () => {
    await open({ territory: "DE", device: "ios" });
    await choose(dimension(1), "Os");
    await choose(value(1), "17");
    await click(byRole("button", "Undo", bar()));
    await settle(20);
    await click(byRole("button", "Undo", bar()));
    await settle(20);
    expect(dimension(1).textContent).toContain("Territory");
    expect(value(1).textContent).toContain("Germany");
    expect(dimension(2).textContent).toContain("Device");
    expect(allByRole("button", /^Remove filter/, filters())).toHaveLength(2);
  });

  it("a new widget's rows keep their order at its first Save, which gives the widget its id", async () => {
    await open({ device: "ios" });
    await click(add());
    await choose(value(2), "Germany");
    expect(dimension(1).textContent).toContain("Device");
    // The server gives the widget it did not know its own id.
    api.saveDashboard.mockImplementation(async () => {
      const saved = {
        ...widget({ device: "ios", territory: "DE" }),
        id: ID(90),
      } as DashboardWidget;
      return {
        dashboard: {
          ...testDashboard([{ id: ID(2), widgets: [saved] }]),
          version: 2,
        },
      };
    });
    await click(byRole("button", "Save", bar()));
    await settle(400);
    expect(api.saveDashboard).toHaveBeenCalledOnce();
    expect(dimension(1).textContent).toContain("Device");
    expect(dimension(2).textContent).toContain("Territory");
  });

  it("a row whose value is chosen stays where it is", async () => {
    await open({ device: "ios" });
    expect(dimension(1).textContent).toContain("Device");
    await click(add());
    expect(dimension(2).textContent).toContain("Territory");
    await choose(value(2), "Germany");
    // Territory comes before Device among the metric's dimensions, but
    // the row the person filled stays second.
    expect(dimension(1).textContent).toContain("Device");
    expect(dimension(2).textContent).toContain("Territory");
    expect(value(2).textContent).toContain("Germany");
  });

  it("Remove moves the focus to the next row, else the previous one, else Add filter", async () => {
    await open({ territory: "DE", device: "ios" });
    await click(add());
    expect(allByRole("button", /^Remove filter/, filters())).toHaveLength(3);
    // The first: the next row (now Filter 1) takes the focus.
    await click(byRole("button", "Remove filter 1", filters()));
    expect(dimension(1).textContent).toContain("Device");
    expect(document.activeElement).toBe(dimension(1));
    // The last: the previous row.
    await click(byRole("button", "Remove filter 2", filters()));
    expect(document.activeElement).toBe(dimension(1));
    // The only one: Add filter.
    await click(byRole("button", "Remove filter 1", filters()));
    expect(
      queryByRole("combobox", "Filter 1: dimension", filters()),
    ).toBeNull();
    expect(document.activeElement).toBe(add());
  });
});

describe("a filter row's removal", () => {
  it("of a row that filters notifies with Undo, which brings the filter back", async () => {
    await open({ territory: "DE" });
    await click(byRole("button", "Remove filter 1", filters()));
    expect(
      queryByRole("combobox", "Filter 1: dimension", filters()),
    ).toBeNull();
    expect(notices.map((notice) => notice.title)).toEqual([
      studioEn.studio.fields.metric.filterRemoved.replace(
        "{dimension}",
        "Territory",
      ),
    ]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
    await act(async () => notices[0]!.action!.onAction());
    await settle(20);
    expect(dimension(1).textContent).toContain("Territory");
    expect(value(1).textContent).toContain("Germany");
  });

  it("of a row without a value says nothing: nothing was removed from the widget", async () => {
    await open();
    await click(add());
    await click(byRole("button", "Remove filter 1", filters()));
    await settle(20);
    expect(notices).toEqual([]);
  });
});

describe("one Undo per action in the metric editor (#1466)", () => {
  const orders = { ...sessions, key: "orders", name: "Orders" };
  async function openWith(dimensions: Record<string, string> = {}) {
    const w = widget(dimensions);
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [w] }]),
      testLoad({ metrics: [sessions, orders] }),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(w.id))!);
  }

  it("a filter value, a row removed, a row added with its value, the period and the metric need five Undos", async () => {
    await openWith({ territory: "DE", device: "ios" });
    await choose(value(1), "France");
    await click(byRole("button", "Remove filter 2", filters()));
    // A row added counts once it filters (its value chosen).
    await click(add());
    await choose(value(2), "iPhone");
    await choose(byRole("combobox", "Period", inspector()), "Last 7 days");
    await choose(byRole("combobox", "Metric", inspector()), /Orders/);
    expect(await undoAll()).toBe(5);
  });

  it("typing in the title joins one step until the field loses the focus", async () => {
    await openWith();
    const title = byRole("textbox", /^Title/, inspector());
    await focusOn(title);
    await type(title, "D");
    await type(title, "Do");
    await type(title, "Dow");
    // Another field takes the focus, then the title again: a new step.
    await focusOn(byRole("combobox", "Period", inspector()));
    await focusOn(title);
    await type(title, "Down");
    expect(await undoAll()).toBe(2);
  });
});

describe("filters a person can count", () => {
  it("the rows are a list: a screen reader says how many and which", async () => {
    await open({ territory: "DE", device: "ios" });
    const list = byRole("list", undefined, filters());
    expect(allByRole("listitem", undefined, list)).toHaveLength(2);
    expect(
      byRole(
        "combobox",
        "Filter 2: dimension",
        allByRole("listitem", undefined, list)[1]!,
      ),
    ).toBeDefined();
  });

  it("a metric that is gone still lists the widget's stored filters, each with Remove and its Undo", async () => {
    const w = widget({ territory: "DE", device: "ios" });
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [w] }]),
      // The metric is no longer among the workspace's metrics.
      testLoad({ metrics: [] }),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(w.id))!);
    const group = filters();
    const items = allByRole("listitem", undefined, group);
    expect(items.map((item) => item.textContent)).toEqual([
      "Territory: DE",
      "Device: ios",
    ]);
    expect(group.textContent).toContain(
      studioEn.studio.fields.metric.filtersKept,
    );
    await click(byRole("button", "Remove filter 1", group));
    expect(
      allByRole("listitem", undefined, filters()).map(
        (item) => item.textContent,
      ),
    ).toEqual(["Device: ios"]);
    expect(notices[0]!.title).toBe("Filter on “Territory” removed.");
    await act(async () => notices[0]!.action!.onAction());
    await settle(20);
    expect(allByRole("listitem", undefined, filters())).toHaveLength(2);
  });

  it("a stored filter's Remove moves the focus to the next row's Remove, else the previous one's, else the field before the filters", async () => {
    const w = widget({ territory: "DE", device: "ios", os: "17" });
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [w] }]),
      testLoad({ metrics: [] }),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(w.id))!);
    const remove = (n: number) =>
      byRole("button", `Remove filter ${n}`, filters());
    // The first of three: the next row (now the first) takes the focus.
    await click(remove(1));
    await settle(20);
    expect(document.activeElement).toBe(remove(1));
    expect(document.activeElement?.closest("li")?.textContent).toContain(
      "Device",
    );
    // The last of two: the previous row's Remove.
    await click(remove(2));
    await settle(20);
    expect(document.activeElement).toBe(remove(1));
    // The only one: the list goes; the focus to the field before it, not
    // the page.
    await click(remove(1));
    await settle(20);
    expect(queryByRole("group", "Filters", inspector())).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(inspector().contains(document.activeElement)).toBe(true);
  });
});
