import {
  dashboardHref,
  developerProductsHref,
  installedAppPortfolioHref,
} from "@/lib/build-links";
import {
  installUpdatePath,
  stageOf,
  updateAction,
  type StoreInstall,
  type UpdateAction,
} from "@/lib/store-updates";

/*
 * The Templates index's "Installed" table, as serialisable rows (spec
 * "Templates"): each install of either template with where it stands and
 * where its links go. Pure, so the server page and the tests share it.
 */

/**
 * Where an install stands, at a glance: up to date, an update to review,
 * an update under way, or a problem (no update can be offered).
 */
export type InstallStatus = "upToDate" | "update" | "progress" | "problem";

/**
 * stageOf in the table's words: review is "Update available", progress
 * "Update in progress", unavailable "Problem"; a finished update and an
 * install without one are both up to date.
 */
export function installStatus(install: StoreInstall): InstallStatus {
  switch (stageOf(install)) {
    case "review":
      return "update";
    case "progress":
      return "progress";
    case "unavailable":
      return "problem";
    case "finished":
    case "upToDate":
      return "upToDate";
  }
}

export type InstallRow = {
  requestId: string;
  name: string;
  template: "stores" | "developer";
  /** How many dashboards the install made (and keeps). */
  dashboards: number;
  status: InstallStatus;
  /** The row's link: an App Portfolio's installed page, a Developer Portfolio's products. */
  href: string;
  /** What the install's update calls for (updateAction); null: nothing. */
  updateAction: UpdateAction | null;
  /** The update to review or carry on; null without one. */
  updateHref: string | null;
  /** The install's dashboard; null when it has none. */
  dashboardHref: string | null;
};

/** The table's rows, in the order the API lists the installs. */
export function installRows(
  installs: readonly StoreInstall[],
  workspaceId: string,
): InstallRow[] {
  return installs.map((install) => {
    const template = install.template === "developer" ? "developer" : "stores";
    const status = installStatus(install);
    const action = updateAction(install);
    const dashboard = install.dashboardIds[0];
    return {
      requestId: install.requestId,
      name: install.name,
      template,
      dashboards: install.dashboardIds.length,
      status,
      href:
        template === "developer"
          ? developerProductsHref(workspaceId, install.requestId)
          : installedAppPortfolioHref(workspaceId, install.requestId),
      updateAction: action,
      updateHref: action ? installUpdatePath(workspaceId, install) : null,
      dashboardHref: dashboard ? dashboardHref(workspaceId, dashboard) : null,
    };
  });
}
