// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DashboardWidget,
  Goal,
  WorkspaceMetric,
} from "@netrics/contracts";

import type { StudioLoad } from "../../context/studio-load";
import { widgetTargetId } from "../../shared/studio-targets";
import { typeInto } from "@/test/interact";
import { accessibleDescription, allByRole, byRole } from "@/test/roles";
import { isAnyLayerOpen } from "@netrics/ui/lib/layer-stack";

import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  undoAll,
} from "../test-studio";

/*
 * A gauge's fields (spec "Per type", "Layers": Goal; web UI redesign,
 * stage 5), in the real Studio, found by role and name: the Goal
 * combobox with each goal's progress, New goal and Edit goal opening the
 * Goals page's flyout in place, and the binding of a goal made there only
 * while its widget is still a gauge (#1035 item 3).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const createGoal = vi.fn();
const updateGoal = vi.fn();
const saveDashboard = vi.fn();
vi.mock("@/lib/api", async (original) => {
  const api = await original<typeof import("@/lib/api")>();
  return {
    ...api,
    createGoal: (...args: unknown[]) => createGoal(...args) as unknown,
    updateGoal: (...args: unknown[]) => updateGoal(...args) as unknown,
    // The real save unless a test holds its answer.
    saveDashboard: (...args: Parameters<typeof api.saveDashboard>) =>
      saveDashboard.getMockImplementation()
        ? (saveDashboard(...args) as unknown)
        : api.saveDashboard(...args),
  };
});

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  createGoal.mockReset();
  saveDashboard.mockReset();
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

const goalOf = (n: number, name: string, progress: number | null): Goal => ({
  id: ID(n),
  name,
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
  current:
    progress === null
      ? null
      : ({ value: progress * 1000, progress } as unknown as Goal["current"]),
  dashboards: [],
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
});
const monthly = goalOf(60, "Monthly visits", 0.83);
const stretch = goalOf(61, "Stretch", null);

const gauge = (n: number, goal: Goal | null, name = goal?.name ?? "Old") =>
  ({
    type: "gauge",
    id: ID(n),
    x: n === 11 ? 0 : 4,
    y: 0,
    w: 4,
    h: 3,
    title: null,
    goalId: goal?.id ?? null,
    goalName: name,
    filterExclusions: [],
    options: { showTimeLeft: true },
  }) as unknown as DashboardWidget;

const barOf = () =>
  document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;
const panel = () =>
  inspector().querySelector<HTMLElement>(
    '[role="tabpanel"]:not([hidden]):not([data-hidden])',
  )!;
const flyout = () => byRole("dialog", /^(New goal|Monthly visits)$/);

async function open(
  widgets: DashboardWidget[],
  load: Partial<StudioLoad> = {},
  goals: Goal[] | null = [monthly, stretch],
) {
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets }]),
    testLoad({
      metrics: [visits],
      degradable: { projects: [], devices: [], convertible: [], goals },
      ...load,
    } as Partial<StudioLoad>),
  ));
  await settle(20);
  await select(widgets[0]!.id);
}
async function select(widgetId: string) {
  await click(document.getElementById(widgetTargetId(widgetId))!);
}

/**
 * A control behind the open flyout (hidden from the accessibility tree
 * while it is open): the race the test stands for is an edit that lands
 * while the goal is being created, so it is pressed as it is. A browser
 * cannot do this (the layer stack makes everything behind the flyout
 * inert, the Studio's shortcuts rest behind it and a busy flyout does
 * not close), so this stays a unit test: the liveness check guards an
 * Undo or redo, a reload of the draft or a later change that would land
 * the same way, and must not be "fixed" into a journey.
 */
function behind(selector: string, text: string | RegExp): HTMLElement {
  const found = [...inspector().querySelectorAll<HTMLElement>(selector)].filter(
    (element) => {
      const own = element.textContent?.trim() ?? "";
      return typeof text === "string" ? own === text : text.test(own);
    },
  );
  if (found.length !== 1) throw new Error(`${found.length} × ${String(text)}`);
  return found[0]!;
}

/** Escape on the focused element: closes an open list. */
async function escape() {
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await settle(300);
}

/** Ctrl+Z, as the Studio's shortcut hears it, once no list is open. */
async function undo() {
  for (let tries = 0; tries < 3 && isAnyLayerOpen(); tries++) await escape();
  expect(isAnyLayerOpen()).toBe(false);
  await act(async () => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );
  });
  await settle(20);
}

