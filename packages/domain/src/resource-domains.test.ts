import { describe, expect, it } from "vitest";

import {
  domainsMatch,
  normalizeDomain,
  normalizeDomains,
  RESOURCE_DOMAINS_MAX,
  sameSite,
} from "./resource-domains.js";

describe("resource domains (#987)", () => {
  it("normalizes hosts and URLs to one form", () => {
    expect(normalizeDomain("Focus.App")).toBe("focus.app");
    expect(normalizeDomain("https://www.focus.app/support?x=1")).toBe(
      "focus.app",
    );
    expect(normalizeDomain("focus.app.")).toBe("focus.app");
    expect(normalizeDomain("http://api.focus.app:8080/health")).toBe(
      "api.focus.app",
    );
    expect(normalizeDomain("bücher.example")).toBe("xn--bcher-kva.example");
  });

  it("keeps no IP address, single label, shared host or non-host", () => {
    for (const value of [
      "",
      "localhost",
      "10.0.0.1",
      "https://[::1]/",
      "github.com",
      "https://apps.apple.com/app/id1",
      "not a host",
      "a_b.example",
    ])
      expect(normalizeDomain(value), value).toBeNull();
  });

  it("stores each domain once, in order, at most the maximum", () => {
    expect(
      normalizeDomains(["www.focus.app", "focus.app", "x", "docs.focus.app"]),
    ).toEqual(["focus.app", "docs.focus.app"]);
    expect(
      normalizeDomains(
        Array.from({ length: 30 }, (_, index) => `s${index}.focus.app`),
      ),
    ).toHaveLength(RESOURCE_DOMAINS_MAX);
  });

  it("matches one site and its subdomains, never two siblings", () => {
    expect(sameSite("focus.app", "focus.app")).toBe(true);
    expect(sameSite("api.focus.app", "focus.app")).toBe(true);
    expect(sameSite("focus.app", "status.focus.app")).toBe(true);
    expect(sameSite("a.vercel.app", "b.vercel.app")).toBe(false);
    expect(sameSite("notfocus.app", "focus.app")).toBe(false);
    expect(domainsMatch(["x.example", "focus.app"], ["api.focus.app"])).toBe(
      true,
    );
    expect(domainsMatch(null, ["focus.app"])).toBe(false);
    expect(domainsMatch([], [])).toBe(false);
  });
});
