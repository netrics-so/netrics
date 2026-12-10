import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { HashRedirect } from "@/components/data-area/hash-redirect";
import {
  QueryNotice,
  type QueryNoticeEntry,
} from "@/components/data-area/query-notice";
import { DataRouteNoAccess } from "@/components/data-area/route-states";
import {
  listConnections,
  listConnectors,
  listProjects,
  listWorkspaces,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { connectorVersionLabel } from "@/lib/custom-api";
import { getLocale, getT } from "@/lib/i18n/server";
import {
  oauthOutcomeMessage,
  parseDisconnected,
  parseOAuthOutcome,
  providerName,
  revocationMessage,
} from "@/lib/oauth-connection";
import {
  activeProjectName,
  navigationQuery,
  projectScope,
} from "@/lib/project-scope";
import { requireSession } from "@/lib/session";
import { APPLE_ADS_PROVIDER, parseKeyRemoved } from "@/lib/signed-key";

import { parseSourceQuery } from "./source-filters";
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

/** The provider the OAuth outcomes on this page speak of. */
const OAUTH_PROVIDER = "google";

/**
 * The Connected list (spec "List page", plan Task 12): the sources of the
 * active project (the shell's source health stays workspace-wide), as
 * filter tiles, a search and a table, filter and search in the URL
 * (`?filter=&q=`). Adding a source starts at connections/new, whose
 * first step is the connector catalogue.
 *
 * Results that end here are told once as notices and leave the URL
 * (QueryNotice): a reconnect (`?oauth=reauthorized`), a disconnect
 * (`?disconnected=&provider=`) and a deleted connection's key
 * (`?keyRemoved=&keyShared=`). An OAuth failure stays a banner, with its
 * detail, until the next navigation.
 */
export default async function SourcesPage({
  params,
  searchParams,
}: SourcesPageProps) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const { forwarded } = await requireSession();
  const [locale, t, items, workspaceT, viewerHint, dashboardsT] =
    await Promise.all([
      getLocale(),
      getT("sources.connectedList"),
      getT("shell.items"),
      getT("workspace"),
      getT("workspace.viewerHint"),
      getT("dashboardsPage"),
    ]);

  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  const role = membership.role;
  if (!can(role, "connections:view"))
    return (
      <DataRouteNoAccess backHref={workspacePath(workspaceId)} role={role} />
    );

  const [{ connections }, { connectors }, { projects }] = await Promise.all([
    listConnections(
      forwarded,
      workspaceId,
      navigationQuery(projectScope(membership.activeProjectId, [])),
    ),
    listConnectors(forwarded),
    listProjects(forwarded, workspaceId),
  ]);
  const projectName = activeProjectName(
    projectScope(membership.activeProjectId, projects),
    projects,
  );
  const canCreate = can(role, "connections:create");
  const byId = new Map(
    connectors.map((connector) => [connector.id, connector]),
  );
  const rows: SourceRow[] = connections.map((connection) => ({
    id: connection.id,
    name: connection.name,
    connectorName: connection.connectorName,
    version: connectorVersionLabel(connection),
    logo: byId.get(connection.connectorId)?.logo ?? null,
    setupPending: connection.setupPending,
    state: {
      health: connection.state.health,
      authState: connection.state.authState,
      lastSuccessAt: connection.state.lastSuccessAt,
      nextDueAt: connection.state.nextDueAt,
      rateLimitedUntil: connection.state.rateLimitedUntil ?? null,
    },
  }));

  // What ended here, told once.
  const notices: QueryNoticeEntry[] = [];
  const outcome = parseOAuthOutcome(query.oauth);
  const outcomeText = oauthOutcomeMessage(outcome, locale, OAUTH_PROVIDER);
  const oauthName = providerName(OAUTH_PROVIDER);
  if (outcome === "reauthorized" && outcomeText)
    notices.push({
      param: "oauth",
      value: "reauthorized",
      kind: "success",
      title: t("notices.reauthorized", { name: oauthName }),
      detail: outcomeText.text,
    });
  const revocation = parseDisconnected(query);
  if (revocation) {
    const name = providerName(revocation.provider);
    notices.push({
      param: "disconnected",
      companions: ["provider"],
      kind: revocation.status === "failed" ? "error" : "success",
      title:
        revocation.status === "failed"
          ? t("notices.disconnectUnconfirmed", { name })
          : t("notices.disconnected", { name }),
      detail: revocationMessage(revocation, locale).text,
    });
  }
  const keyRemoved = parseKeyRemoved(query);
  const removedKey = keyRemoved
    ? connectors
        .flatMap((connector) => connector.authStrategies)
        .find(
          (strategy) =>
            strategy.strategy === "signed-key" &&
            strategy.provider === keyRemoved,
        )
    : undefined;
  if (removedKey)
    notices.push({
      param: "keyRemoved",
      companions: ["keyShared"],
      kind: "success",
      title: t("notices.keyRemoved"),
      detail:
        removedKey.provider === APPLE_ADS_PROVIDER
          ? query.keyShared === "1"
            ? workspaceT("keyRemovedShared")
            : workspaceT("keyRemovedAppleAds")
          : removedKey.providerName
            ? workspaceT("keyRemoved", { name: removedKey.providerName })
            : workspaceT("keyRemovedUnnamed"),
    });
  const oauthFailure =
    outcome !== null && outcomeText?.tone === "error" ? outcomeText : null;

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
                role === "viewer"
                  ? viewerHint("text")
                  : workspaceT("cannotCreateConnections")
              }
            >
              {t("addSource")}
            </Button>
          )
        }
      />
      {oauthFailure ? (
        <Banner
          tone="error"
          role="alert"
          title={t("notices.oauthFailed", { name: oauthName })}
        >
          {oauthFailure.text}
        </Banner>
      ) : null}
      <ConnectedList
        workspaceId={workspaceId}
        rows={rows}
        initial={parseSourceQuery(query)}
        canCreate={canCreate}
      />
    </Page>
  );
}
