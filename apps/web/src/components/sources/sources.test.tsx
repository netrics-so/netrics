// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { Connection, ConnectorCatalogEntry } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ConnectorGrid, CustomApiCards } from "./connector-grid";
import { mountI18n } from "@/lib/i18n/test-render";
import { LEAVE_GUARD_SELF } from "@/lib/leave-guard";
import { connectorStandings } from "@/lib/sources";
import { allByRole, byRole, queryByRole } from "@/test/roles";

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
      authState:
        health === "pending"
          ? "ok"
          : health === "sync_failed"
            ? "outage"
            : health,
      authReason: null,
      lastSuccessAt: null,
      nextDueAt: null,
      consecutiveFailures: 0,
      pollIntervalSeconds: 300,
    },
  };
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(ui: Parameters<typeof mountI18n>[0], locale?: Locale) {
  await unmount?.();
  ({ unmount } = await mountI18n(ui, locale));
}

const grid = (
  props: Partial<Parameters<typeof ConnectorGrid>[0]> = {},
  locale: Locale = "en",
) =>
  mount(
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
  it("counts each connector's connections and the ones that need attention", async () => {
    const standings = connectorStandings([
      connection("c1", "vercel", "ok"),
      connection("c2", "vercel", "ok"),
      connection("c3", "app-store-connect", "auth_failed"),
    ]);
    await grid({ standings });
    expect(byRole("link", /Vercel Web Analytics/).textContent).toContain(
      "2 connected",
    );
    expect(byRole("link", /App Store Connect/).textContent).toContain(
      "1 connected, needs attention",
    );
    expect(byRole("link", /Google Search Console/).textContent).not.toContain(
      "connected",
    );
    // Adding another one is the card itself: no Fix link to the broken one.
    expect(
      allByRole("link").map((link) => link.getAttribute("href")),
    ).not.toContain("/workspaces/w/connections/c3");
    await grid({ standings }, "de");
    expect(byRole("link", /App Store Connect/).textContent).toContain(
      "1 verbunden, braucht Aufmerksamkeit",
    );
  });

  it("shows a logo where the connector has one, its initials otherwise", async () => {
    const logo =
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';
    await grid({
      connectors: CONNECTORS.map((connector) =>
        connector.id === "vercel" ? { ...connector, logo } : connector,
      ),
    });
    const vercel = byRole("link", /Vercel Web Analytics/);
    const image = vercel.querySelector("img")!;
    expect(image.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
    // Decorative: the name is the link's.
    expect(image.getAttribute("alt")).toBe("");
    expect(byRole("link", /Google Search Console/).querySelector("img")).toBe(
      null,
    );
    expect(byRole("link", /Google Search Console/).textContent).toMatch(/^GS/);
  });
});

describe("CustomApiCards", () => {
  it("offers Build, and Connect existing once the workspace has one (en, de)", async () => {
    await mount(<CustomApiCards workspaceId="w" definitionCount={0} />);
    expect(byRole("link", /Build a custom API/).getAttribute("href")).toBe(
      "/workspaces/w/custom-apis/new",
    );
    expect(queryByRole("link", /Connect an existing custom API/)).toBeNull();

    await mount(<CustomApiCards workspaceId="w" definitionCount={2} />);
    const existing = byRole("link", /Connect an existing custom API/);
    expect(existing.getAttribute("href")).toBe("/workspaces/w/custom-apis");
    expect(existing.textContent).toContain("The workspace has 2 custom APIs.");

    await mount(<CustomApiCards workspaceId="w" definitionCount={1} />, "de");
    expect(byRole("link", /Eigene API bauen/)).toBeTruthy();
    expect(byRole("link", /Vorhandene eigene API verbinden/)).toBeTruthy();
  });

  it("leaves the wizard: the leave guard asks about a typed draft", async () => {
    await mount(<CustomApiCards workspaceId="w" definitionCount={1} />);
    for (const link of allByRole("link"))
      expect(link.hasAttribute(LEAVE_GUARD_SELF)).toBe(false);
  });
});