/** New goal → name and target filled → Create; the answer is held. */
async function createHeld(): Promise<(goal: Goal) => Promise<void>> {
  let answer: (value: { goal: Goal }) => void = () => {};
  createGoal.mockReturnValueOnce(
    new Promise<{ goal: Goal }>((resolve) => (answer = resolve)),
  );
  await click(byRole("button", "New goal", panel()));
  await settle(20);
  const dialog = flyout();
  await typeInto(byRole("textbox", "Name", dialog), "Signups");
  await typeInto(byRole("textbox", "Target", dialog), "50");
  await click(byRole("button", "Create goal", dialog));
  expect(createGoal).toHaveBeenCalledTimes(1);
  return async (goal) => {
    await act(async () => {
      answer({ goal });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await settle(20);
  };
}

describe("a gauge's Goal", () => {
  it("lists the goals with their progress, and choosing one binds it", async () => {
    await open([gauge(11, monthly)]);
    const goal = byRole("combobox", "Goal", panel());
    expect(goal.textContent).toContain("Monthly visits");
    await click(goal);
    const options = allByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining("Monthly visits"),
      expect.stringContaining("Stretch"),
    ]);
    expect(options[0]!.textContent).toContain("83");
    await click(options[1]!);
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Stretch",
    );
    expect(document.body.textContent).toContain("Unsaved changes");
  });

  it("New goal is absent without dashboards:create", async () => {
    await open([gauge(11, monthly)], {
      can: { manageDevices: true, createGoals: false, publishData: true },
    } as Partial<StudioLoad>);
    expect(allByRole("button", "New goal", panel())).toHaveLength(0);
    // Edit goal stays: every Studio user may edit goals.
    expect(allByRole("button", "Edit goal", panel())).toHaveLength(1);
  });

  it("Edit goal opens the bound goal in the flyout, without Delete", async () => {
    await open([gauge(11, monthly)]);
    await click(byRole("button", "Edit goal", panel()));
    await settle(20);
    const dialog = byRole("dialog", "Monthly visits");
    expect((byRole("textbox", "Name", dialog) as HTMLInputElement).value).toBe(
      "Monthly visits",
    );
    expect(allByRole("button", "Delete goal", dialog)).toHaveLength(0);
  });

  it("a gauge bound to a deleted goal shows it as unavailable and Save keeps the binding", async () => {
    const gone = goalOf(62, "Old target", 0.5);
    await open([gauge(11, gone)]);
    const goal = byRole("combobox", "Goal", panel());
    expect(goal.textContent).toContain("Old target (not available)");
    expect(goal.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(goal)).toContain("Pick another goal");
    // Nothing to edit: no dead Edit goal.
    expect(allByRole("button", "Edit goal", panel())).toHaveLength(0);
    // Another edit, then Save: the binding goes out as it is.
    const sent: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") sent.push(String(init.body));
        return new Response("{}", { status: 503 });
      }),
    );
    await click(byRole("tab", /^Style/, inspector()));
    await click(byRole("switch", "Show time left", panel()));
    await click(byRole("button", "Save", barOf()));
    await settle(50);
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0]!) as {
      slides: { widgets: { goalId: string | null }[] }[];
    };
    expect(body.slides[0]!.widgets[0]!.goalId).toBe(gone.id);
  });

  it("goals that failed to load: the bound goal's name, and the picker says the error with its named retry", async () => {
    const reads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        reads.push(String(input));
        return new Response("{}", { status: 503 });
      }),
    );
    await open([gauge(11, monthly)], {}, null);
    const goal = byRole("combobox", "Goal", panel());
    expect(goal.textContent).toContain("Monthly visits");
    expect(accessibleDescription(goal)).toContain("could not be loaded");
    expect(allByRole("button", "Edit goal", panel())).toHaveLength(0);
    const before = reads.filter((url) => url.includes("/goals")).length;
    await click(goal);
    await click(byRole("button", "Try again: goals"));
    await settle(20);
    expect(reads.filter((url) => url.includes("/goals")).length).toBe(
      before + 1,
    );
  });
});

