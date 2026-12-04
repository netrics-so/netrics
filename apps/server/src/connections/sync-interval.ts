import type { ConnectionSyncInterval } from "@netrics/contracts";
import { syncIntervalBounds, type SyncIntervalBounds } from "@netrics/domain";

import type { ResolvedConnector } from "../custom-api/connectors.js";

/**
 * NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES when unset: the instance minimum
 * of a custom API connection's interval.
 */
export const DEFAULT_CUSTOM_API_MIN_REFRESH_MINUTES = 15;

/**
 * A connection's sync interval bounds (#962): a bundled connector's
 * minimum, or a custom API's instance minimum and definition interval.
 * Null when the connector cannot be resolved.
 */
export function connectionSyncIntervalBounds(
  resolved: ResolvedConnector | undefined,
  customApiMinRefreshMinutes: number = DEFAULT_CUSTOM_API_MIN_REFRESH_MINUTES,
): SyncIntervalBounds | null {
  if (!resolved) return null;
  return syncIntervalBounds({
    connectorMinSeconds: resolved.manifest.minRefreshIntervalSeconds,
    ...(resolved.customApi
      ? { customApiFloorSeconds: customApiMinRefreshMinutes * 60 }
      : {}),
  });
}

export function presentSyncInterval(
  row: { syncIntervalSeconds: number | null },
  resolved: ResolvedConnector | undefined,
  customApiMinRefreshMinutes?: number,
): ConnectionSyncInterval | undefined {
  const bounds = connectionSyncIntervalBounds(
    resolved,
    customApiMinRefreshMinutes,
  );
  if (!bounds) return undefined;
  const chosen = row.syncIntervalSeconds;
  return {
    chosenSeconds: chosen,
    ...bounds,
    // A newer connector (or instance) minimum overrides it (#962).
    belowMinimum: chosen !== null && chosen < bounds.minSeconds,
  };
}
