import { describe, expect, it } from "vitest";

import {
  DEFAULT_SYNC_FILTERS,
  parseSyncFilters,
  syncHref,
  type SyncFilters,
} from "./sync-filters";

const W = "11111111-2222-3333-4444-555555555555";
const SOURCE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("parseSyncFilters", () => {
  it("gives the defaults without a query", () => {
    expect(parseSyncFilters({})).toEqual({
      range: "24h",
      result: "all",
      source: null,
      page: 1,
    });
    expect(DEFAULT_SYNC_FILTERS).toEqual(parseSyncFilters({}));
  });

  it("takes known values", () => {
    expect(
      parseSyncFilters({ result: "failed", source: SOURCE, page: "3" }),
    ).toEqual({ range: "24h", result: "failed", source: SOURCE, page: 3 });
    for (const range of ["24h", "7d", "30d"] as const)
      expect(parseSyncFilters({ range }).range).toBe(range);
    for (const result of ["succeeded", "failed", "running"] as const)
      expect(parseSyncFilters({ result }).result).toBe(result);
    // Upper-case UUIDs are the same source, written as the API writes them.
    expect(parseSyncFilters({ source: SOURCE.toUpperCase() }).source).toBe(
      SOURCE,
    );
  });

  it("turns a page typed by hand into a page of at least 1 (Review Focus 2, 4)", () => {
    for (const page of ["abc", "-2", "0", "", "1.5", "2e3", " 4", "0x10"])
      expect(parseSyncFilters({ page }).page, page).toBe(1);
    expect(parseSyncFilters({ page: "999" }).page).toBe(999);
    expect(parseSyncFilters({ page: "007" }).page).toBe(7);
    // Past what a number holds exactly: the first page, never Infinity.
    expect(parseSyncFilters({ page: "9".repeat(40) }).page).toBe(1);
  });

  it("drops an unknown result or a source that is not a UUID", () => {
    expect(parseSyncFilters({ result: "nope" }).result).toBe("all");
    expect(parseSyncFilters({ result: "all" }).result).toBe("all");
    expect(parseSyncFilters({ result: "continued" }).result).toBe("all");
    expect(parseSyncFilters({ result: "constructor" }).result).toBe("all");
    expect(parseSyncFilters({ source: "railway" }).source).toBeNull();
    expect(parseSyncFilters({ source: `${SOURCE}x` }).source).toBeNull();
    expect(parseSyncFilters({ source: "" }).source).toBeNull();
    for (const range of ["1y", "7D", "", "24"])
      expect(parseSyncFilters({ range }).range, range).toBe("24h");
  });

  it("ignores a repeated parameter", () => {
    expect(
      parseSyncFilters({
        result: ["failed", "succeeded"],
        source: [SOURCE, SOURCE],
        page: ["2", "3"],
        range: ["7d", "30d"],
      }),
    ).toEqual({ range: "24h", result: "all", source: null, page: 1 });
  });
});

describe("syncHref", () => {
  const at = (filters: Partial<SyncFilters>) =>
    syncHref(W, { ...DEFAULT_SYNC_FILTERS, ...filters });

  it("leaves out every default", () => {
    expect(at({})).toBe(`/workspaces/${W}/sync`);
    expect(at({ page: 1, result: "all", source: null, range: "24h" })).toBe(
      `/workspaces/${W}/sync`,
    );
  });

  it("writes what differs, in a fixed order", () => {
    expect(at({ result: "failed" })).toBe(
      `/workspaces/${W}/sync?result=failed`,
    );
    expect(at({ page: 2 })).toBe(`/workspaces/${W}/sync?page=2`);
    expect(at({ page: 2, source: SOURCE, result: "running" })).toBe(
      `/workspaces/${W}/sync?result=running&source=${SOURCE}&page=2`,
    );
    expect(at({ range: "30d", result: "failed", page: 3 })).toBe(
      `/workspaces/${W}/sync?range=30d&result=failed&page=3`,
    );
  });

  it("reads back what it wrote", () => {
    const filters: SyncFilters = {
      range: "7d",
      result: "succeeded",
      source: SOURCE,
      page: 4,
    };
    const url = new URL(syncHref(W, filters), "http://local");
    expect(parseSyncFilters(Object.fromEntries(url.searchParams))).toEqual(
      filters,
    );
  });
});
