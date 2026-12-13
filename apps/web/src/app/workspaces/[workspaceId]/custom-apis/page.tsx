import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { CustomApiList } from "@/components/custom-api/definition-list";
import { DataRouteNoAccess } from "@/components/data-area/route-states";
import {
  listCustomApiDefinitions,
  listProjects,
  listWorkspaces,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("customApi.list");
  return { title: `${t("title")} · netrics` };
}

/**
 * The workspace's custom APIs (#807, plan Task 20): every definition,
 * archived ones included (the list hides them until "Show archived") and
 * drafts (#1188), as
 * a table; build one, import one, or open one. A role that may not view
 * sources gets the no-access state.
 */
export default async function CustomApisPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { forwarded } = await requireSession();
  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  const role = membership.role;
  if (!can(role, "connections:view"))
    return (
      <DataRouteNoAccess backHref={workspacePath(workspaceId)} role={role} />
    );
  const [t, { definitions }, { projects }] = await Promise.all([
    getT("customApi.reasons"),
    listCustomApiDefinitions(forwarded, workspaceId, {
      includeArchived: true,
      includeDrafts: true,
    }),
    listProjects(forwarded, workspaceId),
  ]);
  const canCreate = can(role, "connections:create");
  return (
    <Page width="full">
      <CustomApiList
        workspaceId={workspaceId}
        definitions={definitions}
        access={{
          canCreate,
          canUpdate: can(role, "connections:update"),
        }}
        createReason={canCreate ? null : t("cannotCreate")}
        projects={projects
          .filter((project) => project.archivedAt === null)
          .map(({ id, name }) => ({ id, name }))}
      />
    </Page>
  );
}
