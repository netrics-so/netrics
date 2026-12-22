import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { can } from "@netrics/domain";

import { AppShell } from "@/components/shell/app-shell";
import { DeletedWorkspaceNotice } from "@/components/workspace/deleted-workspace-notice";
import { listConnections, listProjects } from "@/lib/api";
import { failingSources } from "@/lib/app-nav";
import { getCurrentMe } from "@/lib/current-user";
import { requireMembership } from "@/lib/membership";
import { MENU_COOKIE, parseMenu } from "@/lib/preferences";
import { projectChoices } from "@/lib/project-scope";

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
  // source in another project still needs attention (the bell).
  const [{ connections }, { projects }] = await Promise.all([
    listConnections(forwarded, workspaceId),
    listProjects(forwarded, workspaceId),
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
      projects={projectChoices(projects, null).map(({ id, name }) => ({
        id,
        name,
      }))}
      activeProjectId={membership.activeProjectId}
      initialMenu={parseMenu(cookieStore.get(MENU_COOKIE)?.value)}
    >
      {/* After deleting a workspace: its notice, once (Settings). */}
      <DeletedWorkspaceNotice userId={user.id} />
      {children}
    </AppShell>
  );
}
