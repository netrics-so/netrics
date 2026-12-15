"use client";

import type { OAuthCallbackOutcome } from "@netrics/contracts";
import { useState } from "react";

import { QueryBanner } from "@/components/page/query-banner";
import { useT } from "@/lib/i18n/client";

/**
 * The message after returning from a sign-in (`?oauth=<outcome>`), so a
 * refused or failed authorization never ends on a blank page: an error
 * is an alert, a reconnect a status, each with what happened. It names
 * no provider: what reaches the Overview (an expired or foreign sign-in,
 * a relay failure) does not say where the sign-in was going, by design.
 * Told once: the parameter leaves the URL as soon as the banner is
 * shown, and the banner stays until dismissed, also when the server
 * renders the page again without the outcome. A plain connect says
 * nothing here (the finish-setup screen follows instead).
 */
export function OAuthOutcomeBanner({
  outcome,
}: {
  outcome: OAuthCallbackOutcome | null;
}) {
  const t = useT("workspace.home.oauth");
  // The last outcome the server sent: a refresh without the parameter
  // keeps it until Dismiss (QueryBanner `once` keeps the banner itself).
  const [shown, setShown] = useState(outcome);
  if (outcome !== null && outcome !== shown) setShown(outcome);
  if (shown === null || shown === "connected") return null;
  const error = shown !== "reauthorized";
  return (
    <QueryBanner
      param="oauth"
      once
      tone={error ? "error" : "info"}
      title={error ? t("failed") : t("reconnected")}
      dismissLabel={t("dismiss")}
    >
      {t(`outcome.${shown}`)}
    </QueryBanner>
  );
}
