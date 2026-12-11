"use client";

import type {
  ConnectionDetail,
  ConnectorCatalogEntry,
} from "@netrics/contracts";
import { Card } from "@netrics/ui/components/card";

import { EditConnectionForm } from "./[connectionId]/edit-connection-form";
import { ConnectOAuthButton } from "./connect-oauth-button";
import { StoreConnectionSettings } from "./store-connection-settings";
import { SearchConsoleSettings } from "./search-console-settings";
import { useT } from "@/lib/i18n/client";
import { SEARCH_CONSOLE_CONNECTOR_ID } from "@/lib/oauth-connection";

/**
 * "Finish setup" for a connection created by an OAuth callback (ADR
 * 0012), or created without its settings: it holds the sign-in but not
 * its settings yet, and is not scheduled until they are saved. A Card
 * (`#finish-setup`) with the form that finishes it.
 *
 * The problem itself (setup pending, a grant to reconnect, a role that
 * cannot finish it) is told once, by the page's problem banner (or, on
 * the "new connection" page, by the ReconnectBanner above it): this card
 * shows only the form and its own results. Where the grant must be
 * reconnected first, the reconnect button comes before the form. A role
 * that may not change sources sees the account and no form.
 */
export function FinishSetup({
  workspaceId,
  connection,
  connector,
  canUpdate,
  returnPath,
  headingLevel = 2,
  reconnect: offerReconnect = true,
  finishedHref,
}: {
  workspaceId: string;
  connection: ConnectionDetail;
  connector: ConnectorCatalogEntry | undefined;
  canUpdate: boolean;
  /** Where a reconnect returns to. */
  returnPath: string;
  headingLevel?: 2 | 3;
  /**
   * Offer the reconnect before the form (default). Off where a banner
   * above already offers it (the "new connection" page's ReconnectBanner):
   * one Reconnect button per page.
   */
  reconnect?: boolean;
  /** Where the finished setup goes (Add source's done step). */
  finishedHref?: string;
}) {
  const t = useT("connections.finishSetup");
  const oauth = connection.oauth;
  const reconnect =
    offerReconnect &&
    oauth !== null &&
    connection.state.authState === "needs_reauthorization";
  return (
    <Card
      id="finish-setup"
      title={t("title")}
      description={
        oauth?.accountEmail
          ? t("connectedAs", { email: oauth.accountEmail })
          : t("nothingSynced")
      }
      headingLevel={headingLevel}
    >
      {!canUpdate ? null : (
        <>
          {reconnect ? (
            <ConnectOAuthButton
              workspaceId={workspaceId}
              connectorId={connection.connectorId}
              provider={oauth.provider}
              connectionId={connection.id}
              returnPath={returnPath}
              offerAccountChange
            />
          ) : null}
          {connection.connectorId === SEARCH_CONSOLE_CONNECTOR_ID ? (
            <SearchConsoleSettings
              workspaceId={workspaceId}
              connection={connection}
              connectorName={connector?.name ?? connection.connectorName}
              mode="finish"
              {...(finishedHref ? { finishedHref } : {})}
            />
          ) : connector?.supportsResourceSelection ? (
            <StoreConnectionSettings
              workspaceId={workspaceId}
              connection={connection}
              connector={connector}
              mode="finish"
              {...(finishedHref ? { finishedHref } : {})}
            />
          ) : (
            <EditConnectionForm
              workspaceId={workspaceId}
              connection={connection}
              connector={connector}
              mode="finish"
              {...(finishedHref ? { finishedHref } : {})}
            />
          )}
        </>
      )}
    </Card>
  );
}
