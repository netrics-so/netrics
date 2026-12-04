import { describe, expect, it } from "vitest";

import {
  linkSuggestions,
  productSuggestions,
  suggestedWebsite,
  type ProductCandidate,
} from "./product-links";

describe("product links: a domain match before a name match (#987)", () => {
  const projects = [
    { name: "focus", domains: ["getfocus.example"] },
    { name: "focus-landing", domains: ["focus.app"] },
    { name: "notes", domains: [] },
  ];
  const of = (project: (typeof projects)[number]) => project.domains;

  it("suggests the website on the product's domain over the one named like it", () => {
    expect(
      suggestedWebsite("Focus", projects, "en", {
        product: ["www.focus.app"].map((d) => d.replace(/^www\./, "")),
        of,
      }),
    ).toMatchObject({ name: "focus-landing", by: "domain" });
  });

  it("falls back to the name without domains, or with a domain several share", () => {
    expect(suggestedWebsite("Focus", projects, "en")).toMatchObject({
      name: "focus",
      by: "name",
    });
    expect(
      suggestedWebsite(
        "Focus",
        [...projects, { name: "focus-docs", domains: ["docs.focus.app"] }],
        "en",
        { product: ["focus.app"], of },
      ),
    ).toMatchObject({ name: "focus", by: "name" });
    expect(
      suggestedWebsite("Habit", projects, "en", { product: [], of }),
    ).toBeNull();
  });

  it("groups apps of one website across stores before apps of one name", () => {
    const groups = linkSuggestions(
      [
        { key: "a:1", name: "Focus", source: "ios", domains: ["focus.app"] },
        {
          key: "p:1",
          name: "Focus Timer",
          source: "android",
          domains: ["focus.app"],
        },
        { key: "p:2", name: "Focus", source: "android" },
        { key: "a:2", name: "Notes", source: "ios" },
        { key: "p:3", name: "Notes", source: "android" },
      ],
      "en",
    );
    expect(
      groups.map((group) => ({
        keys: group.resources.map((resource) => resource.key),
        by: group.by,
      })),
    ).toEqual([
      { keys: ["a:1", "p:1"], by: "domain" },
      { keys: ["a:2", "p:3"], by: "name" },
    ]);
  });

  it("indexes domains: many apps on one seller domain take one pass", () => {
    // 20,000 apps of one developer site in one store, and its website: one
    // comparison per pair would not finish in the test's time.
    const resources = [
      ...Array.from({ length: 20_000 }, (_, index) => ({
        key: `a:${index}`,
        name: `App ${index}`,
        source: "ios",
        domains: ["acme.example"],
      })),
      {
        key: "w:1",
        name: "acme site",
        source: "vercel",
        domains: ["www.acme.example".slice(4)],
      },
    ];
    const started = performance.now();
    expect(linkSuggestions(resources, "en")).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("matches a subdomain with its parent across sources, never two siblings", () => {
    expect(
      linkSuggestions(
        [
          {
            key: "c:1",
            name: "x",
            source: "checks",
            domains: ["api.focus.app"],
          },
          { key: "v:1", name: "y", source: "vercel", domains: ["focus.app"] },
          { key: "s:1", name: "z", source: "gsc", domains: ["www2.focus.app"] },
          {
            key: "v:2",
            name: "w",
            source: "vercel",
            domains: ["a.vercel.app"],
          },
          {
            key: "c:2",
            name: "q",
            source: "checks",
            domains: ["b.vercel.app"],
          },
        ],
        "en",
      ).map((group) => group.resources.map((resource) => resource.key)),
      // Two siblings (api., www2.) are no one site; the first group wins.
    ).toEqual([["c:1", "v:1"]]);
  });

  it("suggests a domain group only when every member sees just that group", () => {
    // The app on api.focus.app sees one website (focus.app), but the
    // website sees two apps of that store below it: no domain group.
    expect(
      linkSuggestions(
        [
          { key: "a:1", name: "x", source: "ios", domains: ["api.focus.app"] },
          { key: "a:2", name: "y", source: "ios", domains: ["shop.focus.app"] },
          { key: "v:1", name: "z", source: "vercel", domains: ["focus.app"] },
        ],
        "en",
      ),
    ).toEqual([]);
  });

  it("leaves a domain shared by two apps of one store to the names", () => {
    const groups = linkSuggestions(
      [
        { key: "a:1", name: "Focus", source: "ios", domains: ["acme.example"] },
        { key: "a:2", name: "Notes", source: "ios", domains: ["acme.example"] },
        { key: "p:1", name: "Focus", source: "android" },
      ],
      "en",
    );
    expect(groups).toEqual([
      {
        resources: [
          expect.objectContaining({ key: "a:1" }),
          expect.objectContaining({ key: "p:1" }),
        ],
        by: "name",
      },
    ]);
  });
});

describe("product suggestions per source (#879)", () => {
  const resource = (
    id: string,
    name: string,
    domains: string[] = [],
  ): ProductCandidate => ({ id, name, domains });
  const sources = [
    {
      id: "vercel",
      resources: [
        resource("prj_focus", "focus.app", ["focus.app"]),
        resource("prj_notes", "notes", ["notes.example"]),
      ],
    },
    {
      id: "checks",
      resources: [
        resource("chk_api", "API up", ["api.focus.app"]),
        resource("chk_notes", "Focus", ["notes.example"]),
      ],
    },
    {
      id: "railway",
      resources: [resource("rw_focus", "Focus"), resource("rw_x", "x")],
    },
    { id: "posthog", resources: [resource("ph_1", "Main project")] },
  ];

  it("suggests by name, then brings along what shares the suggested website's domain", () => {
    const suggested = productSuggestions("Focus", sources, new Map(), "en");
    expect(
      Object.fromEntries(
        [...suggested].map(([source, entry]) => [
          source,
          [entry.resource.id, entry.by],
        ]),
      ),
    ).toEqual({
      // Named like it, and on the domain the health check suggests too.
      vercel: ["prj_focus", "domain"],
      // The health check named "Focus" checks another site: the domain wins.
      checks: ["chk_api", "domain"],
      railway: ["rw_focus", "name"],
    });
  });

  it("follows what the owner chose, and never overrides a choice of none", () => {
    const suggested = productSuggestions(
      "Something else",
      sources,
      new Map([
        ["vercel", sources[0]!.resources[0]!],
        ["railway", null],
      ]),
      "en",
    );
    expect(suggested.get("checks")).toMatchObject({
      resource: { id: "chk_api" },
      by: "domain",
    });
    expect(suggested.has("railway")).toBe(false);
    expect(suggested.has("vercel")).toBe(false);
    expect(suggested.has("posthog")).toBe(false);
  });
});
