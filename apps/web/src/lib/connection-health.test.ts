import { describe, expect, it } from "vitest";

import { connectionHealthSchema } from "@netrics/contracts";

import { displayHealth } from "./connection-health";

describe("displayHealth (#1193)", () => {
  it("tells one failed sync from an outage by the failed syncs in a row", () => {
    expect(displayHealth({ health: "outage", failedSyncs: 1 })).toBe(
      "sync_failed",
    );
    expect(displayHealth({ health: "outage", failedSyncs: 2 })).toBe("outage");
    expect(displayHealth({ health: "outage", failedSyncs: 7 })).toBe("outage");
  });

  it("falls back to the health as it is without the count (an older API)", () => {
    expect(displayHealth({ health: "outage" })).toBe("outage");
  });

  it("leaves every other health as it is", () => {
    for (const health of connectionHealthSchema.options.filter(
      (value) => value !== "outage",
    )) {
      expect(displayHealth({ health, failedSyncs: 1 })).toBe(health);
      expect(displayHealth({ health })).toBe(health);
    }
  });
});
