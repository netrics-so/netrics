import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeveloperProducts } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";

import { DeveloperProductsView, ProductForm } from "./developer-products";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-000000000002";
const SHOP = "00000000-0000-4000-8000-0000000000b1";
const TABLE = "00000000-0000-4000-8000-0000000000c1";
const read: DeveloperProducts = {
  requestId: REQUEST,
  name: "Developer Portfolio",
  sources: [
    {
      connectionId: "00000000-0000-4000-8000-0000000000a1",
      name: "Railway team",
      connectorId: "railway",
      resources: [
        {
          id: "rw-shop",
          name: "shop-api",
          domains: [],
          projectId: SHOP,
          via: "default",
        },
      ],
    },
    {
      connectionId: "00000000-0000-4000-8000-0000000000a2",
      name: "Sites",
      connectorId: "vercel",
      resources: [
        {
          id: "prj_shop",
          name: "shop-web",
          domains: ["shop.example"],
          projectId: SHOP,
          via: "link",
        },
      ],
    },
  ],
  projects: [{ id: SHOP, name: "Shop", archived: false }],
  slides: { [SHOP]: "project-0000000000000000" },
  memberships: { [SHOP]: "b".repeat(64) },
  tables: { projects: TABLE, links: TABLE },
};

const view = (locale: "en" | "de" = "en") =>
  renderI18n(
    <DeveloperProductsView
      workspaceId={W}
      install={{ requestId: REQUEST, name: "Developer Portfolio" }}
      initial={read}
      storeInstalls={[]}
      canSwap
      canCreateProject
      canRename
    />,
    locale,
  );

describe("the Developer Portfolio's products (#879)", () => {
  it("lists each product with its resources and its actions", () => {
    const html = view();
    expect(html).toContain("<strong>Shop</strong>");
    expect(html).toContain("shop-api (Railway) · shop-web (Vercel)");
    for (const label of ["Change Shop", "Rename Shop", "Unlink Shop"])
      expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain("Add a product");
  });

  it("speaks German", () => {
    const html = view("de");
    expect(html).toContain("Produkt hinzufügen");
    expect(html).toContain('aria-label="Verknüpfung von Shop aufheben"');
  });

  it("offers only Unlink for an archived project that still has a slide (en, de)", () => {
    const archived = {
      ...read,
      projects: [{ id: SHOP, name: "Shop", archived: true }],
    };
    for (const [locale, unlink, hint] of [
      ["en", "Unlink Shop", "This project is archived"],
      ["de", "Verknüpfung von Shop aufheben", "Dieses Projekt ist archiviert"],
    ] as const) {
      const html = renderI18n(
        <DeveloperProductsView
          workspaceId={W}
          install={{ requestId: REQUEST, name: "Developer Portfolio" }}
          initial={archived}
          storeInstalls={[]}
          canSwap
          canCreateProject
          canRename
        />,
        locale,
      );
      expect(html).toContain(`aria-label="${unlink}"`);
      expect(html).toContain(hint);
      expect(html).not.toContain('aria-label="Change Shop"');
      expect(html).not.toContain('aria-label="Rename Shop"');
    }
  });
});

describe("on a plain-HTTP origin (#879)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens the add form without crypto.randomUUID", () => {
    // An insecure context has getRandomValues, but no randomUUID or subtle.
    const { getRandomValues } = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: getRandomValues.bind(globalThis.crypto),
    });
    const html = renderI18n(
      <ProductForm
        read={read}
        editing={null}
        storeInstalls={[]}
        canCreateProject
        pending={false}
        onCancel={() => {}}
        onSave={() => {}}
        eachStore={async () => ({ outcomes: [], touched: [] })}
        workspaceId={W}
        requestId={REQUEST}
      />,
    );
    expect(html).toContain("Add a product");
  });
});
