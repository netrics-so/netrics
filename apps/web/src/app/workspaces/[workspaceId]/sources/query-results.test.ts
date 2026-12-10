import { describe, expect, it } from "vitest";

import { sourcesDe } from "@/messages/sources/de";
import { sourcesEn } from "@/messages/sources/en";

import { queryResults, type KeyStrategy } from "./query-results";

const STRATEGIES: KeyStrategy[] = [
  {
    strategy: "signed-key",
    provider: "apple-ads",
    providerName: "Apple Ads",
    setup: { url: "https://ads.example/settings" },
  },
  {
    strategy: "signed-key",
    provider: "app-store-connect",
    providerName: "App Store Connect",
    setup: { url: "https://asc.example/keys" },
  },
];

const fill = (text: string, name: string) => text.replace("{name}", name);

describe("queryResults", () => {
  it("a plain delete is told once as a notice (en, de); another value tells nothing", () => {
    for (const [locale, t] of [
      ["en", sourcesEn.sources.connectedList],
      ["de", sourcesDe.sources.connectedList],
    ] as const) {
      const { notices, banners } = queryResults(
        { deleted: "1" },
        STRATEGIES,
        locale,
      );
      expect(banners).toEqual([]);
      expect(notices).toEqual([
        expect.objectContaining({
          param: "deleted",
          kind: "success",
          title: t.notices.deleted,
        }),
      ]);
    }
    expect(queryResults({ deleted: "yes" }, STRATEGIES, "en").notices).toEqual(
      [],
    );
  });

  it("a deleted connection whose key others still use names that key's provider (en, de)", () => {
    for (const [locale, t] of [
      ["en", sourcesEn.sources.connectedList],
      ["de", sourcesDe.sources.connectedList],
    ] as const) {
      for (const [provider, name] of [
        ["app-store-connect", "App Store Connect"],
        ["apple-ads", "Apple Ads"],
      ] as const) {
        const { notices, banners } = queryResults(
          { keyRemoved: provider, keyShared: "1" },
          STRATEGIES,
          locale,
        );
        expect(banners).toEqual([]);
        expect(notices).toHaveLength(1);
        expect(notices[0]!.detail).toBe(fill(t.notices.keyRemovedShared, name));
      }
    }
    expect(
      sourcesEn.sources.connectedList.notices.keyRemovedShared,
    ).not.toMatch(/Apple Ads/);
  });

  it("a key to revoke is a banner with the provider's page", () => {
    const { notices, banners } = queryResults(
      { keyRemoved: "app-store-connect" },
      STRATEGIES,
      "en",
    );
    expect(notices).toEqual([]);
    expect(banners[0]).toMatchObject({
      param: "keyRemoved",
      tone: "warning",
      link: {
        href: "https://asc.example/keys",
        label: "Revoke it in App Store Connect",
      },
    });
  });

  it("an unknown key provider tells nothing", () => {
    expect(
      queryResults({ keyRemoved: "nope", keyShared: "1" }, STRATEGIES, "en"),
    ).toEqual({ notices: [], banners: [] });
  });

  it("a failed disconnect is a banner with the permissions page; a revoked one a notice", () => {
    const failed = queryResults(
      { disconnected: "failed", provider: "google" },
      [],
      "en",
    );
    expect(failed.banners[0]?.link?.href).toBe(
      "https://myaccount.google.com/permissions",
    );
    const revoked = queryResults(
      { disconnected: "revoked", provider: "google" },
      [],
      "en",
    );
    expect(revoked.notices[0]?.title).toBe("Disconnected from Google");
  });
});
