import type { ConnectionHealth } from "@netrics/contracts";
import type { IconName } from "@netrics/ui/components/icon";

/**
 * The workspace shell's navigation model (ADR 0018 section 4, web UI
 * redesign): three areas (Build, Data, Admin), each with a left menu of
 * items in optional groups, and which item a path belongs to. Only
 * destinations that exist are listed. The old shell's sidebar model
 * (`Legacy*`, `workspaceNav`, `activeNavKey`, `isNavPage`,
 * `legacyShellVariant`) stays until Task 8 replaces the shell.
 */

/** @deprecated — deleted in Task 8 (the old shell's keys). */
export type LegacyNavKey =
  | "home"
  | "dashboards"
  | "goals"
  | "themes"
  | "sources"
  | "data"
  | "addSource"
  | "screens"
  | "team"
  | "settings";

/** @deprecated — deleted in Task 8. */
export type NavSection = "dashboards" | "sources" | "screens";

/** @deprecated — deleted in Task 8 (the old shell's row). */
export interface LegacyNavItem {
  key: LegacyNavKey;
  href: string;
  /** The group label it is listed under; top-level rows have none. */
  section: NavSection | null;
}

/** What the signed-in member may open (from the role's permissions). */
export interface NavPermissions {
  /** Screens are listed only for roles that may see devices. */
  viewDevices: boolean;
  /** "Add source" only for roles that may create connections. */
  createConnections: boolean;
  editData?: boolean;
}

export function workspacePath(workspaceId: string, area = ""): string {
  return `/workspaces/${workspaceId}${area ? `/${area}` : ""}`;
}

/** @deprecated — deleted in Task 8. The old sidebar's rows in order. */
export function workspaceNav(
  workspaceId: string,
  permissions: NavPermissions,
): LegacyNavItem[] {
  const at = (area: string) => workspacePath(workspaceId, area);
  return [
    { key: "home", href: at(""), section: null },
    { key: "dashboards", href: at("dashboards"), section: "dashboards" },
    { key: "goals", href: at("goals"), section: "dashboards" },
    { key: "themes", href: at("settings/themes"), section: "dashboards" },
    { key: "sources", href: at("sources"), section: "sources" },
    ...(permissions.editData
      ? [{ key: "data", href: at("data"), section: "sources" } as const]
      : []),
    ...(permissions.createConnections
      ? [
          {
            key: "addSource",
            href: at("connections/new"),
            section: "sources",
          } as const,
        ]
      : []),
    ...(permissions.viewDevices
      ? [{ key: "screens", href: at("screens"), section: "screens" } as const]
      : []),
    { key: "team", href: at("team"), section: null },
    { key: "settings", href: at("settings"), section: null },
  ];
}

/**
 * @deprecated — deleted in Task 8 (use `activeNav`).
 * The old sidebar row a path belongs to, or null outside this workspace.
 * Pages below an area mark it too: a dashboard and its Studio mark
 * Dashboards, a connection's page marks Sources, a theme marks Themes.
 */
export function activeNavKey(
  pathname: string,
  workspaceId: string,
): LegacyNavKey | null {
  const base = workspacePath(workspaceId);
  if (pathname !== base && !pathname.startsWith(`${base}/`)) {
    return null;
  }
  const rest = pathname.slice(base.length).replace(/\/+$/, "");
  const [first = "", second = ""] = rest.split("/").filter(Boolean);
  switch (first) {
    case "":
      return "home";
    case "dashboards":
      return "dashboards";
    case "goals":
      return "goals";
    case "sources":
      return "sources";
    case "data":
      return "data";
    case "connections":
      return second === "new" ? "addSource" : "sources";
    case "screens":
      return "screens";
    case "team":
      return "team";
    case "settings":
      return second === "themes" ? "themes" : "settings";
    default:
      return null;
  }
}

/** @deprecated — deleted in Task 8. Whether the path is the row's own page. */
export function isNavPage(pathname: string, item: LegacyNavItem): boolean {
  return pathname.replace(/\/+$/, "") === item.href;
}

