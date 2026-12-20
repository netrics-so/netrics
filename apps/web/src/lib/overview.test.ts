import { describe, expect, it } from "vitest";

import {
  getStartedSteps,
  OVERVIEW_SCREENS,
  overviewScreens,
  projectScreens,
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

  it("getStartedSteps marks done from the counts and gives the reason for a role that may not", () => {
    expect(
      getStartedSteps({
        sources: 2,
        dashboards: 0,
        screens: 0,
        can: { addSource: true, createDashboard: true, pair: false },
        hrefs,
        reasons,
      }),
    ).toEqual([
      { id: "source", done: true, href: hrefs.source, disabledReason: null },
      {
        id: "dashboard",
        done: false,
        href: hrefs.dashboard,
        disabledReason: null,
      },
      {
        id: "screen",
        done: false,
        href: hrefs.screen,
        disabledReason: reasons.screen,
      },
    ]);
  });

  it("a viewer gets every step with its reason, done or not", () => {
    const steps = getStartedSteps({
      sources: 1,
      dashboards: 0,
      screens: 3,
      can: { addSource: false, createDashboard: false, pair: false },
      hrefs,
      reasons,
    });
    expect(
      steps.map((step) => [step.id, step.done, step.disabledReason]),
    ).toEqual([
      ["source", true, reasons.source],
      ["dashboard", false, reasons.dashboard],
      ["screen", true, reasons.screen],
    ]);
  });

  it("a brand-new workspace: nothing done, every step open, in the order source, dashboard, screen", () => {
    const steps = getStartedSteps({
      sources: 0,
      dashboards: 0,
      screens: 0,
      can: all,
      hrefs,
      reasons,
    });
    expect(steps.map((step) => step.id)).toEqual([
      "source",
      "dashboard",
      "screen",
    ]);
    expect(
      steps.every((step) => !step.done && step.disabledReason === null),
    ).toBe(true);
  });
});
