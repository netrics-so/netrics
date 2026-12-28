import type { Metadata } from "next";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { listConnections, listDashboards, listProjects } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getT } from "@/lib/i18n/server";
import { requireRouteAccess } from "@/lib/route-access";

import { ProjectsList } from "./projects-table";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("projectsPage");
  return { title: t("metaTitle") };
}

interface ProjectsPageProps {
  params: Promise<{ workspaceId: string }>;
}

/** Only the project ids of a list: what the Contents column counts. */
const projectIds = (items: readonly { projectId: string | null }[]) =>
  items.map(({ projectId }) => ({ projectId }));

/**
 * The Projects page (spec "Projects", #640): group a workspace's
 * dashboards and sources, and put a finished group away. Every member may
 * open it (`projects:view`); what each may do is the client's
 * (ProjectsList), and the server decides again on every request.
 *
 * Contents come from the dashboards and the connections without a
 * project filter (every project's items, archived ones too): a list that
 * cannot be read makes the column say "–", and nothing else fails.
 */
export default async function ProjectsPage({ params }: ProjectsPageProps) {
  const { workspaceId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "projects:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;
  const [{ projects }, dashboards, connections] = await Promise.all([
    listProjects(forwarded, workspaceId),
    listDashboards(forwarded, workspaceId).then(
      (list) => projectIds(list.dashboards),
      () => null,
    ),
    listConnections(forwarded, workspaceId).then(
      (list) => projectIds(list.connections),
      () => null,
    ),
  ]);

  return (
    <Page width="full">
      <ProjectsList
        workspaceId={workspaceId}
        projects={projects}
        dashboards={dashboards}
        connections={connections}
        activeProjectId={membership.activeProjectId}
        role={role}
        can={{
          create: can(role, "projects:create"),
          rename: can(role, "projects:rename"),
        }}
      />
    </Page>
  );
}
