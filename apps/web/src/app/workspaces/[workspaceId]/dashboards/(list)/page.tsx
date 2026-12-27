import type { Metadata } from "next";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { listDashboards, listProjects, loadTemplateInstalls } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getT } from "@/lib/i18n/server";
import {
  activeProjectName,
  navigationQuery,
  projectScope,
} from "@/lib/project-scope";
import { requireRouteAccess } from "@/lib/route-access";

import { dashboardItems } from "../dashboard-filters";
import { DashboardsGrid } from "../dashboards-grid";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("workspace.pages");
  return { title: `${t("dashboards")} · netrics` };
}

interface DashboardsPageProps {
  params: Promise<{ workspaceId: string }>;
}

/**
 * The Dashboards page (ADR 0018, #304; spec "Dashboards", the card grid
 * page): the active project's dashboards as cards with their first
 * slide, where each is shown and whether a template update concerns it,
 * under filter tiles, a search and "Sort by" (DashboardsGrid). Archived
 * originals of template updates come along for their own tile. A role
 * without `dashboards:view` gets the no-access state; a viewer sees New
 * dashboard disabled with the reason and card menus without what they
 * may not do.
 */
export default async function DashboardsPage({ params }: DashboardsPageProps) {
  const { workspaceId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "dashboards:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;
  // The server reads an archived active project back as null ("All").
  const [{ dashboards: listed }, { projects }, installs, viewerHint] =
    await Promise.all([
      listDashboards(forwarded, workspaceId, {
        ...navigationQuery(projectScope(membership.activeProjectId, null)),
        archived: "include",
      }),
      listProjects(forwarded, workspaceId),
      // Updates are an extra: the page works without them, and says so.
      loadTemplateInstalls(forwarded, workspaceId),
      getT("workspace.viewerHint"),
    ]);
  const scope = projectScope(membership.activeProjectId, projects);
  const items = dashboardItems(listed, installs.installs, workspaceId);
  // Under "All projects", an empty page says what archived projects hide
  // (#640) instead of suggesting there is nothing.
  const archived = scope.archived;
  const hiddenInArchived =
    items.length === 0 &&
    scope.active === null &&
    archived !== null &&
    archived.size > 0
      ? (await listDashboards(forwarded, workspaceId)).dashboards.filter(
          (d) =>
            d.archivedAt === null &&
            d.projectId !== null &&
            archived.has(d.projectId),
        ).length
      : 0;
  const active = projects.filter((p) => p.archivedAt === null).length;
  const create = can(role, "dashboards:create");

  return (
    <Page width="full">
      <DashboardsGrid
        workspaceId={workspaceId}
        items={items}
        projectId={scope.active}
        projectName={activeProjectName(scope, projects)}
        hiddenInArchived={hiddenInArchived}
        can={{
          create,
          edit: can(role, "dashboards:update"),
          remove: can(role, "dashboards:delete"),
          screens: can(role, "devices:manage"),
        }}
        // Every role but the viewer creates dashboards.
        createReason={create ? null : viewerHint("text")}
        projects={{ active, archived: projects.length - active }}
        installsFailed={installs.unread.length > 0}
      />
    </Page>
  );
}
