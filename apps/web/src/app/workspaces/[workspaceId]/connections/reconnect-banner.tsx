"use client";

import type { ConnectionDetail } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";

import { ConnectOAuthButton } from "./connect-oauth-button";
import { useLocale, useT } from "@/lib/i18n/client";
import { reauthorizationCopy } from "@/lib/oauth-connection";

/**
 * The banner of an OAuth connection whose grant stopped working
 * (needs_reauthorization, ADR 0012), with "Reconnect <provider>" for roles
 * that may update connections. For the "new connection" page, which
 * finishes a setup outside the connection's own page; there the page's
 * problem banner says it (one message per problem), and FinishSetup
 * holds no banner of its own.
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
    <Banner tone="error" role="alert" title={copy.title}>
      <p className="m-0">{copy.detail}</p>
      {canUpdate ? (
        <div className="mt-2 flex flex-col gap-2">
          <ConnectOAuthButton
            workspaceId={workspaceId}
            connectorId={connection.connectorId}
            provider={provider}
            connectionId={connection.id}
            returnPath={returnPath}
            offerAccountChange
          />
        </div>
      ) : (
        <p className="m-0">{t("askToReconnect")}</p>
      )}
    </Banner>
  );
}
