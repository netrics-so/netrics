import type { Locale } from "@netrics/domain";

import { webTranslator } from "@/lib/i18n/catalogs";
import { providerName } from "@/lib/oauth-connection";

/** What the header's actions are judged on. */
export type HeaderInput = {
  canUpdate: boolean;
  canDelete: boolean;
  setupPending: boolean;
  needsReconnect: boolean;
  /** The provider of the connection's OAuth grant, if any. */
  oauthProvider: string | null;
  customApi: boolean;
};

/** Why Sync now and Reload history cannot run now, or null when they can. */
function blockedBy(
  connection: HeaderInput,
): "cannotUpdate" | "finishSetupFirst" | "reconnect" | null {
  if (!connection.canUpdate) return "cannotUpdate";
  if (connection.setupPending) return "finishSetupFirst";
  if (connection.needsReconnect) return "reconnect";
  return null;
}

/**
 * Whether Reload history can run: the connector supports it and nothing
 * blocks it. The one rule behind the menu item, its reason and the Sync
 * tab's button (headerReasons gives the reason from the same rule).
 */
export function canReloadHistory(
  connection: HeaderInput,
  supportsBackfill: boolean,
): boolean {
  return supportsBackfill && blockedBy(connection) === null;
}

/**
 * Why the header's actions cannot be used now (disabledReason), or null
 * when they can: a role that may not change or remove sources, a setup
 * not finished, or a sign-in to repair. The repair is worded by the kind
 * of connection, as its problem banner is: a bundled OAuth grant names
 * its provider ("Reconnect Google first"), a custom API signs in again in
 * its login panel, and anything else (no OAuth grant: not reached today,
 * only OAuth connections need re-authorisation) names no provider.
 */
export function headerReasons(
  connection: HeaderInput,
  locale: Locale,
): {
  sync: string | null;
  reloadHistory: string | null;
  remove: string | null;
} {
  const t = webTranslator(locale, "sources.connectionPage.reasons");
  const block = blockedBy(connection);
  const blocked =
    block === null
      ? null
      : block !== "reconnect"
        ? t(block)
        : connection.customApi
          ? t("signInFirst")
          : connection.oauthProvider
            ? t("reconnectFirst", {
                name: providerName(connection.oauthProvider),
              })
            : t("repairSignInFirst");
  return {
    sync: blocked,
    reloadHistory: blocked,
    remove: connection.canDelete ? null : t("cannotDelete"),
  };
}
