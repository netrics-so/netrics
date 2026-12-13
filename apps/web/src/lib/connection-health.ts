import type { ConnectionHealth } from "@netrics/contracts";

/** Failed syncs in a row from which a failing provider is an outage (#1193). */
export const OUTAGE_AFTER_SYNCS = 2;

/**
 * A connection's state as the admin pages show it: its health, or
 * "sync_failed" for a single failed sync that the API still calls an
 * outage (#1193). Not an API value: the API's health keeps its meaning
 * for every other reader (screens, an older web app).
 */
export type DisplayHealth = ConnectionHealth | "sync_failed";

/**
 * The one rule of the chip, the banner, the tiles, the filter, the badge
 * and the bell: an outage with fewer than two failed syncs in a row is a
 * single failed sync. Without the count (an API older than this web app)
 * the health is shown as it is, as before.
 */
export function displayHealth(state: {
  health: DisplayHealth;
  failedSyncs?: number;
}): DisplayHealth {
  return state.health === "outage" &&
    state.failedSyncs !== undefined &&
    state.failedSyncs < OUTAGE_AFTER_SYNCS
    ? "sync_failed"
    : state.health;
}
