"use client";

import type { OAuthCallbackOutcome } from "@netrics/contracts";

import { QueryBanner } from "@/components/page/query-banner";
import { useLocale, useT } from "@/lib/i18n/client";
import { oauthOutcomeMessage, providerName } from "@/lib/oauth-connection";

/** The provider the Overview's OAuth outcomes speak of. */
const PROVIDER = "google";

/**
 * The message after returning from the provider (`?oauth=<outcome>`), so a
 * refused or failed authorization never ends on a blank page: an error is
 * an alert, a reconnect a status, each with the provider's detail. Told
 * once: the parameter leaves the URL as soon as the banner is shown, and
 * the banner stays until dismissed. A plain connect says nothing here (the
 * finish-setup screen follows instead).
 */
export function OAuthOutcomeBanner({
  outcome,
}: {
  outcome: OAuthCallbackOutcome | null;
}) {
  const t = useT("workspace.home.oauth");
  const locale = useLocale();
  const message = oauthOutcomeMessage(outcome, locale, PROVIDER);
  if (!message) return null;
  const error = message.tone === "error";
  const name = providerName(PROVIDER);
  return (
    <QueryBanner
      param="oauth"
      once
      tone={error ? "error" : "info"}
      title={error ? t("failed", { name }) : t("reconnected", { name })}
      dismissLabel={t("dismiss")}
    >
      {message.text}
    </QueryBanner>
  );
}
