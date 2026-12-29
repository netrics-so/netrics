import { notFound } from "next/navigation";
import { cache } from "react";

import type { WorkspaceListResponse } from "@netrics/contracts";

import { listWorkspaces } from "./api";
import { requireSession, type SessionUser } from "./session";

/**
 * The signed-in member's workspaces, once per request: the workspace
 * layout and its page (and the page's metadata) share one read. React
 * `cache` is scoped to the request, so a `router.refresh()` reads anew.
 */
export const getWorkspaces = cache(async (): Promise<WorkspaceListResponse> => {
  const { forwarded } = await requireSession();
  return listWorkspaces(forwarded);
});

export type Membership = WorkspaceListResponse["workspaces"][number];

export type MemberSession = {
  /** The headers to forward on /v1 fetches (requireSession). */
  forwarded: Headers;
  user: SessionUser;
  workspaces: WorkspaceListResponse["workspaces"];
  /** The member's place in the workspace: role, active project. */
  membership: Membership;
};

/**
 * The session and the member's place in the workspace, or the not-found
 * page for someone who is not a member (another workspace's id, a
 * workspace left). Redirects to /login without a session (with the page
 * as `next`); throws ApiUnreachableError when the session cannot be
 * checked (requireSession).
 */
export async function requireMembership(
  workspaceId: string,
): Promise<MemberSession> {
  const [{ forwarded, user }, { workspaces }] = await Promise.all([
    requireSession(),
    getWorkspaces(),
  ]);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  return { forwarded, user, workspaces, membership };
}
