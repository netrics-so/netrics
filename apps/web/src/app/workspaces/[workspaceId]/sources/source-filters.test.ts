import { describe, expect, it } from "vitest";

import type { ConnectionHealth } from "@netrics/contracts";

import { needsAttention, sourcesNeedingAttention } from "@/lib/app-nav";

import {
  filterSources,
  parseSourceQuery,
  SOURCE_FILTERS,
  matchesSourceFilter,
  sourceCounts,
  sourceStatusOf,
  sourceQueryParams,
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

describe("sourceStatusOf", () => {
  it("puts each health in its group", () => {
    const of = (health: ConnectionHealth) =>
      sourceStatusOf({ state: { health } });
    expect(of("ok")).toBe("healthy");
    expect(of("auth_failed")).toBe("attention");
    expect(of("needs_reauthorization")).toBe("attention");
    expect(of("outage")).toBe("attention");
    // Never synced: on its way (plan Finding 4).
    expect(of("pending")).toBe("setup");
  });

  it("a setup never finished needs attention, whatever its health (#1191)", () => {
    for (const health of ["ok", "pending", "auth_failed", "outage"] as const)
      expect(sourceStatusOf({ setupPending: true, state: { health } })).toBe(
        "attention",
      );
  });
});

describe("matchesSourceFilter", () => {
  it("Needs attention is the shell's rule, for every row", () => {
    for (const row of ROWS)
      expect(matchesSourceFilter(row, "attention")).toBe(needsAttention(row));
  });

  it("one failed sync needs attention, not Healthy (#1193)", () => {
    const once = { state: { health: "sync_failed" as const } };
    expect(matchesSourceFilter(once, "attention")).toBe(true);
    expect(matchesSourceFilter(once, "healthy")).toBe(false);
    expect(sourceStatusOf(once)).toBe("attention");
  });

  it("Setting up holds unfinished setups and never-synced sources", () => {
    expect(
      ROWS.filter((row) => matchesSourceFilter(row, "setup")).map(
        (r) => r.name,
      ),
    ).toEqual(["Product analytics", "Fresh one"]);
  });

  it("Healthy is neither", () => {
    expect(
      ROWS.filter((row) => matchesSourceFilter(row, "healthy")).map(
        (r) => r.name,
      ),
    ).toEqual(["Website analytics"]);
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

  it("matches whatever form the text comes in (NFKC, case folded, ß as ss)", () => {
    const rows = [
      source("Café Straße", "Ｄｅｍｏ", "ok"),
      source("Ärzte", "Demo", "ok"),
    ];
    const names = (search: string) =>
      filterSources(rows, "all", search).map((r) => r.name);
    // Decomposed (as macOS file names paste it).
    expect(names("cafe\u0301")).toEqual(["Café Straße"]);
    expect(names("STRASSE")).toEqual(["Café Straße"]);
    expect(names("straße")).toEqual(["Café Straße"]);
    // Full-width letters fold to plain ones.
    expect(names("demo")).toEqual(["Café Straße", "Ärzte"]);
    expect(names("A\u0308RZTE")).toEqual(["Ärzte"]);
  });

  it("finds nothing for zzz", () => {
    expect(filterSources(ROWS, "all", "zzz")).toEqual([]);
  });

  it("narrows by tile and search together", () => {
    expect(filterSources(ROWS, "attention", "s").map((r) => r.name)).toEqual([
      "Railway apps",
      "Search",
      "Store",
      "Product analytics",
    ]);
    expect(filterSources(ROWS, "setup", "").map((r) => r.name)).toEqual([
      "Product analytics",
      "Fresh one",
    ]);
    expect(filterSources(ROWS, "healthy", "rail")).toEqual([]);
  });
});

describe("sourceCounts", () => {
  it("each tile's figure is what the table shows with it pressed", () => {
    for (const search of ["", "a", "demo", "zzz"]) {
      const counts = sourceCounts(ROWS, search);
      expect(counts.all).toBe(filterSources(ROWS, "all", search).length);
      for (const filter of SOURCE_FILTERS)
        expect(counts[filter]).toBe(filterSources(ROWS, filter, search).length);
    }
    // An unfinished setup is under both Needs attention and Setting up.
    expect(sourceCounts(ROWS, "")).toEqual({
      all: 6,
      healthy: 1,
      attention: 4,
      setup: 2,
    });
  });

  it("Needs attention counts what the Data badge counts (#1191)", () => {
    for (const search of ["", "a", "demo"])
      expect(sourceCounts(ROWS, search).attention).toBe(
        sourcesNeedingAttention(filterSources(ROWS, "all", search)),
      );
  });
});

describe("parseSourceQuery", () => {
  it("defaults to all, no search, page 1", () => {
    expect(parseSourceQuery({})).toEqual({
      filter: "all",
      search: "",
      page: 1,
      sort: { columnId: "name", direction: "asc" },
    });
  });

  it("reads a known filter, the search and the page", () => {
    expect(
      parseSourceQuery({ filter: "attention", q: "rail", page: "3" }),
    ).toEqual({
      filter: "attention",
      search: "rail",
      page: 3,
      sort: { columnId: "name", direction: "asc" },
    });
  });

  it("drops an unknown filter, arrays, an overlong search and a page that is not a whole number from 1", () => {
    expect(parseSourceQuery({ filter: "paused" }).filter).toBe("all");
    expect(parseSourceQuery({ filter: ["healthy", "setup"] }).filter).toBe(
      "all",
    );
    expect(parseSourceQuery({ q: ["a", "b"] }).search).toBe("");
    expect(parseSourceQuery({ q: "x".repeat(500) }).search).toHaveLength(200);
    for (const page of ["0", "-1", "abc", "2.5", "1e3", "99999999999999999"])
      expect(parseSourceQuery({ page }).page).toBe(1);
  });

  it("reads the sort: a column, descending with a minus; anything else is Name, A–Z", () => {
    expect(parseSourceQuery({ sort: "status" }).sort).toEqual({
      columnId: "status",
      direction: "asc",
    });
    expect(parseSourceQuery({ sort: "-lastSuccess" }).sort).toEqual({
      columnId: "lastSuccess",
      direction: "desc",
    });
    for (const sort of ["nextSync", "--name", "Status", "", "connector"])
      expect(parseSourceQuery({ sort }).sort).toEqual({
        columnId: "name",
        direction: "asc",
      });
  });
});

describe("sourceQueryParams", () => {
  it("leaves defaults out", () => {
    const name = { columnId: "name", direction: "asc" } as const;
    expect(
      sourceQueryParams({ filter: "all", search: "", page: 1, sort: name }),
    ).toEqual({ filter: null, q: null, page: null, sort: null });
    expect(
      sourceQueryParams({
        filter: "setup",
        search: "a b",
        page: 2,
        sort: { columnId: "status", direction: "desc" },
      }),
    ).toEqual({ filter: "setup", q: "a b", page: "2", sort: "-status" });
  });
});
