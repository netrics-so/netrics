import { cookies } from "next/headers";
import type { ReactNode } from "react";

import type { Project } from "@netrics/contracts";
import { can } from "@netrics/domain";

import { AppShell } from "@/components/shell/app-shell";
import { DeletedWorkspaceNotice } from "@/components/workspace/deleted-workspace-notice";
import { ApiError, listConnections, listProjects } from "@/lib/api";
import { failingSources } from "@/lib/app-nav";
import { getCurrentMe } from "@/lib/current-user";
import { requireMembership } from "@/lib/membership";
import { MENU_COOKIE, parseMenu } from "@/lib/preferences";
import { projectChoices, type ProjectList } from "@/lib/project-scope";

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
 */
export default async function WorkspaceLayout({
  params,
  children,
}: WorkspaceLayoutProps) {
  const { workspaceId } = await params;
  const [{ forwarded, user, workspaces, membership }, me, cookieStore] =
    await Promise.all([
      requireMembership(workspaceId),
      getCurrentMe(),
      cookies(),
    ]);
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
