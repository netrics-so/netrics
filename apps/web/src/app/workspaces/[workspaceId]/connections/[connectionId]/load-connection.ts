import { cache } from "react";

import type {
  ConnectionDetailResponse,
  ConnectorCatalogEntry,
  CustomApiVersionResponse,
} from "@netrics/contracts";
import {
  can,
  localizedProviderFailure,
  type Locale,
  type WorkspaceRole,
} from "@netrics/domain";

import {
  getConnection,
  getCustomApiDefinitionVersion,
  listConnectors,
  listWorkspaces,
} from "@/lib/api";
import { getLocale } from "@/lib/i18n/server";
import { SEARCH_CONSOLE_CONNECTOR_ID } from "@/lib/oauth-connection";
import { requireSession } from "@/lib/session";
import {
  APP_STORE_CONNECT_CONNECTOR_ID,
  APPLE_ADS_CONNECTOR_ID,
  signedKeyStrategyOf,
  type SignedKeyStrategy,
} from "@/lib/signed-key";

import { canReloadHistory } from "./header-reasons";
import { historyNotice, type HistoryNotice } from "./history-notice";

/*
 * What every tab of a connection's page needs (plan Task 13): the
 * member's role, the connection with its runs and history, its
 * connector, a custom API's pinned version, and the facts the frame and
 * the tabs derive from them alike. Each tab file loads its own extra
 * data (observations, retention, projects) only when it is shown.
 */

export type ConnectionPageData = {
  workspaceId: string;
  /** `/workspaces/<id>/connections/<id>`: the Overview tab's URL. */
  basePath: string;
  role: WorkspaceRole;
  /** The member's active project (a new ad account starts there). */
  activeProjectId: string | null;
  locale: Locale;
  detail: ConnectionDetailResponse;
  connection: ConnectionDetailResponse["connection"];
  connector: ConnectorCatalogEntry | undefined;
  /** A custom API connection's pinned version (#808), else null. */
  pinnedVersion: CustomApiVersionResponse | null;
  canUpdate: boolean;
  canDelete: boolean;
  /** Raw observations are any metric's values (#1015): editors and up. */
  canReadData: boolean;
  authFailed: boolean;
  /** A sync can only fail until the grant is reconnected. */
  needsReconnect: boolean;
  /** The provider's refusal in the viewer's language when known (#795). */
  authMessage: string | undefined;
  /** A connection with an uploaded key (ADR 0014). */
  keyStrategy: SignedKeyStrategy | null;
  /** The key's provider ("App Store Connect"), or the connector's name. */
  keyName: string;
  appStore: boolean;
  appleAds: boolean;
  searchConsole: boolean;
  /** The stores choose their apps with their own settings. */
  storeConnection: boolean;
  canReloadHistory: boolean;
  historyNote: HistoryNotice | null;
};

const GOOGLE_PLAY_CONNECTOR_ID = "google-play";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The session once per request: the page, its metadata and the shown
 * tab share its forwarded headers, so the loads below are shared too.
 */
export const connectionSession = cache(requireSession);

/** The workspaces once per request: the page and the loader share it. */
const workspacesOf = cache((forwarded: Headers) => listWorkspaces(forwarded));

/** The member's place in the workspace, or undefined for a non-member. */
export async function connectionMembership(
  forwarded: Headers,
  workspaceId: string,
) {
  const { workspaces } = await workspacesOf(forwarded);
  return workspaces.find((w) => w.id === workspaceId);
}

/**
 * The connection's page data, or null when there is nothing to show: a
 * non-member, an id that is not a connection id, or a connection the API
 * does not return to this member in this workspace (another workspace's,
 * a deleted one). The API answers with the workspace's own rows only.
 */
export const loadConnection = cache(async function loadConnection(
  forwarded: Headers,
  workspaceId: string,
  connectionId: string,
): Promise<ConnectionPageData | null> {
  if (!UUID.test(connectionId)) return null;
  const [locale, membership, detail, { connectors }] = await Promise.all([
    getLocale(),
    connectionMembership(forwarded, workspaceId),
    getConnection(forwarded, workspaceId, connectionId),
    listConnectors(forwarded),
  ]);
  if (!membership || !detail) return null;
  const role = membership.role;
  const { connection, syncRuns, history } = detail;
  const customApi = connection.customApi;
  const pinnedVersion = customApi
    ? await getCustomApiDefinitionVersion(
        forwarded,
        workspaceId,
        customApi.definitionId,
        customApi.version,
      )
    : null;
  const connector = connectors.find((c) => c.id === connection.connectorId);
  const canUpdate = can(role, "connections:update");
  const authFailed = connection.state.authState === "auth_failed";
  const needsReconnect = connection.state.authState === "needs_reauthorization";
  const authRun = syncRuns.find((run) => run.errorClass === "auth");
  const recorded = authRun?.errorMessage;
  const authMessage = recorded
    ? (localizedProviderFailure(
        { code: authRun?.errorCode, message: recorded },
        locale,
      ) ?? recorded)
    : undefined;
  const keyStrategy = connection.oauth ? null : signedKeyStrategyOf(connector);
  const appStore = connection.connectorId === APP_STORE_CONNECT_CONNECTOR_ID;
  // The one rule for Reload history (header-reasons.ts).
  const canReload = canReloadHistory(
    {
      canUpdate,
      canDelete: can(role, "connections:delete"),
      setupPending: connection.setupPending,
      needsReconnect,
      oauthProvider: connection.oauth?.provider ?? null,
      customApi: customApi !== null,
    },
    history.supportsBackfill,
  );
  return {
    workspaceId,
    basePath: `/workspaces/${workspaceId}/connections/${connection.id}`,
    role,
    activeProjectId: membership.activeProjectId,
    locale,
    detail,
    connection,
    connector,
    pinnedVersion,
    canUpdate,
    canDelete: can(role, "connections:delete"),
    canReadData: can(role, "data:explore"),
    authFailed,
    needsReconnect,
    authMessage,
    keyStrategy,
    keyName: keyStrategy?.providerName ?? connection.connectorName,
    appStore,
    appleAds: connection.connectorId === APPLE_ADS_CONNECTOR_ID,
    searchConsole: connection.connectorId === SEARCH_CONSOLE_CONNECTOR_ID,
    storeConnection:
      appStore || connection.connectorId === GOOGLE_PLAY_CONNECTOR_ID,
    canReloadHistory: canReload,
    // History status (#617, #787): see historyNotice.
    historyNote: historyNotice(history, {
      setupPending: connection.setupPending,
      canReload,
    }),
  };
});
