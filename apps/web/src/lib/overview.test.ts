import { describe, expect, it } from "vitest";

import {
  canExploreDemo,
  DEMO_CONNECTOR_ID,
  getStartedSteps,
  hasDemoSource,
  hasRealSource,
  realSourceCount,
  OVERVIEW_SCREENS,
  overviewScreens,
  projectScreens,
  showGetStarted,
  startHrefs,
  welcomeRedirect,
  type StartStep,
} from "./overview";

/** A screen as listDevices answers it, as far as the Overview reads it. */
const screen = (
  id: string,
  dashboardId: string | null,
  revokedAt: string | null = null,
) => ({ id, dashboardId, revokedAt });

describe("projectScreens", () => {
  const mine = screen("mine", "d-1");
  const other = screen("other", "d-other");
  const nothing = screen("nothing", null);
  const ours = new Set(["d-1", "d-2"]);

  it("with a project, a screen showing another project's dashboard and a screen showing nothing are left out; without a project both are in", () => {
    expect(projectScreens([mine, other, nothing], ours, true)).toEqual([mine]);
    expect(projectScreens([mine, other, nothing], ours, false)).toEqual([
      mine,
      other,
      nothing,
    ]);
  });

  it("revoked screens are never in", () => {
    const revoked = screen("revoked", "d-1", "2026-12-01T00:00:00.000Z");
    const revokedOther = screen("gone", null, "2026-12-01T00:00:00.000Z");
    expect(projectScreens([revoked, mine], ours, true)).toEqual([mine]);
    expect(projectScreens([revoked, revokedOther, mine], ours, false)).toEqual([
      mine,
    ]);
  });

  it("a project without dashboards has no screens", () => {
    expect(projectScreens([mine, nothing], new Set(), true)).toEqual([]);
  });
});

describe("overviewScreens", () => {
  const row = (name: string, state: "online" | "offline" | "away") => ({
    name,
    state,
  });

  it("puts what is wrong first, then what is showing, then handhelds not open now, each by name", () => {
    const rows = [
      row("Lobby TV", "online"),
      row("Sales iPad", "away"),
      row("Wall 10", "offline"),
      row("Entrance", "online"),
      row("Wall 9", "offline"),
    ];
    expect(overviewScreens(rows, "en").map((r) => r.name)).toEqual([
      "Wall 9",
      "Wall 10",
      "Entrance",
      "Lobby TV",
      "Sales iPad",
    ]);
  });

  it(`keeps at most ${OVERVIEW_SCREENS} and leaves the list it was given as it was`, () => {
    const rows = Array.from({ length: 8 }, (_, at) =>
      row(`Screen ${8 - at}`, "online"),
    );
    const before = rows.map((r) => r.name);
    expect(overviewScreens(rows, "en").map((r) => r.name)).toEqual([
      "Screen 1",
      "Screen 2",
      "Screen 3",
      "Screen 4",
      "Screen 5",
    ]);
    expect(rows.map((r) => r.name)).toEqual(before);
  });
});

describe("hasRealSource and hasDemoSource", () => {
  it("the demo connector is demo data, every other connector a real source", () => {
    const demo = { connectorId: DEMO_CONNECTOR_ID };
    const railway = { connectorId: "railway" };
    expect(hasRealSource([])).toBe(false);
    expect(hasRealSource([demo])).toBe(false);
    expect(hasRealSource([demo, railway])).toBe(true);
    expect(hasDemoSource([railway])).toBe(false);
    expect(hasDemoSource([railway, demo])).toBe(true);
    expect(realSourceCount([demo, railway, railway])).toBe(2);
    expect(realSourceCount([demo])).toBe(0);
  });
});

