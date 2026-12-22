import {
  WORKSPACE_ROLES,
  canManageMember,
  type WorkspaceAction,
  type WorkspaceRole,
} from "@netrics/domain";

/*
 * The Team page's rules (spec "Team"), pure: which roles a member may
 * give, what a member's row menu offers, how a role change is asked, and
 * what each role's sentence claims. The server decides every change
 * again (canManageMember, the database's last-owner trigger); these only
 * keep the page from offering what it would refuse.
 */

/** The roles, highest first. */
export const ROLES: readonly WorkspaceRole[] = WORKSPACE_ROLES;

/** The roles `actor` may give a new member (an invitation). */
export function rolesGrantableBy(actor: WorkspaceRole): WorkspaceRole[] {
  return ROLES.filter((role) => canManageMember(actor, role, "add"));
}

/**
 * The roles `actor` may set on a member who holds `target`: the one they
 * hold, and every other one canManageMember allows changing it to.
 */
export function roleOptionsForTarget(
  actor: WorkspaceRole,
  target: WorkspaceRole,
): WorkspaceRole[] {
  return ROLES.filter(
    (role) =>
      role === target || canManageMember(actor, target, "change-role", role),
  );
}

/** Whether `userId` is the workspace's one owner. */
export function isOnlyOwner(
  members: readonly { userId: string; role: WorkspaceRole }[],
  userId: string,
): boolean {
  const owners = members.filter((member) => member.role === "owner");
  return owners.length === 1 && owners[0]!.userId === userId;
}

/** Owners first, then by name in `locale` (accents and case aside). */
export function sortMembers<M extends { role: WorkspaceRole; name: string }>(
  members: readonly M[],
  locale: string,
): M[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  return [...members].sort(
    (a, b) =>
      Number(b.role === "owner") - Number(a.role === "owner") ||
      collator.compare(a.name, b.name),
  );
}

export type RoleChangeKind = "grant-owner" | "raise" | "lower";

/**
 * How a change from `from` to `to` is asked: granting owner has its own
 * question; otherwise up or down in ROLES' order. `from` and `to` differ.
 */
export function roleChangeKind(
  from: WorkspaceRole,
  to: WorkspaceRole,
): RoleChangeKind {
  if (to === "owner") return "grant-owner";
  return ROLES.indexOf(to) < ROLES.indexOf(from) ? "raise" : "lower";
}

/**
 * What each role's sentence (`common.roleSentences`) names, as actions:
 * what it says the role may do and what it says the role may not. A unit
 * test checks every entry with can(), so a sentence that stops being true
 * fails it.
 */
export const ROLE_SENTENCE_CLAIMS: Record<
  WorkspaceRole,
  { may: readonly WorkspaceAction[]; mayNot: readonly WorkspaceAction[] }
> = {
  // "Everything, including deleting the workspace and managing other
  // owners."
  owner: {
    may: [
      "workspace:delete",
      "workspace:rename",
      "members:add",
      "members:change-role",
      "members:remove",
      "connections:create",
      "devices:manage",
      "data:edit",
      "dashboards:delete",
    ],
    mayNot: [],
  },
  // "Everything except deleting the workspace: members, sources, screens,
  // data, dashboards."
  admin: {
    may: [
      "members:add",
      "members:change-role",
      "members:remove",
      "connections:create",
      "connections:update",
      "connections:delete",
      "devices:manage",
      "data:edit",
      "data:publish",
      "data:delete",
      "dashboards:create",
      "dashboards:update",
      "dashboards:delete",
    ],
    mayNot: ["workspace:delete"],
  },
  // "Builds dashboards, adds sources, edits and publishes data. Sees
  // screens, cannot change them or the team."
  editor: {
    may: [
      "dashboards:create",
      "dashboards:update",
      "connections:create",
      "data:edit",
      "data:publish",
      "devices:view",
    ],
    mayNot: [
      "devices:manage",
      "members:add",
      "members:change-role",
      "members:remove",
    ],
  },
  // "Sees dashboards, sources and data. Changes nothing."
  viewer: {
    may: ["dashboards:view", "connections:view", "data:query"],
    mayNot: [
      "workspace:rename",
      "workspace:delete",
      "members:add",
      "members:change-role",
      "members:remove",
      "projects:create",
      "projects:rename",
      "projects:delete",
      "connections:create",
      "connections:update",
      "connections:delete",
      "dashboards:create",
      "dashboards:update",
      "dashboards:delete",
      "devices:manage",
      "data:edit",
      "data:publish",
      "data:delete",
    ],
  },
};

/**
 * What a member's row menu offers `actor` for `target` (spec "Team"):
 * - Change role: where canManageMember allows it, never on the own row
 *   (the flyout is read-only there).
 * - Remove from workspace: where canManageMember allows it, never on the
 *   own row (there it is Leave: one item for the one action).
 * - Leave workspace: on the own row, for every role (the API lets any
 *   member leave).
 * The only owner's Leave is "only-owner": shown, disabled with the
 * reason (the server would answer 409 last_owner). Remove keeps the
 * "only-owner" value for a target who is the only owner; only an owner
 * may remove an owner, so today that is never another member's row.
 */
export function memberMenu(input: {
  actor: { userId: string; role: WorkspaceRole };
  target: { userId: string; role: WorkspaceRole };
  /** The target is the workspace's one owner. */
  onlyOwner: boolean;
}): {
  changeRole: boolean;
  remove: boolean | "only-owner";
  leave: boolean | "only-owner";
} {
  const { actor, target, onlyOwner } = input;
  const self = actor.userId === target.userId;
  const mayRemove = canManageMember(actor.role, target.role, "remove");
  return {
    changeRole:
      !self && canManageMember(actor.role, target.role, "change-role"),
    remove: self
      ? false
      : mayRemove
        ? onlyOwner
          ? "only-owner"
          : true
        : false,
    leave: self ? (onlyOwner ? "only-owner" : true) : false,
  };
}
