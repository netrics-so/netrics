"use client";

import type { ConnectionHealth } from "@netrics/contracts";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";

import { useLocale, useT } from "@/lib/i18n/client";
import { rateLimitLabel } from "@/lib/rate-limit";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

const TONES: Record<ConnectionHealth, StatusTone> = {
  ok: "ok",
  pending: "neutral",
  auth_failed: "error",
  needs_reauthorization: "error",
  outage: "error",
};

/**
 * A connection's state as a StatusChip, with the words of the legacy
 * HealthBadge (catalog "health"), for the rebuilt Data pages. A setup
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
  health: ConnectionHealth;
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
