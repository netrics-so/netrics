import { describe, expect, it } from "vitest";

import type { ScreenState } from "@/lib/screens";

import {
  filterScreens,
  parseScreenQuery,
  parseScreenSort,
  screenCounts,
  screenQueryParams,
} from "./screen-filters";
import type { ScreenRow } from "./screen-rows";

function row(
  name: string,
  state: ScreenState,
  dashboard: string | null = null,
): ScreenRow {
  return {
    id: name,
    name,
    platform: null,
    state,
    lastSeenAt: null,
    revokedAt: state === "revoked" ? "2026-10-01T00:00:00Z" : null,
    dashboard: dashboard ? { id: `d-${dashboard}`, name: dashboard } : null,
    app: null,
    display: null,
    device: {} as ScreenRow["device"],
    drawing: null,
    filters: [],
  };
}

const ROWS = [
  row("Lobby TV", "online", "Lobby"),
  row("Lobby entrance", "offline", "Lobby"),
  row("Sales iPad", "away", "Umsätze"),
  row("Café wall", "online", null),
  row("Old TV", "revoked", "Brand"),
];
const names = (rows: ScreenRow[]) => rows.map((r) => r.name);

describe("parseScreenQuery", () => {
  it("is All without a search for an empty query", () => {
    expect(parseScreenQuery({})).toEqual({ show: "all", q: "" });
  });

  it("reads a known tile and the search", () => {
    expect(parseScreenQuery({ show: "offline", q: "lobby" })).toEqual({
      show: "offline",
      q: "lobby",
    });
    expect(parseScreenQuery({ show: "revoked" }).show).toBe("revoked");
  });

  it("falls back to All for an unknown tile (Review Focus 4)", () => {
    expect(parseScreenQuery({ show: "nope" }).show).toBe("all");
    expect(parseScreenQuery({ show: "" }).show).toBe("all");
    expect(parseScreenQuery({ show: "away" }).show).toBe("all");
  });

  it("takes no value from a repeated parameter", () => {
    expect(
      parseScreenQuery({ show: ["online", "offline"], q: ["a", "b"] }),
    ).toEqual({ show: "all", q: "" });
  });

  it("keeps at most 200 characters of a search", () => {
    expect(parseScreenQuery({ q: "x".repeat(500) }).q).toHaveLength(200);
  });
});

describe("parseScreenSort", () => {
  it("is name, A–Z, by default and for anything unknown", () => {
    const name = { columnId: "name", direction: "asc" };
    expect(parseScreenSort(undefined)).toEqual(name);
    expect(parseScreenSort("nope")).toEqual(name);
    expect(parseScreenSort("-dashboard")).toEqual(name);
  });
  it("reads status and last seen, either way", () => {
    expect(parseScreenSort("status")).toEqual({
      columnId: "status",
      direction: "asc",
    });
    expect(parseScreenSort("-lastSeen")).toEqual({
      columnId: "lastSeen",
      direction: "desc",
    });
  });
});

describe("screenQueryParams", () => {
  it("leaves the defaults out of the URL", () => {
    expect(
      screenQueryParams({
        show: "all",
        q: "",
        sort: { columnId: "name", direction: "asc" },
      }),
    ).toEqual({ show: null, q: null, sort: null });
    expect(
      screenQueryParams({
        show: "offline",
        q: "lobby",
        sort: { columnId: "lastSeen", direction: "desc" },
      }),
    ).toEqual({ show: "offline", q: "lobby", sort: "-lastSeen" });
  });
});

describe("filterScreens", () => {
  it("shows every screen but the revoked ones under All", () => {
    expect(names(filterScreens(ROWS, "all", ""))).toEqual([
      "Lobby TV",
      "Lobby entrance",
      "Sales iPad",
      "Café wall",
    ]);
  });

  it("puts handhelds that are away under Offline", () => {
    expect(names(filterScreens(ROWS, "offline", ""))).toEqual([
      "Lobby entrance",
      "Sales iPad",
    ]);
    expect(names(filterScreens(ROWS, "online", ""))).toEqual([
      "Lobby TV",
      "Café wall",
    ]);
  });

  it("shows revoked screens only under Revoked", () => {
    expect(names(filterScreens(ROWS, "revoked", ""))).toEqual(["Old TV"]);
  });

  it("searches name and dashboard, case and accents folded", () => {
    expect(names(filterScreens(ROWS, "all", "LOBBY"))).toEqual([
      "Lobby TV",
      "Lobby entrance",
    ]);
    expect(names(filterScreens(ROWS, "all", "cafe"))).toEqual(["Café wall"]);
    expect(names(filterScreens(ROWS, "all", "umsatze"))).toEqual([
      "Sales iPad",
    ]);
    expect(names(filterScreens(ROWS, "all", "  ipad "))).toEqual([
      "Sales iPad",
    ]);
    expect(names(filterScreens(ROWS, "offline", "tv"))).toEqual([]);
    expect(names(filterScreens(ROWS, "revoked", "brand"))).toEqual(["Old TV"]);
  });
});

describe("screenCounts", () => {
  it("counts each tile, and Online and Offline add up to All", () => {
    const counts = screenCounts(ROWS);
    expect(counts).toEqual({ all: 4, online: 2, offline: 2, revoked: 1 });
    expect(counts.online + counts.offline).toBe(counts.all);
    expect(screenCounts([])).toEqual({
      all: 0,
      online: 0,
      offline: 0,
      revoked: 0,
    });
  });
});
