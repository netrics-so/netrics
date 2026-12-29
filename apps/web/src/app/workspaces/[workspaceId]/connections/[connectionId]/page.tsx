import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { Page } from "@netrics/ui/components/page";
import {
  Breadcrumb,
  PageHeader,
  type PageActions,
} from "@netrics/ui/components/page-header";

import { ConnectionStatusChip } from "@/components/data-area/connection-status-chip";
import { ConnectorMark } from "@/components/data-area/connector-mark";
import { HashRedirect } from "@/components/page/hash-redirect";
import { QueryBanner } from "@/components/page/query-banner";
import { QueryNotice } from "@/components/page/query-notice";
import { RouteTabs } from "@/components/page/route-tabs";
import { tabFromParam } from "@/components/page/tab-param";
import { displayHealth } from "@/lib/connection-health";
import { connectorVersionLabel } from "@/lib/custom-api";
import { getT } from "@/lib/i18n/server";
import { requireRouteAccess } from "@/lib/route-access";
import { ApiUnreachableError, requireSession } from "@/lib/session";

import {
  anchorRedirects,
  CONNECTION_TABS,
  connectionTabHref,
  DEFAULT_CONNECTION_TAB,
  type ConnectionTab,
} from "./anchor-tabs";
import { ConnectionRefresh } from "./connection-refresh";
import { loadConnection, type ConnectionPageData } from "./load-connection";
import { headerReasons } from "./header-reasons";
import { connectionProblem } from "./problem";
import { ProblemBanner } from "./problem-banner";
import { connectionQueryResults } from "./query-results";
import { SyncNowButton, SyncNowProvider } from "./sync-now";
import { DatasetsTab } from "./tabs/datasets";
import { OverviewTab } from "./tabs/overview";
import { SettingsTab } from "./tabs/settings";
import { SyncTab } from "./tabs/sync";
import { waitsForSync } from "./wait-for-sync";

export const dynamic = "force-dynamic";

