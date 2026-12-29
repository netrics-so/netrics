/*
 * The Build area's URLs (stage 3 of milestone 18): where a link or an
 * action opens a dashboard, screen, goal or template flyout. Each flyout
 * is URL state of its list page (useFlyoutParam), so these are the one
 * place its parameters are spelled. Pure; parameters without a value are
 * left out, never written empty.
 */

/** How a new dashboard starts (`?new=`). */
export type NewDashboardChoice = "blank" | "overview" | "brand";

function workspacePath(workspaceId: string, rest: string): string {
  return `/workspaces/${encodeURIComponent(workspaceId)}/${rest}`;
}

/**
 * `path` with the parameters that have a value, in the given order; one
 * without a value is left out, never written empty. Shared with the other
 * links modules (admin-links.ts, entry-links.ts).
 */
export function withQuery(
  path: string,
  params: Record<string, string | null | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params))
    if (value) query.set(name, value);
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}

/** The Dashboards list, on one filter tile when given (the Overview's link). */
export function dashboardsHref(
  workspaceId: string,
  options: { show?: "update" } = {},
): string {
  return withQuery(workspacePath(workspaceId, "dashboards"), {
    show: options.show,
  });
}

/** The Dashboards list with the new dashboard flyout open (blank). */
export function newDashboardHref(
  workspaceId: string,
  choice: NewDashboardChoice = "blank",
): string {
  return withQuery(workspacePath(workspaceId, "dashboards"), { new: choice });
}

/**
 * "Show on screens" for a dashboard: from the list (`?onscreens=<id>`)
 * or from the dashboard's own page (`?onscreens=1`).
 */
export function onScreensHref(
  workspaceId: string,
  dashboardId: string,
  from: "list" | "page",
): string {
  return from === "list"
    ? withQuery(workspacePath(workspaceId, "dashboards"), {
        onscreens: dashboardId,
      })
    : withQuery(
        workspacePath(
          workspaceId,
          `dashboards/${encodeURIComponent(dashboardId)}`,
        ),
        { onscreens: "1" },
      );
}

/** The Screens list with the pairing flyout open, its fields filled. */
export function pairHref(
  workspaceId: string,
  options: { dashboardId?: string; code?: string } = {},
): string {
  return withQuery(workspacePath(workspaceId, "screens"), {
    pair: "1",
    dashboard: options.dashboardId,
    code: options.code,
  });
}

/** The Screens list, on one filter tile when given (the Overview's link). */
export function screensHref(
  workspaceId: string,
  options: { show?: "offline" } = {},
): string {
  return withQuery(workspacePath(workspaceId, "screens"), {
    show: options.show,
  });
}

/** The Screens list with one screen's flyout open. */
export function screenHref(workspaceId: string, deviceId: string): string {
  return withQuery(workspacePath(workspaceId, "screens"), { screen: deviceId });
}

/** A dashboard in the Studio (where it is edited). */
export function studioHref(workspaceId: string, dashboardId: string): string {
  return `${dashboardHref(workspaceId, dashboardId)}/studio`;
}

/** A dashboard's own page (read-only, with live data). */
export function dashboardHref(
  workspaceId: string,
  dashboardId: string,
): string {
  return workspacePath(
    workspaceId,
    `dashboards/${encodeURIComponent(dashboardId)}`,
  );
}

/** The Goals list with a goal's flyout open (`new` for a new one). */
export function goalHref(workspaceId: string, goal: string): string {
  return withQuery(workspacePath(workspaceId, "goals"), { goal });
}

/** The Templates page. */
export function templatesHref(workspaceId: string): string {
  return workspacePath(workspaceId, "templates");
}

/** The Themes page. */
export function themesHref(workspaceId: string): string {
  return workspacePath(workspaceId, "settings/themes");
}

/** A workspace theme's editor. */
export function themeHref(workspaceId: string, themeId: string): string {
  return workspacePath(
    workspaceId,
    `settings/themes/${encodeURIComponent(themeId)}`,
  );
}

/**
 * The App Portfolio template's page (its install wizard), with one source
 * chosen when given (`?connection=`: a source's "Create app dashboard").
 */