describe("getStartedSteps", () => {
  const hrefs = {
    source: "/w/connections/new",
    dashboard: "/w/dashboards?new=blank",
    screen: "/w/screens?pair=1",
  };
  const reasons = {
    source: "Viewers cannot add sources.",
    dashboard: "Viewers cannot create dashboards.",
    screen: "Your role cannot pair screens.",
  };
  const all = { addSource: true, createDashboard: true, pair: true };
  const steps = (input: Partial<Parameters<typeof getStartedSteps>[0]> = {}) =>
    getStartedSteps({
      realSources: 0,
      demoSource: false,
      dashboards: 0,
      screens: 0,
      can: all,
      hrefs,
      reasons,
      ...input,
    });
  const by = (list: StartStep[], id: StartStep["id"]) =>
    list.find((step) => step.id === id)!;

  it("demo data does not finish step 1 and sets the chip", () => {
    const source = by(steps({ demoSource: true }), "source");
    expect(source.done).toBe(false);
    expect(source.chip).toBe("demo");
    expect(source.next).toBe(true);
  });

  it("a real source finishes it", () => {
    const source = by(steps({ realSources: 1, demoSource: true }), "source");
    expect(source.done).toBe(true);
    expect(source.chip).toBeNull();
    expect(source.next).toBe(false);
  });

  it("the sample dashboard finishes step 2", () => {
    const list = steps({ demoSource: true, dashboards: 1 });
    expect(by(list, "dashboard").done).toBe(true);
    expect(by(list, "dashboard").chip).toBeNull();
    expect(by(list, "screen").chip).toBeNull();
  });

  it("next is the first open step the role may take", () => {
    // An editor may not pair: with a source and a dashboard, nothing leads.
    const editor = { addSource: true, createDashboard: true, pair: false };
    expect(
      steps({ realSources: 1, dashboards: 1, can: editor }).map((s) => s.next),
    ).toEqual([false, false, false]);
    // A viewer: every step dimmed with its reason, none leads.
    const viewer = steps({
      realSources: 1,
      screens: 3,
      can: { addSource: false, createDashboard: false, pair: false },
    });
    expect(viewer.map((s) => [s.id, s.done, s.next, s.disabledReason])).toEqual(
      [
        ["source", true, false, reasons.source],
        ["dashboard", false, false, reasons.dashboard],
        ["screen", true, false, reasons.screen],
      ],
    );
    // Step 1 open but not the role's: step 2 leads.
    expect(
      steps({ can: { ...all, addSource: false } }).map((s) => s.next),
    ).toEqual([false, true, false]);
    // Exactly one leads, the first open one.
    expect(steps({ dashboards: 2 }).map((s) => s.next)).toEqual([
      true,
      false,
      false,
    ]);
    expect(steps({ realSources: 1, dashboards: 2 }).map((s) => s.next)).toEqual(
      [false, false, true],
    );
  });

  it("a brand-new workspace: nothing done, every step open, in the order source, dashboard, screen, each with its href", () => {
    const list = steps();
    expect(list.map((step) => [step.id, step.href])).toEqual([
      ["source", hrefs.source],
      ["dashboard", hrefs.dashboard],
      ["screen", hrefs.screen],
    ]);
    expect(
      list.every(
        (step) =>
          !step.done && step.disabledReason === null && step.chip === null,
      ),
    ).toBe(true);
  });
});

