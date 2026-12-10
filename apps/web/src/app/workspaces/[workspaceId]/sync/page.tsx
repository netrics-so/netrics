import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { DataRouteNoAccess } from "@/components/data-area/route-states";
import { UrlStateProvider } from "@/components/data-area/use-url-state";
import {
  listConnections,
  listWorkspaceSyncRuns,
  listWorkspaces,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";

import { parseSyncFilters, syncHref } from "./sync-filters";
import { SyncRunsTable, SyncTiles, SyncToolbar } from "./sync-runs-table";

export const dynamic = "force-dynamic";

/** Runs per page. */
const PAGE_SIZE = 25;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("shell.items");
  return { title: `${t("syncHealth")} · netrics` };
}

interface SyncPageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Sync health (spec "Sync health"): the workspace's sync runs of one
 * period (24 hours, 7 or 30 days), counted in tiles and listed newest
 * first, narrowed by result and source and paged, all of it in the URL.
 * Tiles and table count the same runs (`range` of the API). Workspace-wide
 * like the bell: a failing source in another project still counts. The
 * server clamps what only the data decides: a page past the last
 * redirects to the last, a source that is not one of the workspace's is
 * dropped by redirect.
 */
export default async function SyncHealthPage({
  params,
  searchParams,
}: SyncPageProps) {
  const { workspaceId } = await params;
  const filters = parseSyncFilters(await searchParams);
  const { forwarded } = await requireSession();
  const [t, items, locale] = await Promise.all([
    getT("sources.syncHealth"),
    getT("shell.items"),
    getLocale(),
  ]);

  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  if (!can(membership.role, "connections:view"))
    return (
      <DataRouteNoAccess
        backHref={workspacePath(workspaceId)}
        role={membership.role}
      />
    );

  const [{ connections }, data] = await Promise.all([
    listConnections(forwarded, workspaceId),
    listWorkspaceSyncRuns(forwarded, workspaceId, {
      page: filters.page,
      pageSize: PAGE_SIZE,
      result: filters.result === "all" ? undefined : filters.result,
      connectionId: filters.source ?? undefined,
      range: filters.range,
    }),
  ]);
  if (
    filters.source !== null &&
    !connections.some((connection) => connection.id === filters.source)
  )
    redirect(syncHref(workspaceId, { ...filters, source: null }));
  const pageCount = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  if (filters.page > pageCount)
    redirect(syncHref(workspaceId, { ...filters, page: pageCount }));

  const collator = new Intl.Collator(locale);
  const sources = connections
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => collator.compare(a.name, b.name));
  const hasSources = sources.length > 0;

  return (
    <Page width="full">
      <PageHeader title={items("syncHealth")} description={t("description")} />
      <UrlStateProvider>
        {hasSources ? (
          <>
            <SyncTiles summary={data.summary} filters={filters} />
            <SyncToolbar
              filters={filters}
              sources={sources}
              total={data.total}
            />
          </>
        ) : null}
        <SyncRunsTable
          workspaceId={workspaceId}
          runs={data.runs}
          filters={filters}
          total={data.total}
          pageSize={PAGE_SIZE}
          state={
            hasSources
              ? {
                  kind: "runs",
                  filtered: filters.result !== "all" || filters.source !== null,
                }
              : {
                  kind: "no-sources",
                  canCreate: can(membership.role, "connections:create"),
                }
          }
        />
      </UrlStateProvider>
    </Page>
  );
}
