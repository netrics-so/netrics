// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectorCatalogEntry } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { LEAVE_GUARD_SELF } from "@/lib/leave-guard";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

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

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function render(
  props: Partial<Parameters<typeof ConnectorGrid>[0]> = {},
  locale: Locale = "en",
) {
  await unmount?.();
  ({ unmount } = await mountI18n(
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
  ));
}

/** The connectors' cards that can be followed, by name. */
const followable = () =>
  allByRole("link").filter(
    (link) => link.getAttribute("aria-disabled") !== "true",
  );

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
  it("is one link per available connector, to its connect step", async () => {
    await render();
    const vercel = byRole("link", /Vercel Web Analytics/);
    expect(vercel.getAttribute("href")).toBe(
      "/workspaces/w/connections/new?connector=vercel",
    );
    // Its name holds the whole description, even cut to two lines.
    expect(vercel.textContent).toContain(
      "Visitors and page views of your Vercel projects.",
    );
    expect(followable()).toHaveLength(3);
    // The links stay in the wizard: the guard leaves them to it.
    for (const link of followable())
      expect(link.hasAttribute(LEAVE_GUARD_SELF)).toBe(true);
  });

  it("shows an unavailable connector as a card with its reason, not a link", async () => {
    await render();
    const card = byRole("link", /Google Analytics/);
    expect(card.getAttribute("aria-disabled")).toBe("true");
    expect(card.hasAttribute("href")).toBe(false);
    expect(accessibleDescription(card)).toBe(
      "Needs Google sign-in set up by an administrator",
    );
  });

  it("filters by search and category together", async () => {
    await render({ search: "google", category: "web" });
    expect(allByRole("link").map((link) => link.textContent)).toEqual([
      expect.stringMatching(/Google Analytics/),
    ]);
  });

  it("says when nothing matches and offers to clear the filters (en, de)", async () => {
    const onClearFilters = vi.fn();
    await render({ search: "zzz", category: "seo", onClearFilters });
    expect(allByRole("link")).toHaveLength(0);
    expect(queryByRole("list")).toBeNull();
    expect(hasText("No source matches")).toBe(true);
    await act(async () => byRole("button", "Clear filters").click());
    expect(onClearFilters).toHaveBeenCalledOnce();

    await render({ search: "zzz" }, "de");
    expect(hasText("Keine Quelle passt")).toBe(true);
    expect(byRole("button", "Filter zurücksetzen")).toBeTruthy();
  });

  it("shows how a connector already connected stands (en, de)", async () => {
    const standings = {
      vercel: { connections: 2, attentionId: null },
      plausible: { connections: 1, attentionId: "c1" },
    };
    await render({ standings });
    expect(byRole("link", /Vercel Web Analytics/).textContent).toContain(
      "2 connected",
    );
    expect(byRole("link", /Plausible/).textContent).toContain(
      "1 connected, needs attention",
    );
    // Not on a connector without sources.
    expect(byRole("link", /Google Search Console/).textContent).not.toContain(
      "connected",
    );
    await render({ standings }, "de");
    expect(byRole("link", /Vercel Web Analytics/).textContent).toContain(
      "2 verbunden",
    );
  });

  it("marks a preview connector (en, de)", async () => {
    const connectors = [entry({ id: "example-ads", preview: true })];
    await render({ connectors });
    expect(byRole("link", /example-ads/).textContent).toContain("Preview");
    await render({ connectors }, "de");
    expect(byRole("link", /example-ads/).textContent).toContain("Vorschau");
  });
});
