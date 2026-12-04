import { describe, expect, it } from "vitest";

import {
  nextDueAfterIntervalChange,
  SYNC_INTERVAL_MAX_SECONDS,
  syncIntervalBounds,
  syncIntervalProblem,
} from "./sync-interval.js";

const MINUTE = 60_000;
const now = new Date("2026-12-04T12:00:00Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * MINUTE);

describe("syncIntervalBounds", () => {
  it("takes a bundled connector's minimum as minimum and default", () => {
    expect(syncIntervalBounds({ connectorMinSeconds: 21_600 })).toEqual({
      minSeconds: 21_600,
      maxSeconds: SYNC_INTERVAL_MAX_SECONDS,
      defaultSeconds: 21_600,
    });
  });

  it("floors a custom API by the instance minimum, its definition being the default", () => {
    expect(
      syncIntervalBounds({
        connectorMinSeconds: 3600,
        customApiFloorSeconds: 900,
      }),
    ).toEqual({
      minSeconds: 900,
      maxSeconds: SYNC_INTERVAL_MAX_SECONDS,
      defaultSeconds: 3600,
    });
    // A definition interval below the floor runs at the floor.
    expect(
      syncIntervalBounds({
        connectorMinSeconds: 60,
        customApiFloorSeconds: 900,
      }).defaultSeconds,
    ).toBe(900);
  });

  it("refuses intervals outside the bounds", () => {
    const bounds = syncIntervalBounds({ connectorMinSeconds: 300 });
    expect(syncIntervalProblem(299, bounds)).toBe("too_short");
    expect(syncIntervalProblem(300, bounds)).toBeNull();
    expect(syncIntervalProblem(SYNC_INTERVAL_MAX_SECONDS, bounds)).toBeNull();
    expect(syncIntervalProblem(SYNC_INTERVAL_MAX_SECONDS + 1, bounds)).toBe(
      "too_long",
    );
  });
});

describe("nextDueAfterIntervalChange", () => {
  const change = (
    input: Partial<Parameters<typeof nextDueAfterIntervalChange>[0]>,
  ) =>
    nextDueAfterIntervalChange({
      now,
      nextDueAt: at(55),
      lastSuccessAt: at(-5),
      oldSeconds: 3600,
      newSeconds: 900,
      ...input,
    });

  it("brings the next sync in to the new interval after the last success", () => {
    expect(change({})).toEqual(at(10));
  });

  it("makes it due now, once, when the last success is older than the new interval", () => {
    expect(change({ lastSuccessAt: at(-180), nextDueAt: at(180) })).toEqual(
      now,
    );
  });

  it("never moves a shorter interval's sync later than planned", () => {
    expect(change({ nextDueAt: at(2) })).toEqual(at(2));
  });

  it("pushes the next sync out when the interval gets longer", () => {
    expect(
      change({
        lastSuccessAt: at(-2),
        nextDueAt: at(3),
        oldSeconds: 300,
        newSeconds: 3600,
      }),
    ).toEqual(at(58));
  });

  it("keeps a sync planned earlier than the old interval when it gets longer", () => {
    expect(
      change({
        lastSuccessAt: at(-2),
        nextDueAt: at(1),
        oldSeconds: 900,
        newSeconds: 3600,
      }),
    ).toEqual(at(1));
  });

  it("leaves unscheduled and never-synced connections alone", () => {
    expect(change({ nextDueAt: null })).toBeNull();
    expect(change({ lastSuccessAt: null })).toEqual(at(55));
    expect(change({ newSeconds: 3600 })).toEqual(at(55));
  });
});