describe("a goal made from a gauge (#1035 item 3)", () => {
  it("is added to the list and binds the gauge it was made from", async () => {
    await open([gauge(11, monthly)]);
    const answer = await createHeld();
    // While it is being created, Save waits.
    expect(document.body.textContent).toContain("Checking…");
    await answer(goalOf(63, "Signups", null));
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Signups",
    );
    expect(document.body.textContent).not.toContain("Checking…");
    // Closed after the save: the focus on Edit goal, which the new
    // binding brought.
    await settle(400);
    expect(document.activeElement).toBe(byRole("button", "Edit goal", panel()));
  });

  it("a goal created after its gauge was deleted is added to the list and binds nothing", async () => {
    await open([gauge(11, monthly), gauge(12, monthly)]);
    const answer = await createHeld();
    expect(document.body.textContent).toContain("Checking…");
    // The gauge goes while the goal is created: Save waits no longer.
    await click(behind("button", "Delete widget"));
    const save = byRole("button", "Save", barOf());
    expect(save.getAttribute("aria-disabled")).not.toBe("true");
    expect(accessibleDescription(save)).not.toContain(
      "Waiting for a check to finish.",
    );
    await answer(goalOf(63, "Signups", null));
    // The other gauge lists it; Undo brings the first back as it was.
    await select(ID(12));
    await click(byRole("combobox", "Goal", panel()));
    expect(
      allByRole("option").some((option) =>
        option.textContent?.includes("Signups"),
      ),
    ).toBe(true);
    await undo();
    await select(ID(11));
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Monthly visits",
    );
  });

  it("a goal created during a save cannot meet the server's new widget ids: Save waits for the goal, and a running save makes the inspector inert", async () => {
    // A save gives a widget the server did not know a new id, so a goal
    // answered after the save went out would look for a gauge that is
    // gone. Neither order can happen: the goal's creation is a pending
    // edit that holds Save up, and while a save runs New goal cannot be
    // pressed.
    await open([gauge(11, monthly)]);
    await click(byRole("combobox", "Goal", panel()));
    await click(allByRole("option")[1]!);
    const answer = await createHeld();
    let sent: { slides: { widgets: { id?: string; goalId?: string }[] }[] } = {
      slides: [],
    };
    let respond: () => void = () => {};
    saveDashboard.mockImplementation(async (...args: unknown[]) => {
      sent = args[2] as typeof sent;
      const board = testDashboard([
        {
          id: ID(2),
          widgets: [
            {
              ...gauge(11, monthly),
              // The id the server gives a widget it did not know.
              id: ID(90),
              goalId: ID(63),
              goalName: "Signups",
            } as DashboardWidget,
          ],
        },
      ]);
      await new Promise<void>((resolve) => (respond = resolve));
      return { dashboard: { ...board, version: 2 } };
    });
    const save = () =>
      [...barOf().querySelectorAll<HTMLElement>("button")].find(
        (button) => button.textContent?.trim() === "Save",
      )!;
    // Save, pressed while the goal is being created, sends nothing.
    expect(save().getAttribute("aria-disabled")).toBe("true");
    await click(save());
    await settle(20);
    expect(saveDashboard).not.toHaveBeenCalled();
    await answer(goalOf(63, "Signups", null));
    await settle(400);
    // Once the goal is bound, the save carries it.
    await click(save());
    await settle(20);
    expect(saveDashboard).toHaveBeenCalledTimes(1);
    expect(sent.slides[0]!.widgets[0]!.goalId).toBe(ID(63));
    // While the save runs, the inspector (New goal with it) is inert.
    expect(inspector().closest("[inert]")).not.toBeNull();
    await act(async () => {
      respond();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await settle(400);
    expect(inspector().closest("[inert]")).toBeNull();
    await select(ID(90));
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Signups",
    );
  });

  it("a goal created after the widget changed type binds nothing", async () => {
    await open([gauge(11, monthly)]);
    const answer = await createHeld();
    const typeLabel = behind("label", "Type");
    await click(document.getElementById(typeLabel.getAttribute("for")!)!);
    await click(
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (option) => option.textContent?.startsWith("Text"),
      )!,
    );
    await settle(20);
    await answer(goalOf(63, "Signups", null));
    // Back to the gauge: still on its own goal, and the text was never
    // given one (one Undo step: the type change).
    await undo();
    await select(ID(11));
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Monthly visits",
    );
  });
});