interface ConnectionPageProps {
  params: Promise<{ workspaceId: string; connectionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

type TabProps = {
  data: ConnectionPageData;
  query: Record<string, string | string[] | undefined>;
};

const TAB_CONTENT: Record<
  ConnectionTab,
  (props: TabProps) => Promise<ReactElement>
> = {
  overview: OverviewTab,
  datasets: DatasetsTab,
  sync: SyncTab,
  settings: SettingsTab,
};

export async function generateMetadata({
  params,
}: ConnectionPageProps): Promise<Metadata> {
  const { workspaceId, connectionId } = await params;
  // Read whatever the layout renders: while the session cannot be checked
  // the layout says "netrics cannot be reached" and the title is the
  // app's own; a redirect to sign in and any other failure go on (#1500).
  let forwarded: Headers;
  try {
    ({ forwarded } = await requireSession());
  } catch (error) {
    if (error instanceof ApiUnreachableError) return {};
    throw error;
  }
  const data = await loadConnection(forwarded, workspaceId, connectionId);
  return data ? { title: `${data.connection.name} · netrics` } : {};
}

/**
 * A source's page (spec "Detail page", plan Task 13): the header with the
 * connector's mark, the name, its state, Sync now and a menu; the one
 * problem banner; and four tabs that are URLs (`?tab=datasets|sync|
 * settings`, Overview without one; an unknown value shows Overview). Only
 * the shown tab is rendered, and only its data is loaded. Old `#anchor`
 * links of the single page open the anchor's tab (HashRedirect).
 *
 * A connection the API does not give this member in this workspace
 * (another workspace's, a deleted one, an id typed by hand) is not
 * found; a role that may not view sources gets the no-access state.
 */
export default async function ConnectionPage({
  params,
  searchParams,
}: ConnectionPageProps) {
  const { workspaceId, connectionId } = await params;
  const query = await searchParams;
  const sourcesPath = `/workspaces/${workspaceId}/sources`;
  const access = await requireRouteAccess(
    workspaceId,
    "connections:view",
    sourcesPath,
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded } = access;
  const data = await loadConnection(forwarded, workspaceId, connectionId);
  if (!data) notFound();

  const [t, items] = await Promise.all([
    getT("sources.connectionPage"),
    getT("shell.items"),
  ]);
  const { connection, connector, detail, basePath, locale } = data;
  const tab = tabFromParam(query.tab, CONNECTION_TABS, DEFAULT_CONNECTION_TAB);
  const Content = TAB_CONTENT[tab];
  const { notices, banners, reconnectFailure } = connectionQueryResults(
    query,
    {
      oauthProvider: connection.oauth?.provider ?? null,
      customApiVersion: connection.customApi?.version ?? null,
      setupPending: connection.setupPending,
      reconnectBanner:
        connectionProblem({
          setupPending: connection.setupPending,
          authState: connection.state.authState,
          customApiUpdate: connection.customApi?.updateAvailable === true,
          historyNote: data.historyNote,
        }) === "reconnect",
    },
    locale,
  );

  // Sync now and the menu: there for everyone, with the reason where
  // they cannot be used (worded by the kind of connection).
  const reasons = headerReasons(
    {
      canUpdate: data.canUpdate,
      canDelete: data.canDelete,
      setupPending: connection.setupPending,
      needsReconnect: data.needsReconnect,
      oauthProvider: connection.oauth?.provider ?? null,
      customApi: connection.customApi !== null,
    },
    locale,
  );
  // From the same rule as data.canReloadHistory (header-reasons.ts):
  // no reason exactly when it can run.
  const historyReason = reasons.reloadHistory ?? undefined;
  // Plain data (PageActionProps): it crosses to the client PageHeader
  // (links, no onClick: a handler needs a Client Component).
  const menuActions: PageActions = [
    detail.history.supportsBackfill && {
      label: t("menu.reloadHistory"),
      icon: "refresh",
      disabled: historyReason !== undefined,
      disabledReason: historyReason,
      render:
        historyReason === undefined ? (
          <Link href={connectionTabHref(basePath, "sync", "history-reload")} />
        ) : undefined,
    },
    {
      label: connection.oauth ? t("menu.disconnect") : t("menu.delete"),
      icon: "trash",
      disabled: reasons.remove !== null,
      disabledReason: reasons.remove ?? undefined,
      render: data.canDelete ? (
        <Link href={connectionTabHref(basePath, "settings", "danger-zone")} />
      ) : undefined,
    },
  ];
  const logo = connector?.logo ?? null;

  return (
    <SyncNowProvider
      workspaceId={data.workspaceId}
      connectionId={connection.id}
      connectionName={connection.name}
      disabledReason={reasons.sync}
    >
      <Page width="full">
        <ConnectionRefresh
          active={waitsForSync({
            setupPending: connection.setupPending,
            loginMissing: connection.customApi?.loginMissing ?? false,
            health: connection.state.health,
            backfill: detail.history.backfill,
            runs: detail.syncRuns,
          })}
        />
        {/* After QueryNotice: a told result has left the URL by then;
            the other parameters go along to the anchor's tab. */}
        <QueryNotice notices={notices} />
        <HashRedirect map={anchorRedirects(basePath, tab)} keepQuery />
        <PageHeader
          breadcrumb={
            <Breadcrumb
              label={t("breadcrumbLabel")}
              items={[
                <Link key="sources" href={sourcesPath}>
                  {items("sources")}
                </Link>,
              ]}
            />
          }
          icon={<ConnectorMark name={connection.connectorName} logo={logo} />}
          title={connection.name}
          status={
            <ConnectionStatusChip
              health={displayHealth(connection.state)}
              setupPending={connection.setupPending}
              rateLimitedUntil={connection.state.rateLimitedUntil ?? null}
              connectorName={connection.connectorName}
            />
          }
          description={`${connection.connectorName} ${connectorVersionLabel(connection)}`}
          primaryAction={<SyncNowButton />}
          menuActions={menuActions}
          moreLabel={t("moreActions")}
        />
        {banners.map((banner) => (
          <QueryBanner key={banner.param} {...banner} />
        ))}
        <ProblemBanner
          data={data}
          tab={tab}
          reconnectFailure={reconnectFailure}
        />
        <RouteTabs
          label={t("tabsLabel")}
          current={tab}
          tabs={CONNECTION_TABS.map((each) => ({
            tab: each,
            label: t(`tabs.${each}`),
            href: connectionTabHref(basePath, each),
            loading: t("tabLoading", { tab: t(`tabs.${each}`) }),
          }))}
        />
        <Content data={data} query={query} />
      </Page>
    </SyncNowProvider>
  );
}
