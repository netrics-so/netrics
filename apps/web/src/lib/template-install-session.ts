"use client";

import {
  dashboardExists,
  readStoreTemplateInstalls,
  type TemplateKind,
} from "@/lib/api";

/*
 * The install a template wizard made in this browser session (the App
 * Portfolio's and the Developer Portfolio's, plan Tasks 22 and 23), kept
 * per workspace and template in sessionStorage: ids and names only. So
 * a reload on Done, a link to any step, or Back from the new dashboard
 * shows Done for it instead of a fresh wizard that would install a second
 * portfolio; "Install another" clears it.
 *
 * It is kept before the install is sent (no dashboard yet), so leaving
 * while it is on its way and coming back sends the same request id again,
 * which the server answers with the same install (or refuses for other
 * choices), never a second one.
 */

/** The install made, as Done shows it. */
export type MadeInstall = {
  requestId: string;
  dashboardId: string;
  /** The dashboard's name, as it was sent. */
  name: string;
  /** What the dashboard shows on its overview only (apps, projects). */
  omitted: string[];
};

/**
 * What the session keeps: the install made, or one sent and not
 * answered yet (`dashboardId` missing).
 */
export type KeptInstall = Omit<MadeInstall, "dashboardId" | "omitted"> &
  Partial<Pick<MadeInstall, "dashboardId" | "omitted">>;

/** The session storage key of a workspace's install of a template. */
export function templateInstallKey(
  template: TemplateKind,
  workspaceId: string,
): string {
  return `netrics.templateInstall.${template}.${workspaceId}`;
}

/** The kept install; null when none, unreadable or storage refused. */
export function readKeptInstall(
  template: TemplateKind,
  workspaceId: string,
): KeptInstall | null {
  try {
    const raw = window.sessionStorage.getItem(
      templateInstallKey(template, workspaceId),
    );
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<MadeInstall> | null;
    if (
      !value ||
      typeof value.requestId !== "string" ||
      typeof value.name !== "string"
    )
      return null;
    return {
      requestId: value.requestId,
      name: value.name,
      ...(typeof value.dashboardId === "string"
        ? { dashboardId: value.dashboardId }
        : {}),
      ...(Array.isArray(value.omitted)
        ? {
            omitted: value.omitted.filter(
              (entry): entry is string => typeof entry === "string",
            ),
          }
        : {}),
    };
  } catch {
    // No storage (private mode, blocked) or not JSON: nothing kept.
    return null;
  }
}

/** Keeps (or with null forgets) the session's install. */
export function writeKeptInstall(
  template: TemplateKind,
  workspaceId: string,
  value: KeptInstall | null,
): void {
  try {
    const key = templateInstallKey(template, workspaceId);
    if (value) window.sessionStorage.setItem(key, JSON.stringify(value));
    else window.sessionStorage.removeItem(key);
  } catch {
    // No storage: Done lasts for this page only.
  }
}

/** What the session's kept install is, checked with the server. */
export type RestoredInstall =
  /** Nothing kept: a fresh wizard. */
  | { kind: "none" }
  /** Made and still there (or the server could not be read): Done. */
  | { kind: "made"; install: MadeInstall }
  /** Made and gone since (the install, or its dashboard): a fresh wizard. */
  | { kind: "gone" }
  /** Sent, not answered, not listed (yet): send its request id again. */
  | { kind: "pending"; requestId: string };

/**
 * Reads the session's kept install and checks it against the installs
 * the server lists and their dashboard (a failed read counts as still
 * there), keeping the record in step: a made one is kept with its
 * dashboard, a gone one forgotten.
 */
export async function restoreKeptInstall(
  template: TemplateKind,
  workspaceId: string,
): Promise<RestoredInstall> {
  const kept = readKeptInstall(template, workspaceId);
  if (!kept) return { kind: "none" };
  const listed = await readStoreTemplateInstalls(workspaceId, template).then(
    ({ installs }) =>
      installs.find((entry) => entry.requestId === kept.requestId) ?? null,
    () => undefined,
  );
  const dashboardId =
    listed === undefined
      ? kept.dashboardId
      : listed?.dashboardIds.find(
          (id) => !kept.dashboardId || id === kept.dashboardId,
        );
  // The install's list keeps a deleted dashboard's id: Done links to one
  // that still exists only (a failed read counts as there).
  const there = dashboardId
    ? await dashboardExists(workspaceId, dashboardId).catch(() => true)
    : false;
  if (dashboardId && there) {
    const install: MadeInstall = {
      requestId: kept.requestId,
      dashboardId,
      // The install's own name, as the server lists it: the record is
      // written again before every send, so it may hold a later attempt's
      // name that the server refused for this request id.
      name: listed?.name || kept.name,
      omitted: kept.omitted ?? [],
    };
    writeKeptInstall(template, workspaceId, install);
    return { kind: "made", install };
  }
  if (kept.dashboardId || dashboardId) {
    writeKeptInstall(template, workspaceId, null);
    return { kind: "gone" };
  }
  return { kind: "pending", requestId: kept.requestId };
}
