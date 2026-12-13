import { describe, expect, it } from "vitest";

import type { ConnectionStateRow } from "@netrics/database";

import { tileStatus } from "../devices/dashboard.js";
import { screenHealth, toStateView } from "./present.js";

function row(overrides: Partial<ConnectionStateRow>): ConnectionStateRow {
  return {
    connectionId: "00000000-0000-4000-8000-000000000001",
    workspaceId: "00000000-0000-4000-8000-000000000002",
    lastSuccessAt: new Date("2026-11-19T08:00:00.000Z"),
    nextDueAt: new Date("2026-11-19T10:40:00.000Z"),
    pollIntervalSeconds: 900,
    cursor: null,
    cursorMidRun: false,
    nextFrom: null,
    backfillJobId: null,
    authState: "ok",
    authReason: null,
    consecutiveFailures: 0,
    rateLimitedUntil: null,
    customApiTestUntil: null,
    backfilledDatasets: null,
    backfillJobDatasets: null,
    backfillRequestedDatasets: null,
    backfillRequestedAt: null,
    backfillRequestCount: 0,
    datasetCatchUp: [],
    interruptedRefreshes: {},
    historyReloadRequestedAt: null,
    historyFrom: null,
    backfillFailedAt: null,
    ...overrides,
  };
}

describe("a connection's state view (#781)", () => {
  const now = new Date("2026-11-19T10:00:00.000Z");

  it("says until when the provider's limit holds, healthy otherwise", () => {
    const view = toStateView(
      row({ rateLimitedUntil: new Date("2026-11-19T10:40:00.000Z") }),
      now,
    );
    expect(view).toMatchObject({
      health: "ok",
      authState: "ok",
      rateLimitedUntil: "2026-11-19T10:40:00.000Z",
    });
  });

  it("leaves out a reset that has passed", () => {
    expect(
      toStateView(
        row({ rateLimitedUntil: new Date("2026-11-19T09:59:00.000Z") }),
        now,
      ).rateLimitedUntil,
    ).toBeNull();
    expect(toStateView(null, now).rateLimitedUntil).toBeNull();
  });
});

describe("a connection's health by its failures in a row (#1193)", () => {
  const healthOf = (overrides: Partial<ConnectionStateRow>) =>
    toStateView(row(overrides)).health;

  it("is healthy with no failure", () => {
    expect(healthOf({ authState: "ok", consecutiveFailures: 0 })).toBe("ok");
  });

  it("one failed sync after a success is a single failure, not an outage", () => {
    expect(healthOf({ authState: "outage", consecutiveFailures: 1 })).toBe(
      "sync_failed",
    );
    // Stored before the count was kept with it: still one failure at most.
    expect(healthOf({ authState: "outage", consecutiveFailures: 0 })).toBe(
      "sync_failed",
    );
  });

  it("two and more failed syncs in a row are an outage", () => {
    expect(healthOf({ authState: "outage", consecutiveFailures: 2 })).toBe(
      "outage",
    );
    expect(healthOf({ authState: "outage", consecutiveFailures: 9 })).toBe(
      "outage",
    );
  });

  it("a success clears both", () => {
    expect(healthOf({ authState: "ok", consecutiveFailures: 0 })).toBe("ok");
  });

  it("leaves the sign-in states and the stored state as they are", () => {
    expect(healthOf({ authState: "auth_failed", consecutiveFailures: 1 })).toBe(
      "auth_failed",
    );
    expect(
      healthOf({ authState: "needs_reauthorization", consecutiveFailures: 1 }),
    ).toBe("needs_reauthorization");
    expect(
      toStateView(row({ authState: "outage", consecutiveFailures: 1 }))
        .authState,
    ).toBe("outage");
    // Never synced and failing once: the failure shows, not "pending".
    expect(
      healthOf({
        authState: "outage",
        consecutiveFailures: 1,
        lastSuccessAt: null,
      }),
    ).toBe("sync_failed");
  });
});

describe("screens keep their rule (#1193)", () => {
  it("show a single failed sync as unreachable, as before", () => {
    expect(screenHealth("sync_failed")).toBe("outage");
    expect(screenHealth("outage")).toBe("outage");
    expect(screenHealth("ok")).toBe("ok");
    const once = toStateView(
      row({ authState: "outage", consecutiveFailures: 1 }),
    );
    expect(tileStatus(once, true, new Date("2026-11-19T10:00:00.000Z"))).toBe(
      "outage",
    );
  });
});
