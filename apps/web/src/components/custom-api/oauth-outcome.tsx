"use client";

import type { OAuthCallbackOutcome } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";

import { useT } from "@/lib/i18n/client";

/**
 * The builder's message after the OAuth sign-in of its draft (C-G4 returns
 * with `?oauth=<outcome>&draft=<id>`): every outcome, success included,
 * as a banner above the builder (an error is read out at once).
 */
export function BuilderOAuthOutcome({
  outcome,
}: {
  outcome: OAuthCallbackOutcome | null;
}) {
  const t = useT("customApi.oauth");
  if (outcome === null) return null;
  const ok = outcome === "connected" || outcome === "reauthorized";
  return (
    <Banner
      tone={ok ? "info" : "error"}
      role={ok ? "status" : "alert"}
      title={t(outcome)}
    />
  );
}
