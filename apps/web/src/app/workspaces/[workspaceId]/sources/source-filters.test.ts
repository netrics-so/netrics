import { describe, expect, it } from "vitest";

import type { ConnectionHealth } from "@netrics/contracts";

import { sourcesNeedingAttention } from "@/lib/app-nav";

import {
  filterSources,
  parseSourceQuery,
  SOURCE_FILTERS,
  sourceCounts,
  sourceFilterOf,
  sourcesHref,
} from "./source-filters";

const source = (
  name: string,
  connectorName: string,
  health: ConnectionHealth,
  setupPending = false,
) => ({ name, connectorName, setupPending, state: { health } });

const ROWS = [
  source("Website analytics", "Demo", "ok"),
  source("Railway apps", "Railway", "auth_failed"),
  source("Search", "Google Search Console", "needs_reauthorization"),
  source("Store", "App Store Connect", "outage"),
  source("Product analytics", "PostHog", "pending", true),
  source("Fresh one", "Demo", "pending"),
];

describe("sourceFilterOf", () => {
  it("puts each health in its tile", () => {
    const of = (health: ConnectionHealth) =>
      sourceFilterOf({ state: { health } });
    expect(of("ok")).toBe("healthy");
    expect(of("auth_failed")).toBe("attention");
    expect(of("needs_reauthorization")).toBe("attention");
    expect(of("outage")).toBe("attention");
    // Never synced: on its way (plan Finding 4).
    expect(of("pending")).toBe("setup");
  });

  it("a setup never finished is Setting up, whatever its health", () => {
    for (const health of ["ok", "pending", "auth_failed", "outage"] as const)
      expect(sourceFilterOf({ setupPending: true, state: { health } })).toBe(
        "setup",
      );
  });

  it("attention follows the shell's rule for every finished setup", () => {
    for (const row of ROWS.filter((r) => !r.setupPending))
      expect(sourceFilterOf(row) === "attention").toBe(
        sourcesNeedingAttention([row]) === 1,
      );
  });
});

describe("filterSources", () => {
  it("keeps every row for all and no search", () => {
    expect(filterSources(ROWS, "all", "")).toEqual(ROWS);
  });

  it("matches the name or the connector, ignoring case and spaces around", () => {
    expect(filterSources(ROWS, "all", "RAILWAY").map((r) => r.name)).toEqual([
      "Railway apps",
    ]);
    expect(filterSources(ROWS, "all", "  posthog ").map((r) => r.name)).toEqual(
      ["Product analytics"],
    );
    expect(filterSources(ROWS, "all", "demo").map((r) => r.name)).toEqual([
      "Website analytics",
      "Fresh one",
    ]);
  });

  it("finds nothing for zzz", () => {
    expect(filterSources(ROWS, "all", "zzz")).toEqual([]);
  });

  it("narrows by tile and search together", () => {
    expect(filterSources(ROWS, "attention", "s").map((r) => r.name)).toEqual([
      "Railway apps",
      "Search",
      "Store",
    ]);
    expect(filterSources(ROWS, "setup", "").map((r) => r.name)).toEqual([
      "Product analytics",
      "Fresh one",
    ]);
    expect(filterSources(ROWS, "healthy", "rail")).toEqual([]);
  });
});

describe("sourceCounts", () => {
  it("the three tiles add up to All", () => {
    for (const search of ["", "a", "demo", "zzz"]) {
      const counts = sourceCounts(ROWS, search);
      expect(counts.healthy + counts.attention + counts.setup).toBe(counts.all);
      // A tile's figure is what the table shows with it pressed.
      for (const filter of SOURCE_FILTERS)
        expect(counts[filter]).toBe(filterSources(ROWS, filter, search).length);
    }
    expect(sourceCounts(ROWS, "")).toEqual({
      all: 6,
      healthy: 1,
      attention: 3,
      setup: 2,
    });
  });
});

describe("parseSourceQuery", () => {
  it("defaults to all and no search", () => {
    expect(parseSourceQuery({})).toEqual({ filter: "all", search: "" });
  });

  it("reads a known filter and the search", () => {
    expect(parseSourceQuery({ filter: "attention", q: "rail" })).toEqual({
      filter: "attention",
      search: "rail",
    });
  });

  it("drops an unknown filter, arrays and an overlong search", () => {
    expect(parseSourceQuery({ filter: "paused" }).filter).toBe("all");
    expect(parseSourceQuery({ filter: ["healthy", "setup"] }).filter).toBe(
      "all",
    );
    expect(parseSourceQuery({ q: ["a", "b"] }).search).toBe("");
    expect(parseSourceQuery({ q: "x".repeat(500) }).search).toHaveLength(200);
  });
});

describe("sourcesHref", () => {
  it("leaves defaults out and keeps other parameters", () => {
    expect(sourcesHref("/w/sources", "", { filter: "all", search: "" })).toBe(
      "/w/sources",
    );
    expect(
      sourcesHref("/w/sources", "?keep=1&q=old", {
        filter: "setup",
        search: "a b",
      }),
    ).toBe("/w/sources?keep=1&q=a+b&filter=setup");
  });
});
