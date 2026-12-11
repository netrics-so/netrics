import { describe, expect, it } from "vitest";

import type { Connection, ConnectorCatalogEntry } from "@netrics/contracts";

import { ConnectorGrid, CustomApiCards } from "./connector-grid";
import { renderI18n } from "@/lib/i18n/test-render";
import { LEAVE_GUARD_SELF } from "@/lib/leave-guard";
import { connectorStandings } from "@/lib/sources";

// The connector grid of Add source's first step (plan Task 19) as the
// wizard fills it: the workspace's connections become each card's
// standing, logos stand in for initials, and the custom API cards leave
// the wizard for the builder.

function entry(
  overrides: Partial<ConnectorCatalogEntry> & { id: string },
): ConnectorCatalogEntry {
  return {
    name: overrides.id,
    version: "1.0.0",
    description: `About ${overrides.id}.`,
    metricsCount: 1,
    category: "other",
    brandColor: null,
    metrics: [],
    minRefreshIntervalSeconds: 300,
    supportsBackfill: false,
    configSchema: { type: "object", properties: {} },
    authStrategies: [{ strategy: "none" }],
    available: true,
    unavailable: null,
    ...overrides,
  };
}

const CONNECTORS = [
  entry({
    id: "google-search-console",
    name: "Google Search Console",
    category: "seo",
    authStrategies: [{ strategy: "oauth2", provider: "google", scopes: ["s"] }],
  }),
  entry({ id: "vercel", name: "Vercel Web Analytics", category: "web" }),
  entry({ id: "app-store-connect", name: "App Store Connect" }),
];

function connection(
  id: string,
  connectorId: string,
  health: Connection["state"]["health"],
): Connection {
  return {
    id,
    name: id,
    connectorId,
    connectorName: connectorId,
    connectorVersion: "1.0.0",
    projectId: null,
    hasCredentials: true,
    oauth: null,
    setupPending: false,
    customApi: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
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

const grid = (
  props: Partial<Parameters<typeof ConnectorGrid>[0]> = {},
  locale: "en" | "de" = "en",
) =>
  renderI18n(
    <ConnectorGrid
      connectors={CONNECTORS}
      standings={{}}
      search=""
      category="all"
      hrefFor={(id) => `/w/new?connector=${id}`}
      onClearFilters={() => {}}
      {...props}
    />,
    locale,
  );

describe("ConnectorGrid with the workspace's sources", () => {
  it("counts each connector's connections and the ones that need attention", () => {
    const standings = connectorStandings([
      connection("c1", "vercel", "ok"),
      connection("c2", "vercel", "ok"),
      connection("c3", "app-store-connect", "auth_failed"),
    ]);
    const html = grid({ standings });
    const card = (name: string) =>
      html.slice(html.indexOf(name), html.indexOf("</a>", html.indexOf(name)));
    expect(card("Vercel Web Analytics")).toContain("2 connected");
    expect(card("App Store Connect")).toContain("1 connected, needs attention");
    expect(card("Google Search Console")).not.toContain("connected");
    // Adding another one is the card itself: no Fix link inside it.
    expect(html).not.toContain("/connections/c3");
    expect(grid({ standings }, "de")).toContain(
      "1 verbunden, braucht Aufmerksamkeit",
    );
  });

  it("shows a logo where the connector has one, its initials otherwise", () => {
    const logo =
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';
    const html = grid({
      connectors: CONNECTORS.map((connector) =>
        connector.id === "vercel" ? { ...connector, logo } : connector,
      ),
    });
    expect(html.match(/<img [^>]*>/g)).toHaveLength(1);
    expect(html).toMatch(/<img [^>]*src="data:image\/svg\+xml/);
    expect(html).toContain(">GS<");
    expect(html).toContain(">AS<");
  });
});

describe("CustomApiCards", () => {
  it("offers Build, and Connect existing once the workspace has one (en, de)", () => {
    const none = renderI18n(
      <CustomApiCards workspaceId="w" definitionCount={0} />,
    );
    expect(none).toContain('href="/workspaces/w/custom-apis/new"');
    expect(none).toContain("Build a custom API");
    expect(none).not.toContain('href="/workspaces/w/custom-apis"');
    const some = renderI18n(
      <CustomApiCards workspaceId="w" definitionCount={2} />,
    );
    expect(some).toContain('href="/workspaces/w/custom-apis"');
    expect(some).toContain("Connect an existing custom API");
    const de = renderI18n(
      <CustomApiCards workspaceId="w" definitionCount={1} />,
      "de",
    );
    expect(de).toContain("Eigene API bauen");
    expect(de).toContain("Vorhandene eigene API verbinden");
  });

  it("leaves the wizard: the leave guard asks about a typed draft", () => {
    const html = renderI18n(
      <CustomApiCards workspaceId="w" definitionCount={1} />,
    );
    expect(html).not.toContain(LEAVE_GUARD_SELF);
  });
});
