import { describe, expect, it } from "vitest";
import type { StoreTemplateProducts } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";
import { sameNameSuggestions, suggestedWebsite } from "@/lib/product-links";

import {
  isLinked,
  linkRequest,
  StoreProductLinks,
} from "./store-product-links";

const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-0000000000f1";
const APPLE = "00000000-0000-4000-8000-0000000000a1";
const PLAY = "00000000-0000-4000-8000-0000000000a2";
const PRODUCTS_TABLE = "00000000-0000-4000-8000-0000000000b1";
const MAPPING_TABLE = "00000000-0000-4000-8000-0000000000b2";

type Product = StoreTemplateProducts["products"][number];
const product = (
  productId: string,
  name: string,
  apps: [string, string, Product["apps"][number]["connectorId"]][],
): Product => ({
  productId,
  name,
  apps: apps.map(([connectionId, appId, connectorId]) => ({
    connectionId,
    appId,
    name,
    connectorId,
  })),
  icon: null,
  iconSource: null,
  pricing: "auto",
  hadProceeds: false,
  paid: false,
  notEditable: null,
  website: null,
});
const products: StoreTemplateProducts = {
  requestId: REQUEST,
  products: [
    product("product:focus", "Focus", [
      [APPLE, "1", "app-store-connect"],
      [PLAY, "com.focus", "google-play"],
    ]),
    product(`${APPLE}:2`, "Habit", [[APPLE, "2", "app-store-connect"]]),
    product(`${PLAY}:com.habit`, "habit ", [
      [PLAY, "com.habit", "google-play"],
    ]),
    product(`${APPLE}:3`, "Alone", [[APPLE, "3", "app-store-connect"]]),
  ],
  websites: [],
  tables: { products: PRODUCTS_TABLE, mapping: MAPPING_TABLE },
  domains: {},
  slides: {},
};
const accounts = new Map([
  [APPLE, "Apple team"],
  [PLAY, "Play account"],
]);
const render = (
  props: Partial<Parameters<typeof StoreProductLinks>[0]> = {},
  locale: "en" | "de" = "en",
) =>
  renderI18n(
    <StoreProductLinks
      workspaceId={W}
      requestId={REQUEST}
      products={products}
      accounts={accounts}
      fixedApp={false}
      blocked={null}
      updatePath="/update"
      onLinked={() => {}}
      {...props}
    />,
    locale,
  );

describe("linking the same product on the install page (#783)", () => {
  it("suggests apps of the same name in different stores, ticked", () => {
    const html = render();
    expect(html).toContain("Link “Habit” across stores");
    expect(html).toMatch(/<input type="checkbox" checked=""/);
    expect(html).toContain("App Store Connect · Apple team");
    expect(html).toContain("Google Play · Play account");
    // One click confirms every ticked suggestion.
    expect(html).toContain('class="primary">Link 1 product</button>');
    // The linked product, with the way to unlink it.
    expect(html).toContain("<strong>Focus</strong>");
    expect(html).toContain('aria-label="Unlink Focus"');
    expect(html).not.toContain("Link “Alone”");
    expect(render({}, "de")).toContain("1 Produkt verknüpfen");
  });

  it("sends only the change, on the tables it was made on", () => {
    const suggestion = sameNameSuggestions(
      products.products
        .filter((entry) => !isLinked(entry))
        .map((entry) => ({
          ...entry.apps[0]!,
          key: entry.productId,
          source: entry.apps[0]!.connectorId,
        })),
      "en",
    );
    expect(suggestion).toHaveLength(1);
    const productId = "product:00000000-0000-4000-8000-0000000000c1";
    // The linked Focus is not sent: it stays as it is.
    expect(
      linkRequest(products, [{ productId, apps: suggestion[0]! }]),
    ).toEqual({
      tables: { products: PRODUCTS_TABLE, mapping: MAPPING_TABLE },
      link: [
        {
          productId,
          name: "Habit",
          apps: [
            { connectionId: APPLE, appId: "2" },
            { connectionId: PLAY, appId: "com.habit" },
          ],
        },
      ],
      unlink: [],
    });
    // Unlinking names the apps the owner saw in the product.
    expect(linkRequest(products, [], [products.products[0]!])).toEqual({
      tables: { products: PRODUCTS_TABLE, mapping: MAPPING_TABLE },
      link: [],
      unlink: [
        {
          productId: "product:focus",
          apps: [
            { connectionId: APPLE, appId: "1" },
            { connectionId: PLAY, appId: "com.focus" },
          ],
        },
      ],
    });
  });

  it("waits while changes beside it are unsaved, and leaves a one-app dashboard alone", () => {
    const blocked = render({ blocked: "Save the identity first." });
    expect(blocked).toContain("Save the identity first.");
    expect(blocked).toMatch(/<fieldset class="stack" disabled=""/);
    const fixed = render({ fixedApp: true });
    expect(fixed).toContain("This dashboard shows one app");
    expect(fixed).not.toContain("Link “Habit”");
  });

  it("ticks no more suggestions than one link request takes", () => {
    // 101 pairs of the same name in both stores.
    const many: StoreTemplateProducts = {
      ...products,
      products: Array.from({ length: 101 }, (_, n) => [
        product(`${APPLE}:${n}`, `App ${n}`, [
          [APPLE, String(n), "app-store-connect"],
        ]),
        product(`${PLAY}:com.app${n}`, `App ${n}`, [
          [PLAY, `com.app${n}`, "google-play"],
        ]),
      ]).flat(),
    };
    const html = render({ products: many });
    expect(html).toContain('class="primary">Link 100 products</button>');
    expect(html).toContain(
      "101 suggestions: the first 100 are linked now, the others after.",
    );
    expect(html.match(/type="checkbox" checked=""/g)).toHaveLength(100);
  });
});

describe("suggesting a website (#783)", () => {
  it("suggests the one project named like the app, domain ending aside", () => {
    const projects = [
      { id: "1", name: "focus-app.com" },
      { id: "2", name: "habit" },
      { id: "3", name: "Habit" },
    ];
    expect(suggestedWebsite("Focus App", projects, "en")?.id).toBe("1");
    // Two projects read the same: no guess.
    expect(suggestedWebsite("Habit", projects, "en")).toBeNull();
    expect(suggestedWebsite("Other", projects, "en")).toBeNull();
  });
});
