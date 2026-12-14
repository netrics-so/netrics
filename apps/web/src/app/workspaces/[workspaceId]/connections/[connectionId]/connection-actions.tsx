"use client";

import { useRef, useState, useTransition } from "react";

import type { ConnectionDatasetImpact } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";

import { useConfirmation } from "@/components/confirm-dialog";
import {
  ApiError,
  apiErrorMessage,
  connectionDatasetImpact,
  deleteConnection,
} from "@/lib/api";
import { listNames } from "@/lib/apple-ads";
import { useLocale, useT } from "@/lib/i18n/client";
import { disconnectQuery, providerName } from "@/lib/oauth-connection";
import { APPLE_ADS_PROVIDER, keyRemovedQuery } from "@/lib/signed-key";
import { useSourcesChanged } from "@/lib/sources-changed";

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

/** What reads a connection's datasets, over every batch asked. */
export type MergedImpact = {
  preparations: { id: string; name: string }[];
  models: { id: string; name: string }[];
  dashboards: { id: string; name: string }[];
  screens: { id: string; name: string }[];
  /** Items the person may not see: counted, never named. */
  hidden: number;
  /**
   * Whether `hidden` is exact: over several batches an item hidden in
   * two of them is counted twice, so the count is an upper bound.
   */
  hiddenExact: boolean;
};

/**
 * One impact from the endpoint's batches: each named item once (by id),
 * the hidden counts summed (an item hidden in two batches counts twice:
 * a warning may overstate, never understate).
 */
export function mergeImpact(
  batches: readonly ConnectionDatasetImpact[],
): MergedImpact {
  const byId = <T extends { id: string; name: string }>(items: T[]) => [
    ...new Map(
      items.map((item) => [item.id, { id: item.id, name: item.name }]),
    ).values(),
  ];
  return {
    preparations: byId(batches.flatMap((batch) => batch.preparations)),
    models: byId(batches.flatMap((batch) => batch.models)),
    dashboards: byId(batches.flatMap((batch) => batch.dashboards)),
    screens: byId(batches.flatMap((batch) => batch.screens)),
    hidden: batches.reduce(
      (sum, batch) =>
        sum +
        batch.hidden.preparations +
        batch.hidden.models +
        batch.hidden.dashboards +
        batch.hidden.screens,
      0,
    ),
    hiddenExact: batches.length <= 1,
  };
}

type Say = (
  key:
    | "impactPreparations"
    | "impactModels"
    | "impactDashboards"
    | "impactScreens"
    | "impactHidden"
    | "impactHiddenUpTo",
  values: { count: number; names?: string },
) => string;

/**
 * What the delete question says goes with the source, in the order the
 * data flows: the preparations and models that read it, the dashboards
 * and screens that show it, and how many more the person cannot see.
 * Nothing when nothing reads it or the impact is unknown.
 */
export function impactSentences(
  impact: MergedImpact | null,
  t: Say,
  list: (names: string[]) => string,
): string[] {
  if (!impact) return [];
  const named = (
    key: Exclude<Parameters<Say>[0], "impactHidden" | "impactHiddenUpTo">,
    items: { name: string }[],
  ) =>
    items.length > 0
      ? [
          t(key, {
            count: items.length,
            names: list(items.map((item) => item.name)),
          }),
        ]
      : [];
  return [
    ...named("impactPreparations", impact.preparations),
    ...named("impactModels", impact.models),
    ...named("impactDashboards", impact.dashboards),
    ...named("impactScreens", impact.screens),
    ...(impact.hidden > 0
      ? [
          t(impact.hiddenExact ? "impactHidden" : "impactHiddenUpTo", {
            count: impact.hidden,
          }),
        ]
      : []),
  ];
}

/** What reads the datasets, merged over batches; null when unknown. */
async function impactOf(
  workspaceId: string,
  connectionId: string,
  keys: readonly string[],
): Promise<MergedImpact | null> {
  if (keys.length === 0) return null;
  try {
    return mergeImpact(
      await Promise.all(
        Array.from({ length: Math.ceil(keys.length / IMPACT_BATCH) }, (_, i) =>
          connectionDatasetImpact(
            workspaceId,
            connectionId,
            keys.slice(i * IMPACT_BATCH, (i + 1) * IMPACT_BATCH),
          ),
        ),
      ),
    );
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
  const sourcesChanged = useSourcesChanged();
  const { ask, dialog } = useConfirmation();
  const [pending, setPending] = useState(false);
  // The Connected list opening: the button stays busy until it is there
  // (or the navigation ends without it), however slow.
  const [navigating, startNavigation] = useTransition();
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
    name ? t("removesDataDisconnect") : t("removesData"),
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
      const affected = impactSentences(impact, s, (names) =>
        listNames(names, locale),
      );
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
      openList(
        result.revocation
          ? disconnectQuery(result.revocation)
          : signedKey
            ? keyRemovedQuery(signedKey.provider, shared.length > 0)
            : "deleted=1",
      );
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        // Already gone (deleted a moment ago, here or elsewhere).
        openList("deleted=1");
        return;
      }
      setError(apiErrorMessage(cause, locale));
      busy.current = false;
      setPending(false);
    }
  }

  /**
   * Opens the Connected list with the result; busy until it is there.
   * The shell (bell, Data badge) loses the source with it.
   */
  function openList(query: string) {
    startNavigation(async () => {
      await sourcesChanged({
        href: `/workspaces/${workspaceId}/sources?${query}`,
      });
      busy.current = false;
      setPending(false);
    });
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
          loading={pending || navigating}
          onClick={() => void remove()}
        >
          {name ? s("disconnect") : s("delete")}
        </Button>
      </Actions>
      {dialog}
    </Card>
  );
}
