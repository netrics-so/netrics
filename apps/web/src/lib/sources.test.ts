import { describe, expect, it } from "vitest";

import type { Connection, ConnectorCatalogEntry } from "@netrics/contracts";

import {
  connectorInitials,
  connectorStandings,
  iconTileStyle,
  needsAttention,
  presentCategories,
  refreshInterval,
} from "./sources";

type Health = Connection["state"]["health"];

function connection(
  overrides: {
    id?: string;
    connectorId?: string;
    health?: Health;
    setupPending?: boolean;
    oauth?: Connection["oauth"];
  } = {},
): Pick<Connection, "id" | "connectorId" | "setupPending" | "oauth" | "state"> {
  const health = overrides.health ?? "ok";
  return {
    id: overrides.id ?? "c1",
    connectorId: overrides.connectorId ?? "demo",
    setupPending: overrides.setupPending ?? false,
    oauth: overrides.oauth ?? null,
    state: {
      health,
      authState: health === "pending" ? "ok" : health,
      authReason: null,
      lastSuccessAt: null,
      nextDueAt: null,
      consecutiveFailures: 0,
      pollIntervalSeconds: 300,
    },
  };
}

describe("needsAttention", () => {
  it("leaves healthy and never-synced connections alone", () => {
    expect(needsAttention(connection())).toBe(false);
    expect(needsAttention(connection({ health: "pending" }))).toBe(false);
    expect(needsAttention(connection({ setupPending: true }))).toBe(true);
    expect(needsAttention(connection({ health: "outage" }))).toBe(true);
  });
});

describe("catalogue standing", () => {
  const connections = [
    connection({ id: "a", connectorId: "vercel" }),
    connection({ id: "b", connectorId: "vercel", health: "auth_failed" }),
    connection({ id: "c", connectorId: "demo" }),
  ];
  const standings = connectorStandings(connections);

  it("counts the connections and names the first in trouble", () => {
    expect(standings.vercel).toEqual({ connections: 2, attentionId: "b" });
    expect(standings.demo).toEqual({ connections: 1, attentionId: null });
    expect(standings["app-store-connect"]).toBeUndefined();
  });
});

describe("categories", () => {
  const connectors = [
    { id: "x", category: "web" },
    { id: "y", category: "other" },
    { id: "z", category: "seo" },
  ] as Pick<ConnectorCatalogEntry, "id" | "category">[];

  it("lists present categories in filter order", () => {
    expect(presentCategories(connectors)).toEqual(["seo", "web", "other"]);
  });
});

describe("refreshInterval", () => {
  it("counts in the largest whole unit", () => {
    expect(refreshInterval(300)).toEqual({ unit: "minutes", count: 5 });
    expect(refreshInterval(3600)).toEqual({ unit: "hours", count: 1 });
    expect(refreshInterval(5400)).toEqual({ unit: "minutes", count: 90 });
    expect(refreshInterval(86_400 * 2)).toEqual({ unit: "days", count: 2 });
    expect(refreshInterval(10)).toEqual({ unit: "minutes", count: 1 });
  });
});

describe("connector icon", () => {
  it("takes up to two initials", () => {
    expect(connectorInitials("Google Search Console")).toBe("GS");
    expect(connectorInitials("Vercel Web Analytics")).toBe("VW");
    expect(connectorInitials("Demo-Connector")).toBe("DC");
    expect(connectorInitials("vercel")).toBe("V");
    expect(connectorInitials("  ")).toBe("?");
  });

  it("picks readable initials on the brand colour, neutral without one", () => {
    expect(iconTileStyle("#000000")).toEqual({
      background: "#000000",
      color: "#ffffff",
    });
    expect(iconTileStyle("#4285f4").color).toBe("#ffffff");
    expect(iconTileStyle("#fbbc05").color).toBe("var(--text)");
    expect(iconTileStyle(null)).toEqual({
      background: "var(--chip)",
      color: "var(--text-2)",
    });
    expect(iconTileStyle("red").background).toBe("var(--chip)");
  });
});
