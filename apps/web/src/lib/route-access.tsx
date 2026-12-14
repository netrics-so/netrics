import type { ReactElement } from "react";

import { can, type WorkspaceAction } from "@netrics/domain";

import { DataRouteNoAccess } from "@/components/data-area/route-states";

import { requireMembership, type MemberSession } from "./membership";

export type RouteAccess =
  | ({ allowed: true } & MemberSession)
  | { allowed: false; noAccess: ReactElement };

/**
 * The access check every Data page starts with: a session (else /login),
 * a membership (else not found) and the permission the page needs (else
 * the no-access state, whose button leads to `backHref`). The session and
 * the workspaces are read once per request, shared with the layout.
 *
 *     const access = await requireRouteAccess(id, "connections:view", back);
 *     if (!access.allowed) return access.noAccess;
 */
export async function requireRouteAccess(
  workspaceId: string,
  permission: WorkspaceAction,
  backHref: string,
): Promise<RouteAccess> {
  const member = await requireMembership(workspaceId);
  if (!can(member.membership.role, permission))
    return {
      allowed: false,
      noAccess: (
        <DataRouteNoAccess backHref={backHref} role={member.membership.role} />
      ),
    };
  return { allowed: true, ...member };
}
