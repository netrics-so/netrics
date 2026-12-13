import { describe, expect, it } from "vitest";

import type { ConnectionStateRow } from "@netrics/database";

import { tileStatus } from "../devices/dashboard.js";
import { toStateView } from "./present.js";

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
    failedSyncs: 0,
    failedSyncJobId: null,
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

describe("failed syncs in a row (#1193)", () => {
  it("says how many syncs failed in a row, beside the failed attempts", () => {
    expect(
      toStateView(
        row({ authState: "outage", consecutiveFailures: 3, failedSyncs: 1 }),
      ),
    ).toMatchObject({
      health: "outage",
      authState: "outage",
      consecutiveFailures: 3,
      failedSyncs: 1,
    });
    expect(toStateView(row({})).failedSyncs).toBe(0);
    expect(toStateView(null).failedSyncs).toBe(0);
  });

  it("keeps health as it was for every reader: an outage from the first failure", () => {
    // The admin pages tell one failed sync from an outage by failedSyncs;
    // health, screens and an older web app stay on the first failure.
    const once = row({
      authState: "outage",
      consecutiveFailures: 1,
      failedSyncs: 1,
    });
    expect(toStateView(once).health).toBe("outage");
    expect(
      tileStatus(toStateView(once), true, new Date("2026-11-19T10:00:00Z")),
    ).toBe("outage");
  });
});
