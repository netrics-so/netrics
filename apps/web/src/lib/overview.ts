import type { Device } from "@netrics/contracts";

import { overviewHref } from "./admin-links";
import { addSourceHref, newDashboardHref, pairHref } from "./build-links";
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

/** The connector that generates demo data (apps/server onboarding.ts). */
export const DEMO_CONNECTOR_ID = "demo";

/**
 * How many of them are real sources: every connector but the demo's
 * (demo data does not finish "Get started"'s step 1). The one rule for
 * "a real source"; hasRealSource is its yes or no.
 */
export function realSourceCount(
  connections: readonly { connectorId: string }[],
): number {
  return connections.filter((c) => c.connectorId !== DEMO_CONNECTOR_ID).length;
}

/** A source that is not the demo connector's. */
export function hasRealSource(
  connections: readonly { connectorId: string }[],
): boolean {
  return realSourceCount(connections) > 0;
}

/** The demo connector's source (demo data) is among them. */
export function hasDemoSource(
  connections: readonly { connectorId: string }[],
): boolean {
  return connections.some((c) => c.connectorId === DEMO_CONNECTOR_ID);
}

/** One step of "Get started" (spec "The first run, as one path"). */
export type StartStep = {
  id: "source" | "dashboard" | "screen";
  done: boolean;
  /** The first step that is not done and that the role may take. */
  next: boolean;
  href: string;
  disabledReason: string | null;
  /** "demo": step 1 is open, but the workspace has demo data. */
  chip: "demo" | null;
};

const PERMISSION = {
  source: "addSource",
  dashboard: "createDashboard",
  screen: "pair",
} as const satisfies Record<StartStep["id"], string>;

/**
 * Connect a source, create a dashboard, pair a screen: each done once the
 * project has one, from the counts the page has (nothing about progress
 * is stored, so every member and every browser sees the same). Demo data
 * does not finish step 1: only a real source does; with demo data alone
 * the step stays open and carries the chip "demo". The sample dashboard
 * does count for step 2. Each step has the reason for a role that may
 * not take it (shown inside its card, which then is no link); `next`
 * marks the first step left that the role may take, so one card leads.
 */
export function getStartedSteps(input: {
  realSources: number;
  demoSource: boolean;
  dashboards: number;
  screens: number;
  can: { addSource: boolean; createDashboard: boolean; pair: boolean };
  hrefs: Record<StartStep["id"], string>;
  reasons: Record<StartStep["id"], string>;
}): StartStep[] {
  const counts: Record<StartStep["id"], number> = {
    source: input.realSources,
    dashboard: input.dashboards,
    screen: input.screens,
  };
  let led = false;
  return (["source", "dashboard", "screen"] as const).map((id) => {
    const done = counts[id] > 0;
    const disabledReason = input.can[PERMISSION[id]] ? null : input.reasons[id];
    const next = !led && !done && disabledReason === null;
    if (next) led = true;
    return {
      id,
      done,
      next,
      href: input.hrefs[id],
      disabledReason,
      chip: id === "source" && !done && input.demoSource ? "demo" : null,
    };
  });
}

/**
 * Where each step leads: Add source; the New dashboard flyout on "One
 * slide per connected source" once a real source exists (the shortest
 * way to a dashboard with numbers), blank before; the pair flyout with
 * the newest dashboard chosen.
 */
export function startHrefs(
  workspaceId: string,
  input: { realSources: number; newestDashboardId: string | null },
): Record<StartStep["id"], string> {
  return {
    source: addSourceHref(workspaceId),
    dashboard: newDashboardHref(
      workspaceId,
      input.realSources > 0 ? "overview" : "blank",
    ),
    screen: pairHref(
      workspaceId,
      input.newestDashboardId === null
        ? {}
        : { dashboardId: input.newestDashboardId },
    ),
  };
}

/**
 * Where "Get started" goes on the Overview: "alone" in place of the
 * recent dashboards and the screens while the project has no dashboard
 * (stage 3's rule; Hide does not apply, there is nothing else to show);
 * "above" the link cards while one of its steps is open and this browser
 * has not hidden it for the workspace; else nowhere.
 *
 * The first run has an end (owner's ruling, 2026-12-22): once a
 * dashboard in scope is shown on a paired screen (`onScreens`, the
 * dashboards on screens), the card never shows again, whatever happens
 * to the sources afterwards. An established Overview stays as it was.
 */
export function showGetStarted(input: {
  steps: readonly StartStep[];
  dashboards: number;
  hidden: boolean;
  /** The dashboards in scope that a paired screen shows. */
  onScreens: number;
}): "alone" | "above" | "none" {
  if (input.dashboards === 0) return "alone";
  if (input.onScreens > 0) return "none";
  if (!input.hidden && input.steps.some((step) => !step.done)) return "above";
  return "none";
}

/**
 * "Explore with demo data" (the old welcome page's "Skip, use demo
 * data"): while the workspace (not only the active project: the server
 * adds the demo unassigned) has no demo data and the role may add
 * sources and create dashboards, as `POST …/demo` asks.
 */
export function canExploreDemo(input: {
  demoSource: boolean;
  can: { addSource: boolean; createDashboard: boolean };
}): boolean {
  return !input.demoSource && input.can.addSource && input.can.createDashboard;
}

/**
 * Where an old `…/welcome` link lands (it keeps answering): the pair
 * flyout for `?step=screen` when the role may pair screens, the Overview
 * for everything else.
 */
export function welcomeRedirect(input: {
  workspaceId: string;
  step: string | string[] | undefined;
  canPair: boolean;
}): string {
  return input.step === "screen" && input.canPair
    ? pairHref(input.workspaceId)
    : overviewHref(input.workspaceId);
}
