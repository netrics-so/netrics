import { describe, expect, it, vi } from "vitest";

import type { Connection, ConnectorCatalogEntry } from "@netrics/contracts";

import { ConnectedStrip } from "./connected-strip";
import { ConnectorCatalogue } from "./connector-catalogue";
import { renderI18n } from "@/lib/i18n/test-render";
import { connectorStandings } from "@/lib/sources";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

const NOW = Date.parse("2026-10-04T12:00:00Z");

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
    brandColor: "#4285f4",
    authStrategies: [{ strategy: "oauth2", provider: "google", scopes: ["s"] }],
    metrics: [
      { key: "gsc.clicks", name: "Clicks" },
      { key: "gsc.impressions", name: "Impressions" },
      { key: "gsc.ctr", name: "CTR" },
      { key: "gsc.position", name: "Average position" },
      { key: "gsc.queries", name: "Queries" },
    ],
  }),
  entry({
    id: "vercel",
    name: "Vercel Web Analytics",
    category: "web",
    brandColor: "#000000",
    authStrategies: [{ strategy: "token" }],
    minRefreshIntervalSeconds: 3600,
  }),
  entry({
    id: "app-store-connect",
    name: "App Store Connect",
    category: "apps",
    authStrategies: [{ strategy: "signed-key", provider: "app-store-connect" }],
  }),
];

function connection(
  id: string,
  connectorId: string,
  name: string,
  health: Connection["state"]["health"],
  extra: Partial<Connection> = {},
): Connection {
  return {
    id,
    name,
    connectorId,
    connectorName: name,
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
      lastSuccessAt: health === "ok" ? "2026-10-04T11:51:00Z" : null,
      nextDueAt: null,
      consecutiveFailures: 0,
      pollIntervalSeconds: 300,
    },
    ...extra,
  };
}

const CONNECTIONS = [
  connection("c1", "vercel", "Marketing site", "ok"),
  connection("c2", "app-store-connect", "App Store Connect", "auth_failed"),
  connection("c3", "google-search-console", "Search Console", "pending", {
    setupPending: true,
    customApi: null,
  }),
];

