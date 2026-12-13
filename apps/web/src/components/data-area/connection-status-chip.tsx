"use client";

import { chipLeastWidth } from "@netrics/ui/components/data-table";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";

import { useMemo } from "react";

import type { DisplayHealth } from "@/lib/connection-health";
import { useLocale, useT } from "@/lib/i18n/client";
import { rateLimitLabel } from "@/lib/rate-limit";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

const TONES: Record<DisplayHealth, StatusTone> = {
  ok: "ok",
  pending: "neutral",
  auth_failed: "error",
  needs_reauthorization: "error",
  outage: "error",
  // One failed sync: a warning until the second makes it an outage.
  sync_failed: "warning",
};

/**
 * A connection's state as a StatusChip, with the words of the legacy
 * the old health badge (catalog "health"), for the rebuilt Data pages. A setup
 * never finished says "Finish setup"; while the provider's request limit
 * holds (#781) the limit and when syncing continues stand in for the
 * health, at the viewer's clock.
 */
export function ConnectionStatusChip({
  health,
  setupPending = false,
  rateLimitedUntil = null,
  connectorName,
}: {
  /** As the admin pages show it (displayHealth). */
  health: DisplayHealth;
  setupPending?: boolean;
  rateLimitedUntil?: string | null;
  connectorName: string;
}) {
  const t = useT("health.states");
  const workspace = useT("workspace");
  const locale = useLocale();
  const zone = useViewerTimeZone();
  if (setupPending)
    return <StatusChip tone="warning">{workspace("finishSetup")}</StatusChip>;
  const limited = rateLimitLabel(
    { rateLimitedUntil },
    connectorName,
    locale,
    zone,
  );
  if (limited) return <StatusChip tone="warning">{limited}</StatusChip>;
  return <StatusChip tone={TONES[health]}>{t(health)}</StatusChip>;
}

/** Every state a source's chip can say (checked against the contract). */
const HEALTH_STATES = Object.keys({
  ok: true,
  auth_failed: true,
  needs_reauthorization: true,
  outage: true,
  pending: true,
  sync_failed: true,
} satisfies Record<DisplayHealth, true>) as DisplayHealth[];

/**
 * A status column of sources' chips: its least width, the longest chip
 * over every state (and "Finish setup"), so a loaded table and its
 * skeleton give way at the same width. A rate limit's long words are
 * left out: such a chip is cut rather than stack every row. Shared by
 * the Connected list and a custom API's Connections tab.
 */
export function useConnectionStatusWidth(): number {
  const states = useT("health.states");
  const workspace = useT("workspace");
  return useMemo(
    () =>
      chipLeastWidth([
        ...HEALTH_STATES.map((health) => states(health)),
        workspace("finishSetup"),
      ]),
    [states, workspace],
  );
}
