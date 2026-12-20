import type { Device } from "@netrics/contracts";

import type { ScreenState } from "./screens";

/*
 * What the Overview (the workspace's first page, spec "Overview") says
 * about the active project, from the lists the page loads. Pure: the
 * page counts with the list pages' own functions (dashboardCounts,
 * screenCounts, sourcesNeedingAttention), so every figure here is the
 * one its link opens; this module only decides which screens are the
 * project's, which of them the page shows, and the "Get started" steps.
 */

/**
 * The project's screens: with a project active (`scoped`), those not
 * revoked that show one of its dashboards (a screen showing nothing, or
 * another project's dashboard, is on the Screens page, not here; Review
 * Focus 3); under "All projects", every screen that is not revoked.
 */
export function projectScreens<
  T extends Pick<Device, "dashboardId" | "revokedAt">,
>(
  devices: readonly T[],
  dashboardIds: ReadonlySet<string>,
  scoped: boolean,
): T[] {
  return devices.filter(
    (device) =>
      device.revokedAt === null &&
      (!scoped ||
        (device.dashboardId !== null && dashboardIds.has(device.dashboardId))),
  );
}

/** How many screens the Overview lists; "All screens" opens the rest. */
export const OVERVIEW_SCREENS = 5;

/**
 * The Overview's order: what needs a person first (offline), then what
 * is showing (online), then iPads and iPhones that are not open now
 * (away: not a problem); by name in the reader's language within each.
 */
const ORDER: Record<Exclude<ScreenState, "revoked">, number> = {
  offline: 0,
  online: 1,
  away: 2,
};

/** The screens the Overview lists, in its order (a new array). */
export function overviewScreens<
  T extends { name: string; state: Exclude<ScreenState, "revoked"> },
>(rows: readonly T[], locale: string): T[] {
  const collator = new Intl.Collator(locale, {
    numeric: true,
    sensitivity: "base",
  });
  return [...rows]
    .sort(
      (a, b) =>
        ORDER[a.state] - ORDER[b.state] || collator.compare(a.name, b.name),
    )
    .slice(0, OVERVIEW_SCREENS);
}

/** One step of "Get started", for a project without dashboards. */
export type StartStep = {
  id: "source" | "dashboard" | "screen";
  done: boolean;
  href: string;
  disabledReason: string | null;
};

const PERMISSION = {
  source: "addSource",
  dashboard: "createDashboard",
  screen: "pair",
} as const satisfies Record<StartStep["id"], string>;

/**
 * Add a source, create a dashboard, pair a screen: each done once the
 * project has one (the counts the page has), each with the reason for a
 * role that may not take it (shown inside its card, which then is no
 * link).
 */
export function getStartedSteps(input: {
  sources: number;
  dashboards: number;
  screens: number;
  can: { addSource: boolean; createDashboard: boolean; pair: boolean };
  hrefs: Record<StartStep["id"], string>;
  reasons: Record<StartStep["id"], string>;
}): StartStep[] {
  const counts: Record<StartStep["id"], number> = {
    source: input.sources,
    dashboard: input.dashboards,
    screen: input.screens,
  };
  return (["source", "dashboard", "screen"] as const).map((id) => ({
    id,
    done: counts[id] > 0,
    href: input.hrefs[id],
    disabledReason: input.can[PERMISSION[id]] ? null : input.reasons[id],
  }));
}