describe("showGetStarted", () => {
  const open = getStartedSteps({
    realSources: 1,
    demoSource: false,
    dashboards: 1,
    screens: 0,
    can: { addSource: true, createDashboard: true, pair: true },
    hrefs: { source: "/s", dashboard: "/d", screen: "/p" },
    reasons: { source: "", dashboard: "", screen: "" },
  });
  const done = open.map((step) => ({ ...step, done: true, next: false }));

  it("no dashboard: alone, even when hidden or all done", () => {
    expect(
      showGetStarted({
        steps: open,
        dashboards: 0,
        hidden: false,
        onScreens: 0,
      }),
    ).toBe("alone");
    expect(
      showGetStarted({
        steps: open,
        dashboards: 0,
        hidden: true,
        onScreens: 0,
      }),
    ).toBe("alone");
    expect(
      showGetStarted({
        steps: done,
        dashboards: 0,
        hidden: true,
        onScreens: 0,
      }),
    ).toBe("alone");
  });

  it("a dashboard and an open step: above", () => {
    expect(
      showGetStarted({
        steps: open,
        dashboards: 1,
        hidden: false,
        onScreens: 0,
      }),
    ).toBe("above");
  });

  it("hidden: none", () => {
    expect(
      showGetStarted({
        steps: open,
        dashboards: 1,
        hidden: true,
        onScreens: 0,
      }),
    ).toBe("none");
  });

  it("the first run is over once a dashboard in scope is on a screen: none, even with steps open", () => {
    // Dashboards on screens and no source counted (removed later, or a
    // project of text slides): an established Overview stays as it was.
    const noSource = open.map((step) =>
      step.id === "source" ? { ...step, done: false } : step,
    );
    expect(
      showGetStarted({
        steps: noSource,
        dashboards: 4,
        hidden: false,
        onScreens: 3,
      }),
    ).toBe("none");
  });

  it("all done: none", () => {
    expect(
      showGetStarted({
        steps: done,
        dashboards: 3,
        hidden: false,
        onScreens: 0,
      }),
    ).toBe("none");
  });
});

describe("canExploreDemo", () => {
  const can = { addSource: true, createDashboard: true };

  it("offered without demo data to a role that may add sources and create dashboards", () => {
    expect(canExploreDemo({ demoSource: false, can })).toBe(true);
  });

  it("not once the workspace has demo data", () => {
    expect(canExploreDemo({ demoSource: true, can })).toBe(false);
  });

  it("not for a role that may not add sources", () => {
    expect(
      canExploreDemo({ demoSource: false, can: { ...can, addSource: false } }),
    ).toBe(false);
  });

  it("not for a role that may not create dashboards", () => {
    expect(
      canExploreDemo({
        demoSource: false,
        can: { ...can, createDashboard: false },
      }),
    ).toBe(false);
  });
});

describe("startHrefs", () => {
  const W = "11111111-1111-4111-8111-111111111111";

  it("before a real source: Add source, a blank dashboard, the pair flyout", () => {
    expect(startHrefs(W, { realSources: 0, newestDashboardId: null })).toEqual({
      source: `/workspaces/${W}/connections/new`,
      dashboard: `/workspaces/${W}/dashboards?new=blank`,
      screen: `/workspaces/${W}/screens?pair=1`,
    });
  });

  it("after one: one slide per connected source (?new=overview)", () => {
    expect(
      startHrefs(W, { realSources: 2, newestDashboardId: null }).dashboard,
    ).toBe(`/workspaces/${W}/dashboards?new=overview`);
  });

  it("the pair link chooses the newest dashboard", () => {
    expect(
      startHrefs(W, { realSources: 0, newestDashboardId: "d-9" }).screen,
    ).toBe(`/workspaces/${W}/screens?pair=1&dashboard=d-9`);
  });
});

describe("welcomeRedirect", () => {
  const W = "11111111-1111-4111-8111-111111111111";
  const overview = `/workspaces/${W}`;
  const pair = `/workspaces/${W}/screens?pair=1`;

  it("no step: the Overview", () => {
    expect(
      welcomeRedirect({ workspaceId: W, step: undefined, canPair: true }),
    ).toBe(overview);
  });

  it("step=screen with devices:manage: the pair flyout", () => {
    expect(
      welcomeRedirect({ workspaceId: W, step: "screen", canPair: true }),
    ).toBe(pair);
  });

  it("step=screen without devices:manage: the Overview", () => {
    expect(
      welcomeRedirect({ workspaceId: W, step: "screen", canPair: false }),
    ).toBe(overview);
  });

  it("an unknown step: the Overview", () => {
    expect(
      welcomeRedirect({ workspaceId: W, step: "nope", canPair: true }),
    ).toBe(overview);
  });

  it("the step given twice (an array): the Overview", () => {
    expect(
      welcomeRedirect({
        workspaceId: W,
        step: ["screen", "screen"],
        canPair: true,
      }),
    ).toBe(overview);
  });
});