/**
 * @deprecated — deleted in Task 8. How the old shell frames a page: the
 * full sidebar, the Studio's icon rail, or no chrome at all for TV mode.
 */
export type LegacyShellVariant = "full" | "rail" | "none";

/** @deprecated — deleted in Task 8 (use `shellVariant`). */
export function legacyShellVariant(pathname: string): LegacyShellVariant {
  const variant = shellVariant(pathname);
  return variant === "forced-minimized" ? "rail" : variant;
}

/**
 * How the shell frames a page: the full left menu, the Studio's forced
 * minimized menu, or no chrome at all for TV mode (it covers the screen).
 */
export type ShellVariant = "full" | "forced-minimized" | "none";

export function shellVariant(pathname: string): ShellVariant {
  const path = pathname.replace(/\/+$/, "");
  if (/\/dashboards\/[^/]+\/tv$/.test(path)) {
    return "none";
  }
  if (/\/dashboards\/[^/]+\/studio$/.test(path)) {
    return "forced-minimized";
  }
  return "full";
}

export type AreaKey = "build" | "data" | "admin";
export type NavGroupKey = "display" | "sources" | "processing" | "workspace";
export type NavKey =
  | "overview"
  | "dashboards"
  | "templates"
  | "goals"
  | "themes"
  | "screens"
  | "sources"
  | "addSource"
  | "customApis"
  | "data"
  | "syncHealth"
  | "team"
  | "projects"
  | "settings";

export interface NavItem {
  key: NavKey;
  area: AreaKey;
  group: NavGroupKey | null;
  href: string;
  icon: IconName;
}

export interface NavGroup {
  key: NavGroupKey | null;
  items: NavItem[];
}

export interface NavArea {
  key: AreaKey;
  icon: IconName;
  /** The first visible item's href: clicking the area goes there. */
  href: string;
  groups: NavGroup[];
}

const AREA_ICONS: Record<AreaKey, IconName> = {
  build: "build",
  data: "database",
  admin: "shield",
};

/** Every item in menu order, with its route below the workspace. */
const ITEMS: readonly {
  key: NavKey;
  area: AreaKey;
  group: NavGroupKey | null;
  route: string;
  icon: IconName;
}[] = [
  { key: "overview", area: "build", group: null, route: "", icon: "home" },
  {
    key: "dashboards",
    area: "build",
    group: null,
    route: "dashboards",
    icon: "dashboard",
  },
  {
    key: "templates",
    area: "build",
    group: null,
    route: "dashboards/stores",
    icon: "template",
  },
  { key: "goals", area: "build", group: null, route: "goals", icon: "goal" },
  {
    key: "themes",
    area: "build",
    group: null,
    route: "settings/themes",
    icon: "palette",
  },
  {
    key: "screens",
    area: "build",
    group: "display",
    route: "screens",
    icon: "screen",
  },
  {
    key: "sources",
    area: "data",
    group: "sources",
    route: "sources",
    icon: "plug",
  },
  {
    key: "addSource",
    area: "data",
    group: "sources",
    route: "connections/new",
    icon: "plus",
  },
  {
    key: "customApis",
    area: "data",
    group: "sources",
    route: "custom-apis",
    icon: "api",
  },
  {
    key: "data",
    area: "data",
    group: "processing",
    route: "data",
    icon: "table",
  },
  {
    key: "syncHealth",
    area: "data",
    group: "processing",
    route: "sources#sync",
    icon: "activity",
  },
  {
    key: "team",
    area: "admin",
    group: "workspace",
    route: "team",
    icon: "team",
  },
  {
    key: "projects",
    area: "admin",
    group: "workspace",
    route: "settings/projects",
    icon: "folder",
  },
  {
    key: "settings",
    area: "admin",
    group: "workspace",
    route: "settings",
    icon: "settings",
  },
];

const AREA_ORDER: readonly AreaKey[] = ["build", "data", "admin"];