export function appPortfolioHref(
  workspaceId: string,
  options: { connectionId?: string } = {},
): string {
  return withQuery(workspacePath(workspaceId, "dashboards/stores"), {
    connection: options.connectionId,
  });
}

/** The tabs of an installed App Portfolio's page, in their order. */
export const INSTALL_TABS = ["apps", "products", "identity"] as const;
/**
 * A tab of an installed App Portfolio (`?install=<id>&tab=…`); a missing
 * or unknown `tab` shows Apps (tabFromParam).
 */
export type InstallTab = (typeof INSTALL_TABS)[number];
/** The tab shown without `?tab=`. */
export const DEFAULT_INSTALL_TAB: InstallTab = "apps";

/**
 * An installed App Portfolio's page (`?install=<requestId>`), on `tab`:
 * Apps (the default) without `&tab=`.
 */
export function installedAppPortfolioHref(
  workspaceId: string,
  requestId: string,
  tab: InstallTab = DEFAULT_INSTALL_TAB,
): string {
  return withQuery(workspacePath(workspaceId, "dashboards/stores"), {
    install: requestId,
    tab: tab === DEFAULT_INSTALL_TAB ? null : tab,
  });
}

/** An install's template update (its review and its steps). */
export function templateUpdateHref(
  workspaceId: string,
  requestId: string,
  template: "stores" | "developer" = "stores",
): string {
  return workspacePath(
    workspaceId,
    `dashboards/${template}/updates/${encodeURIComponent(requestId)}`,
  );
}

/** The Developer Portfolio template's page. */
export function developerPortfolioHref(workspaceId: string): string {
  return workspacePath(workspaceId, "dashboards/developer");
}

/** An installed Developer Portfolio's products (its page). */
export function developerProductsHref(
  workspaceId: string,
  requestId: string,
): string {
  return workspacePath(
    workspaceId,
    `dashboards/developer/products/${encodeURIComponent(requestId)}`,
  );
}

/** Add source (the Data area's catalogue of connectors). */
export function addSourceHref(workspaceId: string): string {
  return workspacePath(workspaceId, "connections/new");
}

/*
 * Where the Overview leads outside the Build area: the Connected list
 * (on its "Needs attention" tile when given; Add source: addSourceHref
 * above). The Team page's href is the Admin area's (admin-links.ts).
 */

/**
 * The Data area (Data & measures): where a Studio field that lists
 * models or tables leads when it has none to offer, and the Build area's
 * way into it (dataRecordHref below for one record).
 */
export function dataHref(workspaceId: string): string {
  return workspacePath(workspaceId, "data");
}

/** The Connected list (`?filter=` as its tiles write it). */
export function sourcesHref(
  workspaceId: string,
  options: { filter?: "attention" } = {},
): string {
  return withQuery(workspacePath(workspaceId, "sources"), {
    filter: options.filter,
  });
}

/** A source's own page (its settings; "Finish setup" while it is pending). */
export function connectionHref(
  workspaceId: string,
  connectionId: string,
): string {
  return workspacePath(
    workspaceId,
    `connections/${encodeURIComponent(connectionId)}`,
  );
}

/**
 * A Developer Portfolio product's flyout on its install's products page:
 * `new` to add one, else the project's id (Change; read-only when it is
 * archived).
 */
export function developerProductHref(
  workspaceId: string,
  requestId: string,
  product: string,
): string {
  return withQuery(developerProductsHref(workspaceId, requestId), { product });
}

/*
 * Where the Build area leads into Data & measures and the custom APIs.
 */

/** A record's editor in Data & measures (`?model=<id>`, …). */
export function dataRecordHref(
  workspaceId: string,
  kind: "preparation" | "model" | "measure" | "reference",
  recordId: string,
): string {
  return withQuery(dataHref(workspaceId), { [kind]: recordId });
}

/** The custom APIs list. */
export function customApisHref(workspaceId: string): string {
  return workspacePath(workspaceId, "custom-apis");
}

/** A custom API's page (`new` for the builder of a new one). */
export function customApiHref(
  workspaceId: string,
  definitionId: string,
): string {
  return workspacePath(
    workspaceId,
    `custom-apis/${encodeURIComponent(definitionId)}`,
  );
}
