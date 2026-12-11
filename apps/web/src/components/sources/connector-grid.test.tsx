// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectorCatalogEntry } from "@netrics/contracts";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { LEAVE_GUARD_SELF } from "@/lib/leave-guard";

import { ConnectorGrid, filterConnectors } from "./connector-grid";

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
    authStrategies: [{ strategy: "token" }],
    available: true,
    unavailable: null,
    ...overrides,
  };
}

const CONNECTORS = [
  entry({
    id: "google-search-console",
    name: "Google Search Console",
    description: "Clicks and impressions of your site in Google Search.",
    category: "seo",
    authStrategies: [{ strategy: "oauth2", provider: "google", scopes: ["s"] }],
  }),
  entry({
    id: "vercel",
    name: "Vercel Web Analytics",
    description: "Visitors and page views of your Vercel projects.",
    category: "web",
  }),
  entry({
    id: "plausible",
    name: "Plausible",
    description: "Privacy-friendly web analytics.",
    category: "web",
  }),
  entry({
    id: "google-analytics",
    name: "Google Analytics",
    description: "Sessions and users of your properties.",
    category: "web",
    authStrategies: [{ strategy: "oauth2", provider: "google", scopes: ["s"] }],
    available: false,
    unavailable: {
      reason: "oauth_provider_not_configured",
      provider: "google",
    },
  }),
];

const hrefFor = (id: string) => `/workspaces/w/connections/new?connector=${id}`;

function render(
  props: Partial<Parameters<typeof ConnectorGrid>[0]> = {},
  locale: "en" | "de" = "en",
) {
  return renderI18n(
    <ConnectorGrid
      connectors={CONNECTORS}
      standings={{}}
      search=""
      category="all"
      hrefFor={hrefFor}
      onClearFilters={() => {}}
      {...props}
    />,
    locale,
  );
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("filterConnectors", () => {
  it("matches name and description, case and accents aside", () => {
    expect(
      filterConnectors(CONNECTORS, "VISITORS", "all").map((c) => c.id),
    ).toEqual(["vercel"]);
    expect(
      filterConnectors(CONNECTORS, "google", "all").map((c) => c.id),
    ).toEqual(["google-search-console", "google-analytics"]);
  });

  it("applies search and category together", () => {
    expect(
      filterConnectors(CONNECTORS, "google", "web").map((c) => c.id),
    ).toEqual(["google-analytics"]);
    expect(filterConnectors(CONNECTORS, "", "seo").map((c) => c.id)).toEqual([
      "google-search-console",
    ]);
    expect(filterConnectors(CONNECTORS, "plausible", "seo")).toEqual([]);
  });
});

describe("ConnectorGrid", () => {
  it("is one link per available connector, to its connect step", () => {
    const html = render();
    expect(html).toContain(
      'href="/workspaces/w/connections/new?connector=vercel"',
    );
    expect(html).toContain(
      'href="/workspaces/w/connections/new?connector=google-search-console"',
    );
    // The links stay in the wizard: the guard leaves them to it.
    expect(html.match(new RegExp(`${LEAVE_GUARD_SELF}=""`, "g"))).toHaveLength(
      3,
    );
    expect(html).toContain("Visitors and page views of your Vercel projects.");
  });

  it("shows an unavailable connector as a card with its reason, not a link", () => {
    const html = render();
    expect(html).not.toContain("connector=google-analytics");
    const card = html.slice(
      html.lastIndexOf("<li", html.indexOf("Google Analytics")),
      html.indexOf("</li>", html.indexOf("Google Analytics")),
    );
    expect(card).toContain('role="link"');
    expect(card).toContain('aria-disabled="true"');
    expect(card).toContain("Needs Google sign-in set up by an administrator");
  });

  it("filters by search and category together", () => {
    const html = render({ search: "google", category: "web" });
    expect(html).toContain("Google Analytics");
    expect(html).not.toContain("Google Search Console");
    expect(html).not.toContain("Vercel Web Analytics");
  });

  it("says when nothing matches and offers to clear the filters (en, de)", async () => {
    const onClearFilters = vi.fn();
    expect(render({ search: "zzz", category: "seo" })).toContain(
      "No source matches",
    );
    expect(render({ search: "zzz" }, "de")).toContain("Keine Quelle passt");
    ({ unmount } = await mountI18n(
      <ConnectorGrid
        connectors={CONNECTORS}
        standings={{}}
        search="zzz"
        category="all"
        hrefFor={hrefFor}
        onClearFilters={onClearFilters}
      />,
    ));
    expect(document.querySelectorAll("li")).toHaveLength(0);
    const clear = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Clear filters",
    );
    clear!.click();
    expect(onClearFilters).toHaveBeenCalledOnce();
  });

  it("shows how a connector already connected stands (en, de)", () => {
    const standings = {
      vercel: { connections: 2, attentionId: null },
      plausible: { connections: 1, attentionId: "c1" },
    };
    const html = render({ standings });
    expect(html).toContain("2 connected");
    expect(html).toContain("1 connected, needs attention");
    expect(render({ standings }, "de")).toContain("2 verbunden");
    // Not on a connector without sources.
    const card = html.slice(
      html.indexOf("Google Search Console"),
      html.indexOf("</a>", html.indexOf("Google Search Console")),
    );
    expect(card).not.toContain("connected");
  });

  it("marks a preview connector", () => {
    const html = render({
      connectors: [entry({ id: "example-ads", preview: true })],
    });
    expect(html).toContain(">Preview<");
    expect(
      render(
        { connectors: [entry({ id: "example-ads", preview: true })] },
        "de",
      ),
    ).toContain(">Vorschau<");
  });
});
