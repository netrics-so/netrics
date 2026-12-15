import { describe, expect, it } from "vitest";

import type { Goal } from "@netrics/contracts";

import {
  filterGoals,
  goalCounts,
  goalQueryParams,
  goalState,
  parseGoalQuery,
} from "./goal-filters";

function goal(
  name: string,
  current: { value: number | null; progress: number | null } | null,
): Goal {
  return {
    id: `00000000-0000-4000-8000-${String(name.length).padStart(12, "0")}`,
    name,
    connectionId: "00000000-0000-4000-8000-000000000002",
    metricKey: "demo.visitors",
    aggregation: "last",
    period: "this_month",
    dimensions: {},
    displayCurrency: null,
    target: 1000,
    version: 1,
    resourceName: null,
    allResourcesName: null,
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
  };
}

const reached = goal("Visitors", { value: 1200, progress: 1.2 });
const running = goal("Visitor stretch", { value: 370, progress: 0.37 });
const noData = goal("Signups", { value: null, progress: null });
const unavailable = goal("Ad spend", null);
const ALL = [reached, running, noData, unavailable];

describe("goal states", () => {
  it("tells reached, in progress, no data and unavailable apart", () => {
    expect(goalState(reached)).toBe("reached");
    expect(goalState(goal("Exactly", { value: 1000, progress: 1 }))).toBe(
      "reached",
    );
    expect(goalState(running)).toBe("running");
    expect(goalState(goal("Zero", { value: 0, progress: 0 }))).toBe("running");
    expect(goalState(noData)).toBe("nodata");
    expect(goalState(goal("Half", { value: 10, progress: null }))).toBe(
      "nodata",
    );
    expect(goalState(unavailable)).toBe("unavailable");
  });

  it("filters by tile and name; No data holds the unavailable ones too", () => {
    const names = (show: Parameters<typeof filterGoals>[1], q = "") =>
      filterGoals(ALL, show, q).map((g) => g.name);
    expect(names("all")).toEqual(ALL.map((g) => g.name));
    expect(names("reached")).toEqual(["Visitors"]);
    expect(names("running")).toEqual(["Visitor stretch"]);
    expect(names("nodata")).toEqual(["Signups", "Ad spend"]);
    expect(names("all", "visitor")).toEqual(["Visitors", "Visitor stretch"]);
    expect(names("all", "  VISITOR  ")).toEqual([
      "Visitors",
      "Visitor stretch",
    ]);
    expect(names("reached", "stretch")).toEqual([]);
    expect(goalCounts(ALL, "")).toEqual({
      all: 4,
      reached: 1,
      running: 1,
      nodata: 2,
    });
    expect(goalCounts(ALL, "visitor")).toEqual({
      all: 2,
      reached: 1,
      running: 1,
      nodata: 0,
    });
  });
});

describe("the goals query", () => {
  it("reads the tile and the search; anything else is the default", () => {
    expect(parseGoalQuery({})).toEqual({ show: "all", q: "" });
    expect(parseGoalQuery({ show: "reached", q: "visitors" })).toEqual({
      show: "reached",
      q: "visitors",
    });
    for (const show of ["nope", "", "all", "REACHED", "unavailable"])
      expect(parseGoalQuery({ show }).show).toBe("all");
    expect(parseGoalQuery({ show: ["reached", "running"] }).show).toBe("all");
    expect(parseGoalQuery({ q: ["a", "b"] }).q).toBe("");
    expect(parseGoalQuery({ q: "x".repeat(500) }).q).toHaveLength(200);
  });

  it("leaves the defaults out of the URL", () => {
    expect(goalQueryParams({ show: "all", q: "" })).toEqual({
      show: null,
      q: null,
    });
    expect(goalQueryParams({ show: "nodata", q: "sign" })).toEqual({
      show: "nodata",
      q: "sign",
    });
  });
});
