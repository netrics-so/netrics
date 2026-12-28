import type {
  DashboardResponse,
  WorkspaceListResponse,
} from "@netrics/contracts";
import { can } from "@netrics/domain";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import {
  getCurrencyConversion,
  getDashboard,
  getWorkspace,
  listConnections,
  listConnectors,
  listDevices,
  listGoals,
  listImages,
  listProjects,
  listTemplateInstalls,
  listThemes,
  listWorkspaceMetrics,
  listWorkspaces,
} from "@/lib/api";
import { dashboardHref } from "@/lib/build-links";
import { requireSession } from "@/lib/session";
import { studioViewOnlyPath } from "@/lib/store-updates";

import { STUDIO_UNREAD_DIGEST } from "./unread";

/** The signed-in person's membership of a workspace, as the list gives it. */
export type WorkspaceMembership = WorkspaceListResponse["workspaces"][number];

/*
 * The Studio's two first reads (spec "States", the Studio's half of
 * #1390): `(editor)/layout.tsx` reads them to answer 404 before anything
 * streams, and `(editor)/page.tsx` reads them again for its own work.
 * React's `cache()` makes both one read per request: the page's call
 * reuses the layout's answer. Module-level wrappers, so every caller in a
 * request shares one memo (load.test.ts pins that shape).
 */

/** The membership of `workspaceId`, or null for a non-member. */
export const loadStudioMembership = cache(
  async (workspaceId: string): Promise<WorkspaceMembership | null> => {
    const { forwarded } = await requireSession();
    const { workspaces } = await listWorkspaces(forwarded);
    return workspaces.find((workspace) => workspace.id === workspaceId) ?? null;
  },
);

/** A dashboard id as the API takes it (a UUID); anything else is unknown. */
const DASHBOARD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The dashboard, or null when the API does not know it in this workspace.
 * An id that is not a UUID (typed by hand) is unknown too: the API would
 * refuse it as a bad request, which is not the Studio failing.
 */
export const loadStudioDashboard = cache(
  async (
    workspaceId: string,
    dashboardId: string,
  ): Promise<DashboardResponse | null> => {
    if (!DASHBOARD_ID.test(dashboardId)) return null;
    const { forwarded } = await requireSession();
    return getDashboard(forwarded, workspaceId, dashboardId);
  },
);

/**
 * The membership and the dashboard the Studio opens with, or the answer
 * instead: not found (an unknown dashboard, another workspace's, a
 * non-member: one answer, nothing leaks), the dashboard page for a role
 * without `dashboards:update`, the read-only path of an archived
 * store-template original. A failed read throws an error marked as
 * "unread" (unread.ts), so the error state leads back to Dashboards.
 */
export async function openStudio(
  workspaceId: string,
  dashboardId: string,
): Promise<{ membership: WorkspaceMembership; dashboard: DashboardResponse }> {
  let membership: WorkspaceMembership | null;
  let dashboard: DashboardResponse | null;
  try {
    [membership, dashboard] = await Promise.all([
      loadStudioMembership(workspaceId),
      loadStudioDashboard(workspaceId, dashboardId),
    ]);
  } catch (cause) {
    throw unreadError(cause);
  }
  if (!membership || !dashboard) notFound();
  if (!can(membership.role, "dashboards:update")) {
    // Viewers see the dashboard read-only.
    redirect(dashboardHref(workspaceId, dashboardId));
  }
  // An archived original (11E) is read-only until it is switched back.
  const viewOnly = studioViewOnlyPath(workspaceId, dashboard.dashboard);
  if (viewOnly) redirect(viewOnly);
  return { membership, dashboard };
}

/**
 * `cause`, marked: its digest (what Next hands the error boundary, and the
 * reference it shows) starts with STUDIO_UNREAD_DIGEST and ends with a
 * value of its own, which the server's log of the error shows too. A
 * redirect from the session check passes through unchanged.
 */
