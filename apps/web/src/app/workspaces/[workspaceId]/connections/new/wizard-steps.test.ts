import { describe, expect, it } from "vitest";

import type { ConnectorCatalogEntry } from "@netrics/contracts";

import { WIZARD_STEPS, resolveStep, stepHref, stepsFor } from "./wizard-steps";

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

/** Projects to choose after the token check (Vercel). */
const PROJECTS = entry({ id: "vercel", supportsResourceSelection: true });
/** A token and nothing to choose (Railway). */
const PLAIN = entry({ id: "railway" });
/** Insights chosen per project (PostHog). */
const OPTIONS = entry({
  id: "posthog",
  configOptions: [{ key: "insights", maxSelected: 20 }],
});
/** Retention to choose per dataset. */
const DATASETS = entry({
  id: "stripe",
  datasets: [
    {
      key: "charges",
      name: "Charges",
      retentionDays: 365,
      presetDays: 365,
    } as never,
  ],
});
/** Signs in at Google; its settings are chosen on the way back. */
const OAUTH = entry({
  id: "google-search-console",
  authStrategies: [{ strategy: "oauth2", provider: "google", scopes: ["s"] }],
});
/** Its own guided setup chooses the ad accounts (Apple Ads). */
const APPLE_ADS = entry({
  id: "apple-ads",
  authStrategies: [
    {
      strategy: "signed-key",
      provider: "apple-ads",
      providerName: "Apple Ads",
      fields: [],
    } as never,
  ],
});
const UNAVAILABLE = entry({
  id: "google-analytics",
  authStrategies: [{ strategy: "oauth2", provider: "google", scopes: ["s"] }],
  available: false,
  unavailable: {
    reason: "oauth_provider_not_configured",
    provider: "google",
  } as never,
});

describe("stepsFor", () => {
  it("names the four steps in order", () => {
    expect(WIZARD_STEPS).toEqual(["choose", "connect", "pick", "done"]);
  });

  it("shows all four steps before a connector is chosen", () => {
    expect(stepsFor(null)).toEqual(["choose", "connect", "pick", "done"]);
  });

  it.each([
    ["resources to select", PROJECTS],
    ["config options to choose", OPTIONS],
    ["retention to choose", DATASETS],
    ["settings chosen after the provider's sign-in", OAUTH],
  ])("has a pick step for a connector with %s", (_, connector) => {
    expect(stepsFor(connector)).toEqual(["choose", "connect", "pick", "done"]);
  });

  it.each([
    ["nothing to choose", PLAIN],
    ["a guided setup that chooses itself", APPLE_ADS],
  ])("leaves pick out for a connector with %s", (_, connector) => {
    expect(stepsFor(connector)).toEqual(["choose", "connect", "done"]);
  });
});

describe("resolveStep", () => {
  const none = { connector: null, hasDraft: false, connection: null };

  it("is choose without a connector, whatever was asked", () => {
    for (const requested of [
      undefined,
      "choose",
      "connect",
      "pick",
      "done",
      "nope",
    ])
      expect(resolveStep({ ...none, requested }), String(requested)).toBe(
        "choose",
      );
  });

  it("never opens done without a connection", () => {
    expect(resolveStep({ ...none, requested: "done" })).toBe("choose");
    expect(
      resolveStep({
        requested: "done",
        connector: PROJECTS,
        hasDraft: true,
        connection: null,
      }),
    ).toBe("connect");
  });

  it("opens connect for a chosen connector, also without a step", () => {
    for (const requested of [undefined, "connect", "nope", "done"])
      expect(
        resolveStep({
          requested,
          connector: PROJECTS,
          hasDraft: false,
          connection: null,
        }),
        String(requested),
      ).toBe("connect");
  });

  it("goes back to choose when asked, with the connector kept", () => {
    expect(
      resolveStep({
        requested: "choose",
        connector: PROJECTS,
        hasDraft: true,
        connection: null,
      }),
    ).toBe("choose");
  });

  it("opens pick only with a previewed draft", () => {
    const pick = { requested: "pick", connector: PROJECTS, connection: null };
    expect(resolveStep({ ...pick, hasDraft: false })).toBe("connect");
    expect(resolveStep({ ...pick, hasDraft: true })).toBe("pick");
  });

  it("never opens pick for a connector without one", () => {
    expect(
      resolveStep({
        requested: "pick",
        connector: PLAIN,
        hasDraft: true,
        connection: null,
      }),
    ).toBe("connect");
  });

  it("keeps an unavailable connector on choose", () => {
    expect(
      resolveStep({
        requested: "connect",
        connector: UNAVAILABLE,
        hasDraft: false,
        connection: null,
      }),
    ).toBe("choose");
  });

  it("opens pick for a pending connection (back from the provider)", () => {
    for (const requested of [undefined, "pick", "done", "choose", "nope"])
      expect(
        resolveStep({
          requested,
          connector: OAUTH,
          hasDraft: false,
          connection: { setupPending: true },
        }),
        String(requested),
      ).toBe("pick");
  });

  it("opens done for a finished connection", () => {
    expect(
      resolveStep({
        requested: "done",
        connector: PROJECTS,
        hasDraft: false,
        connection: { setupPending: false },
      }),
    ).toBe("done");
    expect(
      resolveStep({
        requested: "done",
        connector: null,
        hasDraft: false,
        connection: { setupPending: false },
      }),
    ).toBe("done");
  });
});

describe("stepHref", () => {
  const base = "/workspaces/w/connections/new";

  it("keeps choose's search and category, and leaves out the defaults", () => {
    expect(
      stepHref(base, { step: "choose", q: "google", category: "seo" }),
    ).toBe(`${base}?q=google&category=seo`);
    expect(
      stepHref(base, {
        step: "choose",
        connector: "vercel",
        q: "web an",
        category: "all",
      }),
    ).toBe(`${base}?connector=vercel&step=choose&q=web+an`);
    expect(stepHref(base, { step: "choose", q: " " })).toBe(base);
  });

  it("names the connector and step, or the connection for done", () => {
    expect(stepHref(base, { step: "pick", connector: "vercel" })).toBe(
      `${base}?connector=vercel&step=pick`,
    );
    expect(stepHref(base, { step: "done", connection: "c1" })).toBe(
      `${base}?connection=c1&step=done`,
    );
  });
});
