/** Workspace roles, strongest first. `@netrics/contracts` validates these. */
export const WORKSPACE_ROLES = ["owner", "admin", "editor", "viewer"] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

/**
 * Reading data (ADR 0022 "Authorization and visibility", #1015):
 * - `data:query`: what saved dashboards show, under their fixed values and
 *   slide scopes (`dashboards/:id/data`, its filters' values and its saved
 *   widgets' readings). Every role, viewers included.
 * - `data:explore`: any published measure, connection metric or review
 *   outside a saved dashboard (`data/models/:id/query`, `metrics/*`,
 *   `connections/:id/reviews/latest`). Editors and up.
 * - `data:preview`: unsaved bindings and raw values (previews, any
 *   dimension's or table field's values, the published-model catalogue).
 */
export type WorkspaceAction =
  | "workspace:view"
  | "workspace:rename"
  | "workspace:delete"
  | "members:view"
  | "members:add"
  | "members:change-role"
  | "members:remove"
  | "projects:view"
  | "projects:create"
  | "projects:rename"
  | "projects:delete"
  | "connections:view"
  | "connections:create"
  | "connections:update"
  | "connections:delete"
  | "dashboards:view"
  | "dashboards:create"
  | "dashboards:update"
  | "dashboards:delete"
  | "devices:view"
  | "devices:manage"
  | "audit:view"
  | "data:preview"
  | "data:edit"
  | "data:publish"
  | "data:query"
  | "data:explore"
  | "data:delete";

const ALL_ACTIONS: readonly WorkspaceAction[] = [
  "workspace:view",
  "workspace:rename",
  "workspace:delete",
  "members:view",
  "members:add",
  "members:change-role",
  "members:remove",
  "projects:view",
  "projects:create",
  "projects:rename",
  "projects:delete",
  "connections:view",
  "connections:create",
  "connections:update",
  "connections:delete",
  "dashboards:view",
  "dashboards:create",
  "dashboards:update",
  "dashboards:delete",
  "devices:view",
  "devices:manage",
  "audit:view",
  "data:preview",
  "data:edit",
  "data:publish",
  "data:query",
  "data:explore",
  "data:delete",
];

const ROLE_PERMISSIONS: Record<WorkspaceRole, ReadonlySet<WorkspaceAction>> = {
  owner: new Set(ALL_ACTIONS),
  // Everything but deleting the workspace, which is the owners' (#839).
  admin: new Set(ALL_ACTIONS.filter((action) => action !== "workspace:delete")),
  editor: new Set([
    "workspace:view",
    "members:view",
    "projects:view",
    "projects:create",
    "projects:rename",
    "connections:view",
    "connections:create",
    "connections:update",
    "dashboards:view",
    "dashboards:create",
    "dashboards:update",
    "devices:view",
    "data:preview",
    "data:edit",
    "data:publish",
    "data:query",
    "data:explore",
  ]),
  viewer: new Set([
    "workspace:view",
    "members:view",
    "projects:view",
    "connections:view",
    "dashboards:view",
    "data:query",
  ]),
};

export function can(role: WorkspaceRole, action: WorkspaceAction): boolean {
  return ROLE_PERMISSIONS[role].has(action);
}

export type MemberManagementAction = "add" | "change-role" | "remove";

/**
 * Rules for managing another member's membership, layered on top of can():
 * - only owners and admins manage members at all;
 * - only an owner may touch an existing owner's membership (change or remove);
 * - only an owner may grant the owner role (on add or role change).
 * For "add", `targetRole` is the role being granted (no membership exists
 * yet); for "change-role", `newRole` is the role being granted.
 * Self-removal (leaving a workspace) is not governed here — any member may
 * remove themselves; the database's last-owner trigger is the backstop.
 */
export function canManageMember(
  actorRole: WorkspaceRole,
  targetRole: WorkspaceRole,
  action: MemberManagementAction,
  newRole?: WorkspaceRole,
): boolean {
  if (actorRole !== "owner" && actorRole !== "admin") {
    return false;
  }
  if (action !== "add" && targetRole === "owner" && actorRole !== "owner") {
    return false;
  }
  const grantedRole = action === "add" ? targetRole : newRole;
  if (grantedRole === "owner" && actorRole !== "owner") {
    return false;
  }
  return true;
}
