import type { Metadata } from "next";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { listConnections, loadTemplateInstalls } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getT } from "@/lib/i18n/server";
import { requireRouteAccess } from "@/lib/route-access";

import { installRows } from "./install-rows";
import { InstallsTable } from "./installs-table";
import { TemplatesBanner } from "./templates-banner";
import { TemplateCards } from "./template-cards";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("templatesPage");
  return { title: `${t("title")} · netrics` };
}

interface TemplatesPageProps {
  params: Promise<{ workspaceId: string }>;
}

/**
 * The Templates index (plan Task 21; spec "Templates"): what a dashboard
 * can be started from (TemplateCards) and what is installed and whether
 * it needs the reader (InstallsTable). It reads the workspace's sources,
 * to say what a template still needs, and both install lists; a read
 * that fails hides nothing: the templates all show and the page's one
 * Banner (TemplatesBanner) says what could not be loaded, after what
 * needs the person. A role without `dashboards:view` gets the
 * no-access state; a role that may not start dashboards sees the cards
 * disabled with the reason and row menus without what it may not do.
 */
export default async function TemplatesPage({ params }: TemplatesPageProps) {
  const { workspaceId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "dashboards:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;
  const [{ installs, unread }, sources, t] = await Promise.all([
    loadTemplateInstalls(forwarded, workspaceId),
    // Every source of the workspace, whatever the active project: the
    // install pages offer them all.
    listConnections(forwarded, workspaceId).then(
      ({ connections }) =>
        connections.map(({ connectorId, name, setupPending }) => ({
          connectorId,
          name,
          setupPending,
        })),
      () => null,
    ),
    getT("templatesPage"),
  ]);
  const rows = installRows(installs, workspaceId);
  const create = can(role, "dashboards:create");
  const edit = create && can(role, "data:edit");
  const publish = can(role, "data:publish");

  return (
    <Page width="full">
      <PageHeader title={t("title")} description={t("description")} />
      <TemplatesBanner
        rows={rows}
        can={{ update: edit }}
        unread={unread}
        sourcesUnread={sources === null}
      />
      <TemplateCards
        workspaceId={workspaceId}
        sources={sources}
        // As the install pages check them.
        can={{
          stores: create && publish,
          developer: edit && publish,
          create,
        }}
        reason={t("roleCannot")}
        // A list that could not be read has no count (not a wrong one).
        installed={{
          stores: unread.includes("stores")
            ? null
            : rows.filter((row) => row.template === "stores").length,
          developer: unread.includes("developer")
            ? null
            : rows.filter((row) => row.template === "developer").length,
        }}
      />
      <InstallsTable
        rows={rows}
        unread={unread}
        can={{ update: edit, changeApps: edit, products: edit && publish }}
      />
    </Page>
  );
}
