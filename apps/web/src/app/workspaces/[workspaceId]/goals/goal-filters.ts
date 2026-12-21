import type { Goal } from "@netrics/contracts";
import { goalReached } from "@netrics/domain";

import { searchKey } from "@/components/page/search-key";

/*
 * The Goals list's filters (spec "Goals"): one filter tile at a time (All,
 * Reached, In progress, No data) and a search by name, both in the URL
 * (`?show=&q=`, defaults left out). The list is whole on the client; the
 * tiles count the whole list whatever the search, and a pressed tile's
 * figure is the table's total while nothing is searched.
 */

/** A filter tile. */
export type GoalShow = "all" | "reached" | "running" | "nodata";

/** Where a goal stands in its current period. */
export type GoalState = "reached" | "running" | "nodata" | "unavailable";

/** The tiles after All, in their order. */
export const GOAL_SHOWS = ["reached", "running", "nodata"] as const;

/** The longest search kept from the URL. */
const MAX_SEARCH = 200;

/**
 * Reached at or above its target; running with a value below it; no data
 * without a value in this period; unavailable when the metric could not
 * be read at all (the goal itself is fine).
 */
export function goalState(goal: Goal): GoalState {
  const current = goal.current;
  if (current === null) return "unavailable";
  if (current.value === null || current.progress === null) return "nodata";
  return goalReached(current.progress) ? "reached" : "running";
}

/** Whether a goal is under a tile: No data holds the unavailable ones too. */
function shows(goal: Goal, show: GoalShow): boolean {
  if (show === "all") return true;
  const state = goalState(goal);
  return show === "nodata"
    ? state === "nodata" || state === "unavailable"
    : state === show;
}

const single = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

/** The tile and search of the page's query; anything else is the default. */
export function parseGoalQuery(
  query: Record<string, string | string[] | undefined>,
): { show: GoalShow; q: string } {
  const show = single(query.show);
  return {
    show: (GOAL_SHOWS as readonly string[]).includes(show ?? "")
      ? (show as GoalShow)
      : "all",
    q: (single(query.q) ?? "").slice(0, MAX_SEARCH),
  };
}

/** The query parameters of a tile and search; defaults left out (null). */
export function goalQueryParams({ show, q }: { show: GoalShow; q: string }): {
  show: string | null;
  q: string | null;
} {
  return { show: show === "all" ? null : show, q: q === "" ? null : q };
}

/** The goals under a tile whose name holds the search (searchKey). */
export function filterGoals<T extends Goal>(
  goals: readonly T[],
  show: GoalShow,
  q: string,
): T[] {
  const needle = searchKey(q);
  return goals.filter(
    (goal) =>
      shows(goal, show) &&
      (needle === "" || searchKey(goal.name).includes(needle)),
  );
}

/**
 * Each tile's figure: the whole list, whatever the search (the Build
 * area's rule, as Dashboards and Screens); the toolbar's count says what
 * the search leaves.
 */
export function goalCounts(goals: readonly Goal[]): Record<GoalShow, number> {
  const counts: Record<GoalShow, number> = {
    all: goals.length,
    reached: 0,
    running: 0,
    nodata: 0,
  };
  for (const goal of goals)
    for (const show of GOAL_SHOWS) if (shows(goal, show)) counts[show] += 1;
  return counts;
}
