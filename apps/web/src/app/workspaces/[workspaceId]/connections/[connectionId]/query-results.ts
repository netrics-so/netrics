import type { Locale } from "@netrics/domain";

import type { QueryBannerProps } from "@/components/data-area/query-banner";
import type { QueryNoticeEntry } from "@/components/data-area/query-notice";
import { webTranslator } from "@/lib/i18n/catalogs";
import {
  oauthOutcomeMessage,
  parseOAuthOutcome,
  providerName,
} from "@/lib/oauth-connection";

/*
 * What ended on a connection's page, read from its query (as on the
 * Connected list, sources/query-results.ts): a reconnect, a finished
 * setup and a custom API update are told once (QueryNotice); an OAuth
 * failure stays as a banner until dismissed (QueryBanner). Every text
 * comes from the catalogs and the connection, never from the URL: the
 * query only chooses.
 */
/** A failed OAuth return shown inside the reconnect banner until dismissed. */
export type ReconnectFailure = {
  /** The query parameter that carries it, cleared on dismiss. */
  param: string;
  title: string;
  detail: string;
  dismissLabel: string;
};

export function connectionQueryResults(
  query: Record<string, string | string[] | undefined>,
  connection: {
    /** The OAuth provider the connection signs in at, if any. */
    oauthProvider: string | null;
    /** A custom API connection's version now; null for others. */
    customApiVersion: number | null;
    setupPending: boolean;
    /**
     * The page shows the reconnect banner: a failed return is shown inside
     * it (reconnectFailure), so the page has one error banner, not two.
     */
    reconnectBanner?: boolean;
  },
  locale: Locale,
): {
  notices: QueryNoticeEntry[];
  banners: QueryBannerProps[];
  /** A failed OAuth return for the reconnect banner to show, or null. */
  reconnectFailure: ReconnectFailure | null;
} {
  const list = webTranslator(locale, "sources.connectedList");
  const t = webTranslator(locale, "sources.connectionPage.notices");
  const detail = webTranslator(locale, "connections.detail");
  const update = webTranslator(locale, "customApi.update");
  const notices: QueryNoticeEntry[] = [];
  const banners: QueryBannerProps[] = [];

  const provider = connection.oauthProvider ?? "google";
  const outcome = parseOAuthOutcome(query.oauth);
  const message = oauthOutcomeMessage(outcome, locale, provider);
  if (outcome === "reauthorized")
    notices.push({
      param: "oauth",
      value: "reauthorized",
      kind: "success",
      title: list("notices.reauthorized", { name: providerName(provider) }),
      detail: list("notices.reauthorizedDetail"),
    });
  let reconnectFailure: ReconnectFailure | null = null;
  if (message?.tone === "error" && connection.reconnectBanner)
    reconnectFailure = {
      param: "oauth",
      title: list("banners.oauthFailed", { name: providerName(provider) }),
      detail: message.text,
      dismissLabel: list("banners.dismiss"),
    };
  else if (message?.tone === "error")
    banners.push({
      param: "oauth",
      tone: "error",
      title: list("banners.oauthFailed", { name: providerName(provider) }),
      children: message.text,
      dismissLabel: list("banners.dismiss"),
    });

  if (query.setup === "finished" && !connection.setupPending)
    notices.push({
      param: "setup",
      value: "finished",
      kind: "success",
      title: t("setupFinished"),
      detail: detail("setupFinished"),
    });

  if (typeof query.updated === "string" && connection.customApiVersion !== null)
    notices.push({
      param: "updated",
      kind: "success",
      title: t("updated"),
      detail: update("done", { version: connection.customApiVersion }),
    });

  return { notices, banners, reconnectFailure };
}
