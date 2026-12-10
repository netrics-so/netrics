import type { Locale } from "@netrics/domain";

import { webTranslator } from "@/lib/i18n/catalogs";
import { providerName } from "@/lib/oauth-connection";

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
  connection: {
    canUpdate: boolean;
    canDelete: boolean;
    setupPending: boolean;
    needsReconnect: boolean;
    /** The provider of the connection's OAuth grant, if any. */
    oauthProvider: string | null;
    customApi: boolean;
  },
  locale: Locale,
): {
  sync: string | null;
  reloadHistory: string | null;
  remove: string | null;
} {
  const t = webTranslator(locale, "sources.connectionPage.reasons");
  const blocked = !connection.canUpdate
    ? t("cannotUpdate")
    : connection.setupPending
      ? t("finishSetupFirst")
      : !connection.needsReconnect
        ? null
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