function unreadError(cause: unknown): unknown {
  if (
    cause instanceof Error &&
    "digest" in cause &&
    typeof cause.digest === "string"
  )
    return cause;
  const error = new Error("The Studio could not read the dashboard.", {
    cause,
  });
  return Object.assign(error, {
    digest: `${STUDIO_UNREAD_DIGEST}-${Date.now().toString(36)}${Math.random()
      .toString(36)
      .slice(2, 8)}`,
  });
}

/**
 * A reference of its own for one occurrence: ten base-36 characters from
 * the platform's random source. It names nothing of the workspace, the
 * person, the dashboard or the error, so the error state can show it.
 */
function occurrence(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (byte) => (byte % 36).toString(36)).join("");
}

/**
 * `cause` of a failed essential list read, marked: its digest (the
 * reference the error state shows and the server's log of the error
 * prints) is `studio-list-<read>-<occurrence>`, one per failure, so two
 * failures never share a reference (#1463). Not STUDIO_UNREAD_DIGEST: the
 * dashboard was read, so the error state leads back to it. The error keeps
 * its message for the log; one that is not an Error is wrapped. An error
 * Next already marked (a redirect from the session check) passes through.
 */
function listReadError(read: string, cause: unknown): unknown {
  const digest = `studio-list-${read}-${occurrence()}`;
  if (!(cause instanceof Error))
    return Object.assign(
      new Error(`The Studio could not read its ${read}.`, { cause }),
      { digest },
    );
  if ("digest" in cause && typeof cause.digest === "string") return cause;
  return Object.assign(cause, { digest });
}

/**
 * The page's lists (spec "States", "The page's reads"). Essential, because
 * the canvas draws from them or the editor cannot start: the workspace
 * (time zone, display currency), the themes, the metrics, the
 * connections, the images; their failure throws to the error state, each
 * with its own reference (`listReadError`).
 * The dashboards list is not read: Show on screens reads the names it
 * shows itself. Degradable, each null when its read fails: projects,
 * devices (read only with `devices:manage`), the currency conversion
 * options, goals, template installs (no update note) and connectors (no
 * logos).
 */
export async function loadStudioLists(
  forwarded: Headers,
  workspaceId: string,
  canManageDevices: boolean,
) {
  const essential = <T>(read: string, answer: Promise<T>): Promise<T> =>
    answer.catch((cause: unknown) => {
      throw listReadError(read, cause);
    });
  const degraded = <T>(read: Promise<T>): Promise<T | null> =>
    read.catch(() => null);
  const [
    { metrics },
    { connections },
    workspace,
    themes,
    { images },
    projects,
    devices,
    conversion,
    goals,
    storeInstalls,
    connectors,
  ] = await Promise.all([
    essential("metrics", listWorkspaceMetrics(forwarded, workspaceId)),
    essential("connections", listConnections(forwarded, workspaceId)),
    essential("workspace", getWorkspace(forwarded, workspaceId)),
    essential("themes", listThemes(forwarded, workspaceId)),
    essential("images", listImages(forwarded, workspaceId)),
    degraded(listProjects(forwarded, workspaceId)),
    canManageDevices
      ? degraded(listDevices(forwarded, workspaceId))
      : Promise.resolve(null),
    degraded(getCurrencyConversion(forwarded, workspaceId)),
    degraded(listGoals(forwarded, workspaceId)),
    degraded(listTemplateInstalls(forwarded, workspaceId)),
    degraded(listConnectors(forwarded)),
  ]);
  return {
    metrics,
    connections,
    workspace: workspace?.workspace ?? null,
    themes,
    images,
    projects: projects?.projects ?? null,
    devices: devices?.devices ?? null,
    convertible: conversion
      ? conversion.enabled
        ? conversion.currencies
        : []
      : null,
    goals: goals?.goals ?? null,
    storeInstalls,
    connectors: connectors?.connectors ?? [],
  };
}
