import type { QueryBannerProps } from "@/components/data-area/query-banner";
import type { QueryNoticeEntry } from "@/components/data-area/query-notice";
import { webTranslator } from "@/lib/i18n/catalogs";
import {
  oauthOutcomeMessage,
  parseDisconnected,
  parseOAuthOutcome,
  providerName,
} from "@/lib/oauth-connection";
import { APPLE_ADS_PROVIDER, parseKeyRemoved } from "@/lib/signed-key";

import type { Locale } from "@netrics/domain";

/*
 * What ended on the Connected list, read from its query: a plain success
 * is told once (QueryNotice); what asks the user to act at the provider
 * stays as a banner with the provider's page until dismissed
 * (QueryBanner). Every value shown comes from the catalogs and the
 * connector catalog, never from the URL; the query only chooses.
 */

/** The provider the OAuth outcomes on this page speak of. */
const OAUTH_PROVIDER = "google";

/** A connector's auth strategy, as far as a removed key needs it. */
export type KeyStrategy = {
  strategy: string;
  provider?: string;
  providerName?: string | null;
  setup?: { url?: string | null } | null;
};

export function queryResults(
  query: Record<string, string | string[] | undefined>,
  strategies: readonly KeyStrategy[],
  locale: Locale,
): { notices: QueryNoticeEntry[]; banners: QueryBannerProps[] } {
  const t = webTranslator(locale, "sources.connectedList");
  const notices: QueryNoticeEntry[] = [];
  const banners: QueryBannerProps[] = [];
  const dismiss = t("banners.dismiss");

  const outcome = parseOAuthOutcome(query.oauth);
  const outcomeText = oauthOutcomeMessage(outcome, locale, OAUTH_PROVIDER);
  const oauthName = providerName(OAUTH_PROVIDER);
  if (outcome === "reauthorized")
    notices.push({
      param: "oauth",
      value: "reauthorized",
      kind: "success",
      title: t("notices.reauthorized", { name: oauthName }),
      detail: t("notices.reauthorizedDetail"),
    });
  else if (outcomeText?.tone === "error")
    banners.push({
      param: "oauth",
      tone: "error",
      title: t("banners.oauthFailed", { name: oauthName }),
      children: outcomeText.text,
      dismissLabel: dismiss,
    });

  const revocation = parseDisconnected(query);
  if (revocation) {
    const name = providerName(revocation.provider);
    if (revocation.status === "failed")
      banners.push({
        param: "disconnected",
        companions: ["provider"],
        tone: "warning",
        title: t("banners.disconnectUnconfirmed", { name }),
        children: t("banners.disconnectUnconfirmedDetail", { name }),
        link: revocation.accountPermissionsUrl
          ? {
              href: revocation.accountPermissionsUrl,
              label: t("banners.openPermissions", { name }),
            }
          : undefined,
        dismissLabel: dismiss,
      });
    else
      notices.push({
        param: "disconnected",
        companions: ["provider"],
        kind: "success",
        title: t("notices.disconnected", { name }),
        detail:
          revocation.status === "revoked"
            ? t("notices.disconnectedRevoked", { name })
            : t("notices.disconnectedKept", { name }),
      });
  }

  // A connection deleted with nothing to do at the provider (#1121).
  if (query.deleted === "1")
    notices.push({
      param: "deleted",
      value: "1",
      kind: "success",
      title: t("notices.deleted"),
      detail: t("notices.deletedDetail"),
    });

  const keyRemoved = parseKeyRemoved(query);
  const removedKey = keyRemoved
    ? strategies.find(
        (strategy) =>
          strategy.strategy === "signed-key" &&
          strategy.provider === keyRemoved,
      )
    : undefined;
  const keyProvider = removedKey?.providerName ?? null;
  if (removedKey && query.keyShared === "1")
    // Other connections keep the key: nothing to do at the provider.
    notices.push({
      param: "keyRemoved",
      companions: ["keyShared"],
      kind: "success",
      title: t("notices.keyRemoved"),
      detail: keyProvider
        ? t("notices.keyRemovedShared", { name: keyProvider })
        : t("notices.keyRemovedSharedUnnamed"),
    });
  else if (removedKey) {
    const appleAds = removedKey.provider === APPLE_ADS_PROVIDER;
    const revokeUrl = removedKey.setup?.url;
    banners.push({
      param: "keyRemoved",
      companions: ["keyShared"],
      tone: "warning",
      title: t("banners.keyRemoved"),
      children: appleAds
        ? t("banners.keyRemovedAppleAds")
        : keyProvider
          ? t("banners.keyRemovedNamed", { name: keyProvider })
          : t("banners.keyRemovedUnnamed"),
      link: revokeUrl
        ? {
            href: revokeUrl,
            label: appleAds
              ? t("banners.openAppleAds")
              : keyProvider
                ? t("banners.revokeIn", { name: keyProvider })
                : t("banners.revokeAtProvider"),
          }
        : undefined,
      dismissLabel: dismiss,
    });
  }
  return { notices, banners };
}