describe("ConnectedStrip", () => {
  const html = renderI18n(
    <ConnectedStrip
      workspaceId="w"
      connections={CONNECTIONS}
      connectors={CONNECTORS}
      now={NOW}
    />,
  );

  it("shows each connection with its last sync and links to it", () => {
    expect(html).toContain('href="/workspaces/w/connections/c1"');
    expect(html).toContain("Marketing site");
    expect(html).toContain("Synced 9 minutes ago");
    expect(html).toContain('class="dot up"');
  });

  it("washes connections that need attention and says what to do", () => {
    expect(html.match(/source-chip--attention/g)).toHaveLength(2);
    expect(html).toContain("Key rejected · Fix key");
    expect(html).toContain("Setup unfinished · Finish setup");
    expect(html).toContain('href="/workspaces/w/connections/c3#finish-setup"');
  });

  it("draws icon tiles from the brand colour, no bitmaps", () => {
    expect(html).toContain("background:#000000");
    expect(html).not.toContain("<img");
  });

  it("shows a connector's logo where it has one, the tile otherwise (#965)", () => {
    const logo =
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';
    const connectors = CONNECTORS.map((connector) =>
      connector.id === "vercel" ? { ...connector, logo } : connector,
    );
    const withLogo = renderI18n(
      <ConnectedStrip
        workspaceId="w"
        connections={CONNECTIONS}
        connectors={connectors}
        now={NOW}
      />,
    );
    const images = withLogo.match(/<img [^>]*>/g) ?? [];
    expect(images).toHaveLength(1);
    expect(images[0]).toContain(
      `src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(logo)}"`,
    );
    expect(images[0]).toContain('alt=""');
    expect(withLogo).toContain("connector-icon--logo");
    // Vercel's tile gives way to the logo; the others keep theirs.
    expect(withLogo).not.toContain("background:#000000");
    expect(withLogo).toContain("background:#4285f4");
    expect(withLogo).toMatch(/connector-icon--small"[^>]*>AS</);
  });

  it("speaks German", () => {
    const de = renderI18n(
      <ConnectedStrip
        workspaceId="w"
        connections={CONNECTIONS}
        connectors={CONNECTORS}
        now={NOW}
      />,
      "de",
    );
    expect(de).toContain("Synchronisiert vor 9 Minuten");
    expect(de).toContain("Schlüssel abgelehnt · Schlüssel ersetzen");
  });
});

describe("ConnectorCatalogue", () => {
  const standings = connectorStandings(CONNECTIONS.slice(0, 2));

  function render(
    props: Partial<Parameters<typeof ConnectorCatalogue>[0]> = {},
  ) {
    return renderI18n(
      <ConnectorCatalogue
        workspaceId="w"
        connectors={CONNECTORS}
        standings={standings}
        mode={{ kind: "links", canCreate: true }}
        {...props}
      />,
    );
  }

  it("lists category pills for the categories present", () => {
    const html = render();
    expect(html).toContain('aria-pressed="true">All</button>');
    expect(html).toContain(">SEO</button>");
    expect(html).toContain(">Web</button>");
    expect(html).toContain(">Apps</button>");
    expect(html).not.toContain(">Revenue</button>");
  });

  it("offers Connect, Add another and Fix by how the connector stands", () => {
    const html = render();
    expect(html).toContain(
      'href="/workspaces/w/connections/new?connector=google-search-console"',
    );
    expect(html).toMatch(/class="catalogue-cta primary"[^>]*>Connect</);
    expect(html).toMatch(/aria-label="Add another Vercel Web Analytics/);
    expect(html).toContain('href="/workspaces/w/connections/c2"');
    expect(html).toMatch(/catalogue-cta--fix[^>]*>Fix</);
  });

  it("shows metric chips, auth and refresh", () => {
    const html = render();
    expect(html).toContain("<li>Clicks</li>");
    expect(html).toContain("<li>+1</li>");
    expect(html).toContain("Google sign-in");
    expect(html).toContain("every 5 min");
    expect(html).toContain("hourly");
    expect(html).toContain("API key");
  });

  it("filters by category but always shows the custom API card", () => {
    const html = render({ initialFilter: "seo" });
    expect(html).toContain("Google Search Console");
    expect(html).not.toContain("Vercel Web Analytics");
    expect(html).toContain("Custom API");
  });

  it("offers Build and Connect existing on the Custom API card (en, de)", () => {
    const none = render();
    expect(none).toMatch(
      /aria-label="Build a custom API" href="\/workspaces\/w\/custom-apis\/new">Build</,
    );
    expect(none).not.toContain("Connect existing");
    const some = render({ customApiDefinitionCount: 2 });
    expect(some).toMatch(
      /aria-label="Connect an existing custom API" href="\/workspaces\/w\/custom-apis">Connect existing</,
    );
    const de = renderI18n(
      <ConnectorCatalogue
        workspaceId="w"
        connectors={CONNECTORS}
        standings={standings}
        mode={{ kind: "links", canCreate: true }}
        customApiDefinitionCount={1}
      />,
      "de",
    );
    expect(de).toContain("Selbst gebaut");
    expect(de).toMatch(/aria-label="Eigene API bauen"[^>]*>Bauen</);
    expect(de).toMatch(/>Vorhandene verbinden</);
    // The wizard's pick mode links the same way.
    const pick = render({
      mode: { kind: "pick", selectedId: null, onPick: () => {} },
      customApiDefinitionCount: 1,
    });
    expect(pick).toContain('href="/workspaces/w/custom-apis/new"');
    expect(pick).toContain('href="/workspaces/w/custom-apis"');
  });

  it("shows logos on the cards that have one, initials otherwise (#965)", () => {
    const logo =
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';
    const html = render({
      connectors: CONNECTORS.map((connector) =>
        connector.id === "google-search-console"
          ? { ...connector, logo }
          : connector,
      ),
    });
    expect(html.match(/<img [^>]*>/g)).toHaveLength(1);
    expect(html).toMatch(
      /connector-icon--large connector-icon--logo"[^>]*><img [^>]*src="data:image\/svg\+xml/,
    );
    expect(html).toMatch(/connector-icon--large"[^>]*>VW</);
    // Custom API keeps its neutral tile.
    expect(html).toMatch(/background:var\(--chip\)[^>]*>CA</);
    expect(render()).not.toContain("<img");
  });

  it("offers Add another next to Fix when a connection is broken (#966)", () => {
    const html = render();
    const card = html.slice(
      html.indexOf("<h3>App Store Connect</h3>"),
      html.indexOf("</article>", html.indexOf("<h3>App Store Connect</h3>")),
    );
    expect(card).toMatch(/catalogue-cta--fix[^>]*>Fix</);
    expect(card).toContain(
      'href="/workspaces/w/connections/new?connector=app-store-connect"',
    );
    expect(card).toMatch(
      /aria-label="Add another App Store Connect connection"[^>]*>Add another</,
    );
  });

  it("shows the card without actions to viewers", () => {
    const html = render({
      mode: { kind: "links", canCreate: false },
      customApiDefinitionCount: 3,
    });
    expect(html).toContain("Turn your own JSON API into a source");
    expect(html).not.toContain("custom-apis");
  });

  it("offers no create actions to roles that cannot create", () => {
    const html = render({ mode: { kind: "links", canCreate: false } });
    expect(html).not.toContain("connections/new");
    // Fixing a connection stays available: its page says what the role may do.
    expect(html).toContain('href="/workspaces/w/connections/c2"');
  });

  it("marks a preview connector, in English and German (#378)", () => {
    const connectors = [
      ...CONNECTORS,
      // No connector of the bundle is a preview at the moment (#378).
      entry({
        id: "example-ads",
        name: "Example Ads",
        category: "ads",
        preview: true,
      }),
    ];
    const html = render({ connectors });
    expect(html.match(/class="catalogue-preview"/g)).toHaveLength(1);
    expect(html).toMatch(
      /Ads<span aria-hidden="true"> · <\/span><span class="catalogue-preview" title="Not final yet: this connector may still change.">Preview<\/span>/,
    );
    const de = renderI18n(
      <ConnectorCatalogue
        workspaceId="w"
        connectors={connectors}
        standings={standings}
        mode={{ kind: "links", canCreate: true }}
      />,
      "de",
    );
    expect(de).toMatch(/class="catalogue-preview"[^>]*>Vorschau</);
  });

  it("picks a connector in place in the wizard", () => {
    const html = render({
      mode: { kind: "pick", selectedId: "vercel", onPick: () => {} },
    });
    expect(html).not.toContain("connections/new");
    expect(html).toContain("catalogue-card catalogue-card--selected");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Selected</);
  });
});