function allowed(key: NavKey, permissions: NavPermissions): boolean {
  switch (key) {
    case "screens":
      return permissions.viewDevices;
    case "addSource":
      return permissions.createConnections;
    case "data":
      return permissions.editData === true;
    default:
      return true;
  }
}

/**
 * Groups items by area and group in menu order. Areas without items are
 * omitted (and so are groups: they only exist through their items).
 */
export function groupAreas(items: readonly NavItem[]): NavArea[] {
  const areas: NavArea[] = [];
  for (const key of AREA_ORDER) {
    const inArea = items.filter((item) => item.area === key);
    const first = inArea[0];
    if (first === undefined) {
      continue;
    }
    const groups: NavGroup[] = [];
    for (const item of inArea) {
      const last = groups[groups.length - 1];
      if (last !== undefined && last.key === item.group) {
        last.items.push(item);
      } else {
        groups.push({ key: item.group, items: [item] });
      }
    }
    areas.push({ key, icon: AREA_ICONS[key], href: first.href, groups });
  }
  return areas;
}

/** The areas, groups and items the member may open, in menu order. */
export function workspaceAreas(
  workspaceId: string,
  permissions: NavPermissions,
): NavArea[] {
  return groupAreas(
    ITEMS.filter((item) => allowed(item.key, permissions)).map(
      ({ route, ...item }) => ({
        ...item,
        href: workspacePath(workspaceId, route),
      }),
    ),
  );
}

/**
 * The area and item a path belongs to, or null outside this workspace.
 * Pages below an item mark it: a dashboard and its Studio mark
 * Dashboards, a connection's page marks Connected. "Sync health" links
 * into the sources page and is never the active item.
 */
export function activeNav(
  pathname: string,
  workspaceId: string,
): { area: AreaKey; item: NavKey } | null {
  const base = workspacePath(workspaceId);
  if (pathname !== base && !pathname.startsWith(`${base}/`)) {
    return null;
  }
  const rest = pathname.slice(base.length).replace(/\/+$/, "");
  const [first = "", second = ""] = rest.split("/").filter(Boolean);
  const item = ((): NavKey | null => {
    switch (first) {
      case "":
        return "overview";
      case "dashboards":
        return second === "stores" || second === "developer"
          ? "templates"
          : "dashboards";
      case "goals":
        return "goals";
      case "screens":
        return "screens";
      case "sources":
        return "sources";
      case "connections":
        return second === "new" ? "addSource" : "sources";
      case "custom-apis":
        return "customApis";
      case "data":
        return "data";
      case "team":
        return "team";
      case "settings":
        return second === "themes"
          ? "themes"
          : second === "projects"
            ? "projects"
            : "settings";
      default:
        return null;
    }
  })();
  const found = ITEMS.find((entry) => entry.key === item);
  return found === undefined ? null : { area: found.area, item: found.key };
}

/** Connection health states that need someone to act. */
const ATTENTION: ReadonlySet<ConnectionHealth> = new Set([
  "auth_failed",
  "needs_reauthorization",
  "outage",
]);

/**
 * Sources that need attention: failing authentication or an outage, or a
 * setup that was never finished. Never-synced ("pending") ones are on
 * their way and do not count.
 */
export function sourcesNeedingAttention(
  connections: readonly {
    setupPending?: boolean;
    state: { health: ConnectionHealth };
  }[],
): number {
  return connections.filter(
    (connection) =>
      connection.setupPending === true ||
      ATTENTION.has(connection.state.health),
  ).length;
}

/**
 * A TV checks in every five minutes (kiosk heartbeat); seen within three
 * of those it counts as online.
 */
export const ONLINE_WINDOW_MS = 15 * 60 * 1000;

export function isScreenOnline(
  device: { lastSeenAt: string | null; revokedAt: string | null },
  now: number = Date.now(),
): boolean {
  if (device.revokedAt !== null || device.lastSeenAt === null) {
    return false;
  }
  return now - Date.parse(device.lastSeenAt) <= ONLINE_WINDOW_MS;
}
