"use client";

import type { ConnectionDetail } from "@netrics/contracts";

import { ConnectOAuthButton } from "./connect-oauth-button";
import { useLocale, useT } from "@/lib/i18n/client";
import { providerName, reauthorizationCopy } from "@/lib/oauth-connection";

/**
 * The banner of an OAuth connection whose grant stopped working
 * (needs_reauthorization, ADR 0012), with "Reconnect <provider>" for roles
 * that may update connections.
 */
export function ReconnectBanner({
  workspaceId,
  connection,
  canUpdate,
  returnPath,
}: {
  workspaceId: string;
  connection: ConnectionDetail;
  canUpdate: boolean;
  returnPath: string;
}) {
  const locale = useLocale();
  const t = useT("connections.oauth");
  if (
    connection.state.authState !== "needs_reauthorization" ||
    !connection.oauth
  ) {
    return null;
  }
  const { provider } = connection.oauth;
  const copy = reauthorizationCopy(
    connection.state.authReason,
    locale,
    provider,
  );
  return (
    <div className="error page-alert" role="alert">
      <p>
        <strong>{copy.title}</strong> {copy.detail}
      </p>
      {canUpdate ? (
        <ConnectOAuthButton
          workspaceId={workspaceId}
          connectorId={connection.connectorId}
          provider={provider}
          connectionId={connection.id}
          returnPath={returnPath}
          offerAccountChange
        />
      ) : (
        <p>{t("askToReconnect")}</p>
      )}
    </div>
  );
}

/**
 * The notice of a working OAuth connection whose grant lacks scopes the
 * connector asks for but does not need (#987: Google Play's contact
 * websites): it keeps working, and one reconnect adds them.
 */
export function OptionalScopesBanner({
  workspaceId,
  connection,
  canUpdate,
  returnPath,
}: {
  workspaceId: string;
  connection: ConnectionDetail;
  canUpdate: boolean;
  returnPath: string;
}) {
  const t = useT("connections.oauth");
  if (
    connection.state.authState === "needs_reauthorization" ||
    !connection.oauth?.missingOptionalScopes?.length
  )
    return null;
  const { provider } = connection.oauth;
  return (
    <div className="notice page-alert" role="status">
      <p>
        <strong>{t("websiteMatching.title")}</strong>{" "}
        {t("websiteMatching.detail", { name: providerName(provider) })}
      </p>
      {canUpdate ? (
        <ConnectOAuthButton
          workspaceId={workspaceId}
          connectorId={connection.connectorId}
          provider={provider}
          connectionId={connection.id}
          returnPath={returnPath}
        />
      ) : (
        <p>{t("askToReconnect")}</p>
      )}
    </div>
  );
}