describe("a gauge's Style", () => {
  it("Show time left is a switch", async () => {
    await open([gauge(11, monthly)]);
    await click(byRole("tab", /^Style/, inspector()));
    const toggle = byRole("switch", "Show time left", panel());
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    await click(toggle);
    expect(
      byRole("switch", "Show time left", panel()).getAttribute("aria-checked"),
    ).toBe("false");
  });
});

describe("the goal flyout gives the focus back", () => {
  it("New goal opened by a click that does not focus it (Safari, Firefox on macOS): Escape returns the focus to New goal", async () => {
    await open([gauge(11, monthly)]);
    const newGoal = byRole("button", "New goal", panel());
    (document.activeElement as HTMLElement | null)?.blur();
    await act(async () => {
      newGoal.click();
    });
    await settle(50);
    const dialog = flyout();
    expect(document.activeElement).not.toBe(newGoal);
    await act(async () => {
      (document.activeElement ?? dialog).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle(400);
    expect(allByRole("dialog", /^New goal$/)).toHaveLength(0);
    expect(document.activeElement).toBe(byRole("button", "New goal", panel()));
  });

  it("Edit goal likewise: Cancel returns the focus to Edit goal", async () => {
    await open([gauge(11, monthly)]);
    const edit = byRole("button", "Edit goal", panel());
    (document.activeElement as HTMLElement | null)?.blur();
    await act(async () => {
      edit.click();
    });
    await settle(50);
    await click(byRole("button", "Cancel", byRole("dialog", "Monthly visits")));
    await settle(400);
    expect(document.activeElement).toBe(byRole("button", "Edit goal", panel()));
  });

  it("Edit goal → Save: the focus is back on Edit goal", async () => {
    await open([gauge(11, monthly)]);
    updateGoal.mockResolvedValueOnce({
      goal: { ...monthly, name: "Monthly visits 2", version: 2 },
    });
    const edit = byRole("button", "Edit goal", panel());
    (document.activeElement as HTMLElement | null)?.blur();
    await act(async () => {
      edit.click();
    });
    await settle(50);
    const dialog = byRole("dialog", "Monthly visits");
    await typeInto(byRole("textbox", "Name", dialog), "Monthly visits 2");
    await click(byRole("button", "Save goal", dialog));
    await settle(400);
    expect(updateGoal).toHaveBeenCalledTimes(1);
    expect(allByRole("dialog", /^Monthly visits/)).toHaveLength(0);
    expect(document.activeElement).toBe(byRole("button", "Edit goal", panel()));
    // The list has the new name; the gauge stays bound to the goal.
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Monthly visits 2",
    );
  });

  it("a failed goal save leaves the Studio's Save free", async () => {
    await open([gauge(11, monthly)]);
    createGoal.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await click(byRole("button", "New goal", panel()));
    await settle(20);
    const dialog = flyout();
    await typeInto(byRole("textbox", "Name", dialog), "Signups");
    await typeInto(byRole("textbox", "Target", dialog), "50");
    await click(byRole("button", "Create goal", dialog));
    await settle(20);
    expect(document.body.textContent).not.toContain("Checking…");
    // The flyout stays with its failure; the gauge keeps its goal.
    expect(flyout().querySelector('[role="alert"]')).not.toBeNull();
    // Cancel asks first (typed input): Discard, and the focus is back on
    // New goal.
    await click(byRole("button", "Cancel", flyout()));
    await click(
      byRole(
        "button",
        "Discard",
        byRole("alertdialog", "Discard your changes?"),
      ),
    );
    await settle(400);
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Monthly visits",
    );
    expect(document.activeElement).toBe(byRole("button", "New goal", panel()));
  });
});

describe("one Undo per action in the gauge editor (#1466)", () => {
  it("a goal picked and Show time left switched twice need three Undos; Ctrl+Z takes back the last only", async () => {
    await open([gauge(11, monthly)]);
    await click(byRole("combobox", "Goal", panel()));
    await click(allByRole("option")[1]!);
    await click(byRole("tab", /^Style/, inspector()));
    const toggle = () => byRole("switch", "Show time left", panel());
    await click(toggle());
    await click(toggle());
    await undo();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    await click(byRole("tab", /^Data/, inspector()));
    expect(byRole("combobox", "Goal", panel()).textContent).toContain(
      "Stretch",
    );
    expect(await undoAll()).toBe(2);
  });
});
