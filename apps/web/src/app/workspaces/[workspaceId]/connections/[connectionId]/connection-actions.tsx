"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import {
  apiErrorMessage,
  deleteConnection,
  triggerConnectionSync,
} from "@/lib/api";
import { disconnectQuery, providerName } from "@/lib/oauth-connection";
import { listNames } from "@/lib/apple-ads";
import { APPLE_ADS_PROVIDER, keyRemovedQuery } from "@/lib/signed-key";
import { useRegisterCommands } from "@/lib/commands/registry";
import { useLocale, useT } from "@/lib/i18n/client";

interface ConnectionActionsProps {
  workspaceId: string;
  connectionId: string;
  connectionName: string;
  /** The OAuth provider the connection is authorized at, if any. */
  oauthProvider: string | null;
  /** The uploaded key of a signed-key connection (ADR 0014), if any. */
  signedKey?: {
    provider: string;
    providerName: string;
    revokeUrl: string | null;
    keyId: string | null;
    /** Other connections storing the same key (#375). */
    sharedWith?: readonly string[];
  } | null;
  canSync: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

export function ConnectionActions({
  workspaceId,
  connectionId,
  connectionName,
  oauthProvider,
  signedKey = null,
  canSync,
  canUpdate,
  canDelete,
}: ConnectionActionsProps) {
  const locale = useLocale();
  const t = useT("connections.actions");
  const ads = useT("connections.appleAds");
  const shared = signedKey?.sharedWith ?? [];
  // A public key the user pasted in Apple Ads: remove it there, unless
  // another connection still uses the same key (#375).
  const publicKey = signedKey?.provider === APPLE_ADS_PROVIDER;
  const common = useT("common");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSyncNow() {
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      await triggerConnectionSync(workspaceId, connectionId);
      setNotice(t("syncQueued"));
      router.refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  // The same in the command palette while this page is open (spec
  // "Command palette": a page adds its own commands), and only while the
  // button could be pressed (not while something runs or a removal is
  // being confirmed). onSyncNow reports its own outcome on the page.
  const canSyncNow = canUpdate && canSync && !pending && !confirming;
  const syncLabel = t("paletteSyncNow", { name: connectionName });
  const onSyncNowRef = useRef(onSyncNow);
  onSyncNowRef.current = onSyncNow;
  useRegisterCommands(
    useMemo(
      () =>
        canSyncNow
          ? [
              {
                id: "page:sync-connection",
                group: "actions" as const,
                label: syncLabel,
                icon: "refresh" as const,
                run: () => onSyncNowRef.current(),
              },
            ]
          : [],
      [canSyncNow, syncLabel],
    ),
  );

  async function onDelete() {
    setError(null);
    setPending(true);
    try {
      const result = await deleteConnection(workspaceId, connectionId);
      // Sources says what happened at the provider, or for an
      // uploaded key that it is still valid there until revoked.
      router.push(
        result.revocation
          ? `/workspaces/${workspaceId}/sources?${disconnectQuery(result.revocation)}`
          : signedKey
            ? `/workspaces/${workspaceId}/sources?${keyRemovedQuery(signedKey.provider, shared.length > 0)}`
            : `/workspaces/${workspaceId}/sources`,
      );
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      setPending(false);
    }
  }

  if (!canUpdate && !canDelete) {
    return null;
  }

  const name = oauthProvider ? providerName(oauthProvider) : null;

  return (
    <>
      <div className="actions">
        {canUpdate && canSync ? (
          <button
            type="button"
            disabled={pending || confirming}
            onClick={onSyncNow}
          >
            {t("syncNow")}
          </button>
        ) : null}
        {canDelete && !confirming ? (
          <button
            type="button"
            className="danger"
            disabled={pending}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
          >
            {name ? t("disconnect") : t("deleteConnection")}
          </button>
        ) : null}
      </div>
      {confirming ? (
        <div
          className="confirm-panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby="disconnect-title"
        >
          <h3 id="disconnect-title">
            {name
              ? t("confirmDisconnect", { name: connectionName })
              : t("confirmDelete", { name: connectionName })}
          </h3>
          <p>{t("removesData")}</p>
          {name ? (
            <p className="muted">{t("removesAccess", { name })}</p>
          ) : null}
          {signedKey && publicKey ? (
            <p className="muted">
              {shared.length > 0
                ? ads("deleteHintShared", { names: listNames(shared, locale) })
                : ads("deleteHint")}
            </p>
          ) : signedKey ? (
            <p className="muted">
              {signedKey.keyId
                ? t("deletesKeyCopyId", {
                    name: signedKey.providerName,
                    keyId: signedKey.keyId,
                  })
                : t("deletesKeyCopy", { name: signedKey.providerName })}
              {signedKey.revokeUrl ? (
                <>
                  {" "}
                  <a
                    href={signedKey.revokeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("apiKeys")} ↗
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={pending}
              onClick={onDelete}
            >
              {pending
                ? common("removing")
                : name
                  ? t("disconnect")
                  : common("delete")}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              {common("cancel")}
            </button>
          </div>
        </div>
      ) : null}
      {notice ? <div className="notice">{notice}</div> : null}
      {error ? <div className="error">{error}</div> : null}
    </>
  );
}
