import type { IconName } from "@netrics/ui/components/icon";

import { displayHealth, type DisplayHealth } from "./connection-health";
import { screenSurface } from "./screen-surface";

/**
 * The workspace shell's navigation model (ADR 0018 section 4, web UI
 * redesign): three areas (Build, Data, Admin), each with a left menu of
 * items in optional groups, and which item a path belongs to. Only
 * destinations that exist are listed.
 */

/** What the signed-in member may open (from the role's permissions). */
export interface NavPermissions {
  /** Screens are listed only for roles that may see devices. */
  viewDevices: boolean;
  /** "Add source" only for roles that may create connections. */
  createConnections: boolean;
  editData?: boolean;
  /*
   * The palette's actions (spec "Command palette": an action the member
   * may not perform is not listed); missing is false.
   */
  /** "Create dashboard" (dashboards:create). */
  createDashboards?: boolean;
  /** "Pair a screen" (devices:manage: approving a TV's code). */
  manageDevices?: boolean;
  /** "Invite a teammate" (members:add). */
  addMembers?: boolean;
}

export function workspacePath(workspaceId: string, area = ""): string {
  return `/workspaces/${workspaceId}${area ? `/${area}` : ""}`;
}

/**
 * How the shell frames a page: the full left menu, the Studio's forced
 * minimized menu, or no chrome at all for TV mode (it covers the screen).
 * Decided by the one rule for screen surfaces (lib/screen-surface.ts).
 */
export type ShellVariant = "full" | "forced-minimized" | "none";

export function shellVariant(pathname: string): ShellVariant {
  const surface = screenSurface(pathname);
  if (surface === "tv") return "none";
  if (surface === "studio") return "forced-minimized";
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
    route: "templates",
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
    route: "sync",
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
 * Dashboards, a connection's page marks Connected.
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
      // The Templates index, and the template pages below Dashboards
      // (install, installed, products, update) that it leads to.
      case "templates":
        return "templates";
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
      case "sync":
        return "syncHealth";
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
const ATTENTION: ReadonlySet<DisplayHealth> = new Set([
  "auth_failed",
  "needs_reauthorization",
  "outage",
  // One failed sync, before it is an outage (#1193).
  "sync_failed",
]);

export interface AttentionInput {
  setupPending?: boolean;
  /** As the API sends it, or as the admin pages show it (displayHealth). */
  state: { health: DisplayHealth; failedSyncs?: number };
}

/**
 * Whether a source needs attention: failing authentication or an outage,
 * or a setup that was never finished. Never-synced ("pending") ones are on
 * their way and do not. The one rule (#1191): the Data badge, the bell,
 * Add source's cards and the Connected list's "Needs attention" tile and
 * its rows all count by it.
 */
export function needsAttention(connection: AttentionInput): boolean {
  return (
    connection.setupPending === true ||
    ATTENTION.has(displayHealth(connection.state))
  );
}

/** How many sources need attention (Sync health's badge, the bell's dot). */
export function sourcesNeedingAttention(
  connections: readonly AttentionInput[],
): number {
  return connections.filter(needsAttention).length;
}

/** A source that needs attention, as the bell lists it. */
export interface FailingSource {
  id: string;
  name: string;
  /** Its state as the chip says it, or "setup" for a setup never finished. */
  health: DisplayHealth | "setup";
}

/** The sources that need attention, by the same rule, in the order given. */
export function failingSources(
  connections: readonly (AttentionInput & { id: string; name: string })[],
): FailingSource[] {
  return connections.filter(needsAttention).map(({ id, name, ...rest }) => ({
    id,
    name,
    health: rest.setupPending === true ? "setup" : displayHealth(rest.state),
  }));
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
