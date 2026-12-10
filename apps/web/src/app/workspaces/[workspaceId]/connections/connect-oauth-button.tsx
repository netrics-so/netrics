"use client";

import { useState } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";

import { apiErrorMessage, startOAuthAuthorization } from "@/lib/api";
import { oauthStartRequest, providerName } from "@/lib/oauth-connection";
import { useLocale, useT } from "@/lib/i18n/client";

interface ConnectOAuthButtonProps {
  workspaceId: string;
  connectorId: string;
  provider: string;
  /** Reauthorize this connection instead of connecting a new one. */
  connectionId?: string;
  /** App path the provider returns to (validated by the API). */
  returnPath: string;
  /** The project a new connection starts in (the active one, #589). */
  projectId?: string | null;
  /** Offer "Use a different account" (reauthorization only). */
  offerAccountChange?: boolean;
  primary?: boolean;
}

/**
 * Starts an OAuth authorization and sends the browser to the provider. A
 * JSON call plus window.location, never a form post: the CSP's form-action
 * 'self' would block a form redirect to the provider (ADR 0012).
 */
export function ConnectOAuthButton({
  workspaceId,
  connectorId,
  provider,
  connectionId,
  returnPath,
  projectId = null,
  offerAccountChange = false,
  primary = true,
}: ConnectOAuthButtonProps) {
  const locale = useLocale();
  const t = useT("connections.oauthButton");
  const name = providerName(provider);
  const [otherAccount, setOtherAccount] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setError(null);
    setPending(true);
    try {
      const { authorizationUrl } = await startOAuthAuthorization(
        workspaceId,
        oauthStartRequest({
          connectorId,
          returnPath,
          ...(connectionId ? { connectionId } : {}),
          allowAccountChange: otherAccount,
          projectId,
        }),
      );
      window.location.assign(authorizationUrl);
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      setPending(false);
    }
  }

  return (
    <>
      {offerAccountChange ? (
        <Checkbox
          checked={otherAccount}
          onCheckedChange={setOtherAccount}
          disabled={pending}
          label={t("otherAccount", { name })}
          description={t("otherAccountHint", { name })}
        />
      ) : null}
      <Actions>
        <Button
          variant={primary ? "primary" : "secondary"}
          loading={pending}
          onClick={onClick}
        >
          {pending
            ? t("opening", { name })
            : connectionId
              ? t("reconnect", { name })
              : t("connect", { name })}
        </Button>
      </Actions>
      {error ? <Banner tone="error" role="alert" title={error} /> : null}
    </>
  );
}
