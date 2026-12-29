import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";

import type { Project } from "@netrics/contracts";
import { can } from "@netrics/domain";

import { EntryUnavailable } from "@/components/entry/entry-unavailable";
import { AppShell } from "@/components/shell/app-shell";
import { SiteFrame } from "@/components/site/site-frame";
import { DeletedWorkspaceNotice } from "@/components/workspace/deleted-workspace-notice";
import { ApiError, listConnections, listProjects } from "@/lib/api";
import { failingSources } from "@/lib/app-nav";
import { getCurrentMe } from "@/lib/current-user";
import { requireMembership, type MemberSession } from "@/lib/membership";
import { MENU_COOKIE, parseMenu } from "@/lib/preferences";
import { projectChoices, type ProjectList } from "@/lib/project-scope";
import { requestPath, requestPathname } from "@/lib/request-path";
import { isWallScreen } from "@/lib/screen-surface";
import { ApiUnreachableError } from "@/lib/session";

/**
 * The session could not be checked (the API cannot be reached, #1500):
 * null, so the layout says so; any other failure (a redirect to sign in,
 * not found, a bug) goes on as before.
 */
function unreachable(error: unknown): null {
  if (error instanceof ApiUnreachableError) return null;
  throw error;
}

/**
 * A failed projects read: the API's refusal or error (ApiError) or no
 * answer (fetch's TypeError) leaves the list unknown, said once in the
 * server's log with the status only. Anything else (an answer of the
 * wrong shape, a bug) still fails the page, as before.
 */
function unknownProjects(error: unknown): ProjectList<Project> {
  if (!(error instanceof ApiError) && !(error instanceof TypeError))
    throw error;
  console.warn(
    `Workspace layout: the projects read failed (${
      error instanceof ApiError ? `status ${error.status}` : "no answer"
    }); the switcher offers to read it again.`,
  );
  return null;
}

interface WorkspaceLayoutProps {
  params: Promise<{ workspaceId: string }>;
  children: ReactNode;
}

/**
 * Every workspace page sits in the app shell (ADR 0018 section 4, ADR
 * 0033): top bar with the area switcher, the area's left menu, the page in
 * the content container. The Studio gets the menu minimized and TV mode no
 * chrome; the shell decides from the path. The menu state comes from its
 * cookie, so the first paint has it.
 *
 * When the session cannot be checked (the API cannot be reached, #1500),
 * nobody is sent to sign in: the site frame with the entry pages' "netrics
 * cannot be reached" and "Try again", a full load of the same address, so
 * the cookie and the page are kept and a try once the API is back goes on
 * where the person was. A wall screen (TV mode) keeps its own rule: no
 * frame, no button; the failure goes on to the last boundary as before.
 */
export default async function WorkspaceLayout({
  params,
  children,
}: WorkspaceLayoutProps) {
  const { workspaceId } = await params;
  const [member, me, cookieStore, requestHeaders] = await Promise.all([
    requireMembership(workspaceId).then(
      (session): MemberSession | null => session,
      unreachable,
    ),
    getCurrentMe(),
    cookies(),
    headers(),
  ]);
  if (member === null) {
    // The surface by the path alone; "Try again" on the whole address
    // when it is one a link may hold, else on the workspace.
    if (isWallScreen(requestPathname(requestHeaders)))
      throw new ApiUnreachableError();
    return (
      <SiteFrame me={me}>
        <EntryUnavailable
          retryHref={
            requestPath(requestHeaders) ??
            `/workspaces/${encodeURIComponent(workspaceId)}`
          }
        />
      </SiteFrame>
    );
  }
  const { forwarded, user, workspaces, membership } = member;
  // Source health stays workspace-wide on purpose (#573): a failing
  // source in another project still needs attention (the bell). The
  // projects are the switcher's alone: a failed read leaves them unknown
  // (null), and the switcher says so and reads them again (#1458).
  const [{ connections }, projects] = await Promise.all([
    listConnections(forwarded, workspaceId),
    listProjects(forwarded, workspaceId).then(
      (read): ProjectList<Project> => read.projects,
      unknownProjects,
    ),
  ]);

  return (
    <AppShell
      workspaceId={workspaceId}
      workspaces={workspaces.map(({ id, name }) => ({ id, name }))}
      userName={me?.user.displayName ?? user.name}
      language={me?.user.locale ?? null}
      permissions={{
        viewDevices: can(membership.role, "devices:view"),
        createConnections: can(membership.role, "connections:create"),
        editData: can(membership.role, "data:edit"),
        createDashboards: can(membership.role, "dashboards:create"),
        manageDevices: can(membership.role, "devices:manage"),
        addMembers: can(membership.role, "members:add"),
      }}
      failing={failingSources(connections)}
      projects={
        projects === null
          ? null
          : projectChoices(projects, null).map(({ id, name }) => ({
              id,
              name,
            }))
      }
      activeProjectId={membership.activeProjectId}
      initialMenu={parseMenu(cookieStore.get(MENU_COOKIE)?.value)}
    >
      {/* After deleting a workspace: its notice, once (Settings). */}
      <DeletedWorkspaceNotice userId={user.id} />
      {children}
    </AppShell>
  );
}
