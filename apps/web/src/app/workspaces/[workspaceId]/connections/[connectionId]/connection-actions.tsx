"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import type { ConnectionDatasetImpact } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";

import { useConfirmation } from "@/components/confirm-dialog";
import {
  apiErrorMessage,
  connectionDatasetImpact,
  deleteConnection,
} from "@/lib/api";
import { listNames } from "@/lib/apple-ads";
import { useLocale, useT } from "@/lib/i18n/client";
import { disconnectQuery, providerName } from "@/lib/oauth-connection";
import { APPLE_ADS_PROVIDER, keyRemovedQuery } from "@/lib/signed-key";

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
  canDelete: boolean;
  /** The connection's datasets: the question names what reads them. */
  datasetKeys?: readonly string[];
}

/** The impact endpoint takes at most this many datasets at once. */
const IMPACT_BATCH = 20;

/** What reads the datasets, merged over batches; null when unknown. */
async function impactOf(
  workspaceId: string,
  connectionId: string,
  keys: readonly string[],
): Promise<Pick<ConnectionDatasetImpact, "dashboards" | "screens"> | null> {
  if (keys.length === 0) return null;
  try {
    const batches = await Promise.all(
      Array.from({ length: Math.ceil(keys.length / IMPACT_BATCH) }, (_, i) =>
        connectionDatasetImpact(
          workspaceId,
          connectionId,
          keys.slice(i * IMPACT_BATCH, (i + 1) * IMPACT_BATCH),
        ),
      ),
    );
    const byId = <T extends { id: string }>(items: T[]) => [
      ...new Map(items.map((item) => [item.id, item])).values(),
    ];
    return {
      dashboards: byId(batches.flatMap((batch) => batch.dashboards)),
      screens: byId(batches.flatMap((batch) => batch.screens)),
    };
  } catch {
    // The question still asks, without the list.
    return null;
  }
}

/**
 * The danger zone of a connection's Settings (plan Task 16): what
 * disconnecting or deleting removes, and the button that does it behind
 * a type-to-confirm question (useConfirmation) naming the source, what
 * else goes with it (the dashboards and screens that show its data, as
 * far as the API tells) and, for an uploaded key, that it stays valid at
 * the provider. Afterwards the Connected list says what happened
 * (`?disconnected=`, `?keyRemoved=`, `?deleted=1`). Nothing for a role
 * that may not delete. "Sync now" is the page header's (sync-now.tsx).
 */
export function ConnectionActions({
  workspaceId,
  connectionId,
  connectionName,
  oauthProvider,
  signedKey = null,
  canDelete,
  datasetKeys = [],
}: ConnectionActionsProps) {
  const locale = useLocale();
  const t = useT("connections.actions");
  const s = useT("sources.connectionPage.settings");
  const ads = useT("connections.appleAds");
  const common = useT("common");
  const router = useRouter();
  const { ask, dialog } = useConfirmation();
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const shared = signedKey?.sharedWith ?? [];
  // A public key the user pasted in Apple Ads: remove it there, unless
  // another connection still uses the same key (#375).
  const publicKey = signedKey?.provider === APPLE_ADS_PROVIDER;

  if (!canDelete) return null;

  const name = oauthProvider ? providerName(oauthProvider) : null;
  const keyText = signedKey
    ? publicKey
      ? shared.length > 0
        ? ads("deleteHintShared", { names: listNames(shared, locale) })
        : ads("deleteHint")
      : signedKey.keyId
        ? t("deletesKeyCopyId", {
            name: signedKey.providerName,
            keyId: signedKey.keyId,
          })
        : t("deletesKeyCopy", { name: signedKey.providerName })
    : null;
  const what = [
    t("removesData"),
    name ? t("removesAccess", { name }) : null,
    keyText,
  ].filter((line): line is string => line !== null);

  async function remove() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setPending(true);
    try {
      const impact = await impactOf(workspaceId, connectionId, datasetKeys);
      const affected = [
        impact && impact.dashboards.length > 0
          ? s("impactDashboards", {
              count: impact.dashboards.length,
              names: listNames(
                impact.dashboards.map((dashboard) => dashboard.name),
                locale,
              ),
            })
          : null,
        impact && impact.screens.length > 0
          ? s("impactScreens", {
              count: impact.screens.length,
              names: listNames(
                impact.screens.map((screen) => screen.name),
                locale,
              ),
            })
          : null,
      ].filter((line): line is string => line !== null);
      const confirmed = await ask({
        title: name
          ? t("confirmDisconnect", { name: connectionName })
          : t("confirmDelete", { name: connectionName }),
        text: [...affected, ...what].join(" "),
        confirm: name ? t("disconnect") : common("delete"),
        cancel: common("cancel"),
        destructive: true,
        typeToConfirm: {
          expected: connectionName,
          label: s("typeName", { name: connectionName }),
        },
      });
      if (!confirmed) {
        busy.current = false;
        setPending(false);
        return;
      }
      const result = await deleteConnection(workspaceId, connectionId);
      // The Connected list says what happened at the provider, or for an
      // uploaded key that it stays valid there until revoked.
      router.push(
        `/workspaces/${workspaceId}/sources?${
          result.revocation
            ? disconnectQuery(result.revocation)
            : signedKey
              ? keyRemovedQuery(signedKey.provider, shared.length > 0)
              : "deleted=1"
        }`,
      );
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card
      id="danger-zone"
      tone="danger"
      title={s("dangerTitle")}
      description={what.join(" ")}
      headingLevel={2}
    >
      {signedKey?.revokeUrl && !publicKey ? (
        <p className="m-0 text-[13px] leading-5">
          <a href={signedKey.revokeUrl} target="_blank" rel="noreferrer">
            {s("openKeys", { name: signedKey.providerName })}
          </a>
        </p>
      ) : null}
      {error ? (
        <Banner tone="error" role="alert" title={s("removeFailed")}>
          {error}
        </Banner>
      ) : null}
      <Actions>
        <Button
          variant="danger"
          loading={pending}
          onClick={() => void remove()}
        >
          {name ? s("disconnect") : s("delete")}
        </Button>
      </Actions>
      {dialog}
    </Card>
  );
}
