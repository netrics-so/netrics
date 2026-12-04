/**
 * A connection's sync interval (#962): its bounds, the presets the web app
 * offers, and when the next sync falls after a change. Pure functions over
 * seconds and instants; the host passes its clock.
 */

import { nextDueAfterSuccess, type FreshnessExpectation } from "./freshness.js";

/** The longest sync interval a connection may have: 7 days. */
export const SYNC_INTERVAL_MAX_SECONDS = 7 * 24 * 60 * 60;

/** The intervals offered as presets, in seconds (only those within bounds are shown). */
export const SYNC_INTERVAL_PRESETS: readonly number[] = [
  5 * 60,
  15 * 60,
  30 * 60,
  60 * 60,
  6 * 60 * 60,
  12 * 60 * 60,
  24 * 60 * 60,
];

/** What a connection's sync interval may be, and what it is without a choice. */
export interface SyncIntervalBounds {
  /** Never below the connector's minimum, nor the instance minimum. */
  minSeconds: number;
  /** At least minSeconds. */
  maxSeconds: number;
  /** The interval without a choice of the connection's own. */
  defaultSeconds: number;
}

/**
 * The bounds of a connection's sync interval. A bundled connector's minimum
 * is also its default. A custom API's definition interval is only its
 * default: the instance minimum (NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES)
 * is its floor.
 */
export function syncIntervalBounds(input: {
  /** The manifest's minRefreshIntervalSeconds. */
  connectorMinSeconds: number;
  /** Custom API connections: the instance minimum, in seconds. */
  customApiFloorSeconds?: number;
}): SyncIntervalBounds {
  const floor = input.customApiFloorSeconds;
  const defaultSeconds =
    floor === undefined
      ? input.connectorMinSeconds
      : Math.max(input.connectorMinSeconds, floor);
  const minSeconds = floor === undefined ? input.connectorMinSeconds : floor;
  return {
    minSeconds,
    maxSeconds: Math.max(SYNC_INTERVAL_MAX_SECONDS, defaultSeconds),
    defaultSeconds,
  };
}

/**
 * The interval a connection syncs at (#962): its choice, or the default
 * without one, never below the minimum. A minimum raised above a choice
 * overrides it; lowered again, the choice applies again.
 */
export function effectiveSyncInterval(
  chosenSeconds: number | null,
  bounds: Pick<SyncIntervalBounds, "minSeconds" | "defaultSeconds">,
): number {
  return Math.max(chosenSeconds ?? bounds.defaultSeconds, bounds.minSeconds);
}

/** Why an interval is refused, or null when it is within bounds. */
export function syncIntervalProblem(
  seconds: number,
  bounds: Pick<SyncIntervalBounds, "minSeconds" | "maxSeconds">,
): "too_short" | "too_long" | null {
  if (seconds < bounds.minSeconds) return "too_short";
  if (seconds > bounds.maxSeconds) return "too_long";
  return null;
}

/**
 * The next sync after a connection's interval changed from `oldSeconds` to
 * `newSeconds`, from its stored schedule (read under the state row's lock):
 *
 * - Not scheduled (no next due time: setup pending) or before its first
 *   success (the first sync is due anyway): unchanged.
 * - Otherwise the sync the last success would have planned with the new
 *   interval (nextDueAfterSuccess from the last success, with the stored
 *   freshness expectations, ADR 0025 section 5): at most the new interval
 *   after it, earlier where a provider is expected to publish.
 * - Shorter: that time, never later than planned and never before now. A
 *   last success longer ago than the new interval makes it due now: one
 *   sync, as the scheduler queues at most one per connection, never one
 *   per missed slot.
 * - Longer: that time, never before now. A next sync planned earlier than
 *   the old interval would have it (freshness, a retry, new credentials)
 *   stays where it is; the run after it plans with the new interval.
 * - Never before an active rate limit's reset (#781).
 */
export function nextDueAfterIntervalChange(input: {
  now: Date;
  nextDueAt: Date | null;
  lastSuccessAt: Date | null;
  oldSeconds: number;
  newSeconds: number;
  /** The provider's limit holds until then; a past value means nothing. */
  rateLimitedUntil?: Date | null;
  /** The connection's periodic freshness rows that count. */
  freshness?: readonly FreshnessExpectation[];
}): Date | null {
  const { nextDueAt, lastSuccessAt } = input;
  if (
    nextDueAt === null ||
    lastSuccessAt === null ||
    input.newSeconds === input.oldSeconds
  ) {
    return nextDueAt;
  }
  const now = input.now.getTime();
  const current = nextDueAt.getTime();
  const anchor = lastSuccessAt.getTime();
  const planned = nextDueAfterSuccess({
    now: lastSuccessAt,
    intervalSeconds: input.newSeconds,
    rows: input.freshness ?? [],
  }).getTime();
  let next: number;
  if (input.newSeconds < input.oldSeconds) {
    next = Math.min(current, Math.max(now, planned));
  } else if (current < anchor + input.oldSeconds * 1000) {
    next = current;
  } else {
    next = Math.max(now, planned);
  }
  const limit = input.rateLimitedUntil?.getTime();
  if (limit !== undefined && limit > now && limit > next) next = limit;
  return new Date(next);
}
