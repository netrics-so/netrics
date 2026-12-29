import type { Metadata } from "next";
import Link from "next/link";

import { can } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { HashRedirect } from "@/components/page/hash-redirect";
import { QueryBanner } from "@/components/page/query-banner";
import { QueryNotice } from "@/components/page/query-notice";
import { listConnections, listConnectors, listProjects } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { displayHealth } from "@/lib/connection-health";
import { connectorVersionLabel } from "@/lib/custom-api";
import { getLocale, getT } from "@/lib/i18n/server";
import { roleReason } from "@/lib/role-reason";
import {
  activeProjectName,
  navigationQuery,
  projectScope,
} from "@/lib/project-scope";
import { requireRouteAccess } from "@/lib/route-access";

import { queryResults } from "./query-results";
import { ConnectedList, type SourceRow } from "./sources-table";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("shell.items");
  return { title: `${t("sources")} · netrics` };
}

interface SourcesPageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The Connected list (spec "List page", plan Task 12): the sources of the
 * active project (the shell's source health stays workspace-wide), as
 * filter tiles, a search and a table, filter and search in the URL
 * (`?filter=&q=`). Adding a source starts at connections/new, whose
 * first step is the connector catalogue.
 *
 * Results that end here leave the URL once handled: a reconnect
 * (`?oauth=reauthorized`), a disconnect (`?disconnected=&provider=`) and
 * a deleted connection whose key others still use (`?keyRemoved=&
 * keyShared=1`) are told once (QueryNotice). What asks the user to act
 * at the provider stays as a dismissible banner with the provider's page
 * (QueryBanner): a disconnect the provider did not confirm, a deleted
 * connection's key to revoke, and an OAuth failure.
 */
export default async function SourcesPage({
  params,
  searchParams,
}: SourcesPageProps) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const access = await requireRouteAccess(
    workspaceId,
    "connections:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;
  const [locale, t, items, workspaceT, viewerHint, dashboardsT] =
    await Promise.all([
      getLocale(),
      getT("sources.connectedList"),
      getT("shell.items"),
      getT("workspace"),
      getT("workspace.viewerHint"),
      getT("dashboardsPage"),
    ]);

  const [{ connections }, { connectors }, { projects }] = await Promise.all([
    listConnections(
      forwarded,
      workspaceId,
      navigationQuery(projectScope(membership.activeProjectId, null)),
    ),
    listConnectors(forwarded),
    listProjects(forwarded, workspaceId),
  ]);
  const projectName = activeProjectName(
    projectScope(membership.activeProjectId, projects),
    projects,
  );
  const canCreate = can(role, "connections:create");
  const rows: SourceRow[] = connections.map((connection) => ({
    id: connection.id,
    name: connection.name,
    connectorId: connection.connectorId,
    connectorName: connection.connectorName,
    version: connectorVersionLabel(connection),
    setupPending: connection.setupPending,
    state: {
      // As the chip says it (#1193): one failed sync is not an outage.
      health: displayHealth(connection.state),
      authState: connection.state.authState,
      lastSuccessAt: connection.state.lastSuccessAt,
      nextDueAt: connection.state.nextDueAt,
      rateLimitedUntil: connection.state.rateLimitedUntil ?? null,
    },
  }));
  // Each listed connector's logo once, not on every row.
  const listed = new Set(rows.map((row) => row.connectorId));
  const logos: Record<string, string> = {};
  for (const connector of connectors)
    if (connector.logo && listed.has(connector.id))
      logos[connector.id] = connector.logo;

  // What ended here (query-results.ts): told once, or a lasting banner.
  const { notices, banners } = queryResults(
    query,
    connectors.flatMap((connector) => connector.authStrategies),
    locale,
  );

  const addHref = `/workspaces/${workspaceId}/connections/new`;
  const description = projectName
    ? `${t("description")} · ${dashboardsT("activeProjectMeta", { project: projectName })}`
    : t("description");

  return (
    <Page width="full">
      {/* The old Sync health anchor; the page lives at …/sync now. */}
      <HashRedirect map={{ "#sync": `/workspaces/${workspaceId}/sync` }} />
      <QueryNotice notices={notices} />
      <PageHeader
        title={items("sources")}
        description={description}
        primaryAction={
          canCreate ? (
            <Button icon="plus" asChild>
              <Link href={addHref}>{t("addSource")}</Link>
            </Button>
          ) : (
            <Button
              icon="plus"
              disabled
              disabledReason={
                roleReason(role, "connections:create", {
                  viewer: viewerHint("text"),
                  other: workspaceT("cannotCreateConnections"),
                }) ?? undefined
              }
            >
              {t("addSource")}
            </Button>
          )
        }
      />
      {banners.map((banner) => (
        <QueryBanner key={banner.param} {...banner} />
      ))}
      <ConnectedList
        workspaceId={workspaceId}
        rows={rows}
        logos={logos}
        canCreate={canCreate}
      />
    </Page>
  );
}
