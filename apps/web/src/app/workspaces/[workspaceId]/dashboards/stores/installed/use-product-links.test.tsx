// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreTemplateProducts } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { sameNameSuggestions } from "@/lib/product-links";
import { click } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
} from "@/test/roles";

import { InstalledPage } from "./installed-page";
import { ProductsTab } from "./products-tab";
import {
  draftOnFresh,
  isLinked,
  linkRequest,
  useProductLinks,
  type ProductLinks,
} from "./use-product-links";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const linkStoreTemplateProducts = vi.fn();
const getStoreTemplateProducts = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  linkStoreTemplateProducts: (...args: unknown[]) =>
    linkStoreTemplateProducts(...args) as unknown,
  getStoreTemplateProducts: (...args: unknown[]) =>
    getStoreTemplateProducts(...args) as unknown,
}));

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
const accounts = { [APPLE]: "Apple team", [PLAY]: "Play account" };
/** The products once Habit is linked. */
const linkedHabit: StoreTemplateProducts = {
  ...products,
  products: [
    products.products[0]!,
    product("product:habit", "Habit", [
      [APPLE, "2", "app-store-connect"],
      [PLAY, "com.habit", "google-play"],
    ]),
    products.products[3]!,
  ],
  tables: { products: "p2", mapping: "m2" },
};

let hook: ProductLinks;
function Probe(props: Parameters<typeof useProductLinks>[0]) {
  hook = useProductLinks(props);
  return null;
}
const leave = vi.fn();
const mounted: { unmount(): Promise<void> }[] = [];
async function mountHook(value: StoreTemplateProducts = products) {
  mounted.push(
    await mountI18n(
      createElement(Probe, {
        workspaceId: W,
        requestId: REQUEST,
        products: value,
        leave: { label: "Back to Templates", onLeave: leave },
        changedText: (names) => `changed: ${names.join(", ")}`,
      }),
    ),
  );
}
async function mountTab(
  props: Partial<Parameters<typeof ProductsTab>[0]> = {},
  locale: "en" | "de" = "en",
) {
  mounted.push(
    await mountI18n(
      createElement(ProductsTab, {
        workspaceId: W,
        requestId: REQUEST,
        products,
        accounts,
        fixedApp: false,
        ...props,
      }),
      locale,
    ),
  );
}
const run = (action: () => unknown) =>
  act(async () => {
    await action();
  });

beforeEach(() => {
  linkStoreTemplateProducts.mockReset();
  getStoreTemplateProducts.mockReset();
  leave.mockReset();
});
afterEach(async () => {
  while (mounted.length) await mounted.pop()!.unmount();
});

describe("useProductLinks (#783)", () => {
  it("suggests apps of the same name in different stores, ticked, and lists the linked products", async () => {
    await mountHook();
    expect(hook.linked.map((entry) => entry.name)).toEqual(["Focus"]);
    expect(hook.keeps("product:focus")).toBe(true);
    expect(hook.suggestions.map((entry) => [entry.name, entry.chosen])).toEqual(
      [["Habit", true]],
    );
    // A proposal is not the person's work: nothing to guard yet.
    expect(hook.dirty).toBe(false);
    expect(hook.linking).toBe(1);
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

  it("is unsaved once a suggestion is left out or a link is marked to unlink", async () => {
    await mountHook();
    await run(() => hook.toggleSuggestion(`${APPLE}:2`, false));
    expect(hook.dirty).toBe(true);
    expect(hook.linking).toBe(0);
    await run(() => hook.toggleSuggestion(`${APPLE}:2`, true));
    expect(hook.dirty).toBe(false);
    await run(() => hook.keepLink("product:focus", false));
    expect(hook.dirty).toBe(true);
    expect(hook.unlinking).toBe(1);
  });

  it("saves the links and the unlinks in one request, once, then starts clean on the answer", async () => {
    await mountHook();
    await run(() => hook.keepLink("product:focus", false));
    let release!: (value: unknown) => void;
    linkStoreTemplateProducts.mockReturnValue(
      new Promise((resolve) => (release = resolve)),
    );
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await run(() => {
      first = hook.save();
      second = hook.save();
    });
    expect(linkStoreTemplateProducts).toHaveBeenCalledOnce();
    const [, , body] = linkStoreTemplateProducts.mock.calls[0]! as [
      string,
      string,
      ReturnType<typeof linkRequest>,
    ];
    expect(body.tables).toEqual(products.tables);
    expect(body.link).toHaveLength(1);
    expect(body.link![0]!.productId).toMatch(/^product:[0-9a-f-]{36}$/);
    expect(body.unlink!.map((entry) => entry.productId)).toEqual([
      "product:focus",
    ]);
    await run(() => release(linkedHabit));
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(hook.dirty).toBe(false);
    expect(hook.linked.map((entry) => entry.name)).toEqual(["Focus", "Habit"]);
    expect(hook.suggestions).toEqual([]);
  });

  it("a retry after a lost answer links the same product, never a second", async () => {
    await mountHook();
    linkStoreTemplateProducts.mockRejectedValueOnce(new ApiError(503, "x"));
    await run(() => hook.save());
    expect(hook.error).toBeTruthy();
    linkStoreTemplateProducts.mockResolvedValueOnce(linkedHabit);
    await run(() => hook.save());
    const ids = linkStoreTemplateProducts.mock.calls.map(
      (call) => (call[2] as ReturnType<typeof linkRequest>).link![0]!.productId,
    );
    expect(ids[0]).toBe(ids[1]);
  });

  it("tables changed meanwhile: the conflict asks and Save sends nothing while it does", async () => {
    await mountHook();
    await run(() => hook.keepLink("product:focus", false));
    linkStoreTemplateProducts.mockRejectedValueOnce(
      new ApiError(409, "store_links_stale"),
    );
    let saved = true;
    await run(async () => {
      saved = await hook.save();
    });
    expect(saved).toBe(false);
    expect(hook.conflict.open).toBe(true);
    // The draft stays as it was, unsaved, and no error beside the choice.
    expect(hook.dirty).toBe(true);
    expect(hook.error).toBeNull();
    await run(() => hook.save());
    expect(linkStoreTemplateProducts).toHaveBeenCalledOnce();
  });
});

describe("the Products tab", () => {
  it("shows the suggestions ticked, the linked products and one Save (en, de)", async () => {
    await mountTab();
    const habit = byRole("checkbox", /^Link “Habit” across stores/);
    expect(habit.getAttribute("aria-checked")).toBe("true");
    expect(accessibleDescription(habit)).toContain(
      "App Store Connect · Apple team",
    );
    expect(accessibleDescription(habit)).toContain(
      "Google Play · Play account",
    );
    expect(byRole("checkbox", /^Focus/).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(hasText("Link “Alone”")).toBe(false);
    expect(hasText("Links 1 product.")).toBe(true);
    expect(byRole("button", "Save links").getAttribute("aria-disabled")).toBe(
      null,
    );
    await mounted.pop()!.unmount();
    await mountTab({}, "de");
    expect(hasText("Verknüpft 1 Produkt.")).toBe(true);
    expect(byRole("button", "Verknüpfungen speichern")).toBeTruthy();
  });

  it("Save says why it waits when nothing is to send", async () => {
    await mountTab();
    await click(byRole("checkbox", /^Link “Habit” across stores/));
    const save = byRole("button", "Save links");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(save)).toContain(
      "Tick a suggestion or untick a linked product first.",
    );
  });

  it("leaves a one-app dashboard's links alone, with the way to the mapping table", async () => {
    await mountTab({ fixedApp: true });
    expect(hasText("This dashboard shows one app")).toBe(true);
    expect(allByRole("checkbox")).toEqual([]);
    expect(
      byRole("link", "Edit the mapping table in Data & measures").getAttribute(
        "href",
      ),
    ).toBe(`/workspaces/${W}/data`);
  });

  it("ticks no more suggestions than one link request takes", async () => {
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
    await mountTab({ products: many });
    expect(hasText("Links 100 products.")).toBe(true);
    expect(
      hasText(
        "101 suggestions: the first 100 are linked with this save, the others after.",
      ),
    ).toBe(true);
    expect(
      allByRole("checkbox").filter(
        (box) => box.getAttribute("aria-checked") === "true",
      ),
    ).toHaveLength(100);
  });

  it("shows the save conflict with Load theirs and Save mine anyway", async () => {
    await mountTab();
    linkStoreTemplateProducts.mockRejectedValueOnce(
      new ApiError(409, "store_links_stale"),
    );
    await click(byRole("button", "Save links"));
    expect(byRole("button", "Load theirs")).toBeTruthy();
    getStoreTemplateProducts.mockResolvedValue({
      ...products,
      tables: { products: "p3", mapping: "m3" },
    });
    linkStoreTemplateProducts.mockResolvedValueOnce(linkedHabit);
    await click(byRole("button", "Save mine anyway"));
    expect(linkStoreTemplateProducts).toHaveBeenCalledTimes(2);
    const [, , body] = linkStoreTemplateProducts.mock.calls[1]! as [
      string,
      string,
      ReturnType<typeof linkRequest>,
    ];
    expect(body.tables).toEqual({ products: "p3", mapping: "m3" });
    expect(body.link!.map((entry) => entry.name)).toEqual(["Habit"]);
    expect(hasText("Load theirs")).toBe(false);
    expect(byRole("checkbox", /^Habit/).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("one Banner: a save conflict outranks the page's note, which stays as a line", async () => {
    mounted.push(
      await mountI18n(
        createElement(InstalledPage, {
          workspaceId: W,
          install: {
            requestId: REQUEST,
            name: "My apps",
            status: "update",
            updateAction: "review",
            updateHref: "/update",
            dashboardHref: null,
          },
          note: "appsFollow",
          data: {
            tab: "products",
            read: { products, fixedApp: false, accounts },
          },
          canFixSources: true,
        }),
      ),
    );
    expect(
      document.querySelectorAll('[data-testid="install-note"]'),
    ).toHaveLength(1);
    linkStoreTemplateProducts.mockRejectedValueOnce(
      new ApiError(409, "store_links_stale"),
    );
    await click(byRole("button", "Save links"));
    expect(document.querySelectorAll('[data-slot="banner"]')).toHaveLength(1);
    expect(byRole("button", "Load theirs")).toBeTruthy();
    expect(
      document.querySelectorAll('[data-testid="install-note-line"]'),
    ).toHaveLength(1);
  });

  it("Save mine anyway sends nothing when someone linked the same apps meanwhile, and says so", async () => {
    await mountTab();
    linkStoreTemplateProducts.mockRejectedValueOnce(
      new ApiError(409, "store_links_stale"),
    );
    await click(byRole("button", "Save links"));
    // Someone linked Habit meanwhile.
    getStoreTemplateProducts.mockResolvedValue(linkedHabit);
    await click(byRole("button", "Save mine anyway"));
    expect(linkStoreTemplateProducts).toHaveBeenCalledOnce();
    expect(
      hasText("Someone changed Habit meanwhile, so nothing was saved."),
    ).toBe(true);
    expect(byRole("button", "Load theirs")).toBeTruthy();
  });

  it("an unticked linked product says what saving does to it", async () => {
    await mountTab();
    const focus = byRole("checkbox", /^Focus/);
    await click(focus);
    expect(accessibleDescription(byRole("checkbox", /^Focus/))).toContain(
      "Unlinked when you save: each app goes back to its own pricing and website.",
    );
    expect(hasText("Unlinks 1 product.")).toBe(true);
  });
});

describe("draftOnFresh: Save mine anyway against the products as they are now", () => {
  const habit = products.products.slice(1, 3).map((entry) => entry.apps[0]!);
  const link = { productId: "product:new", name: "Habit", apps: habit };

  it("sends the same change on the fresh tables while it still fits", () => {
    const fresh = { ...products, tables: { products: "p3", mapping: "m3" } };
    const checked = draftOnFresh(fresh, [link], [products.products[0]!]);
    expect(checked).toEqual({
      request: linkRequest(fresh, [link], [products.products[0]!]),
    });
  });

  it("names a link whose apps someone linked meanwhile, and an unlink of a product that changed", () => {
    expect(draftOnFresh(linkedHabit, [link], [])).toEqual({
      changed: ["Habit"],
    });
    const grown = {
      ...products,
      products: [
        {
          ...products.products[0]!,
          apps: [
            ...products.products[0]!.apps,
            { ...products.products[3]!.apps[0]! },
          ],
        },
        ...products.products.slice(1, 3),
      ],
    };
    expect(draftOnFresh(grown, [], [products.products[0]!])).toEqual({
      changed: ["Focus"],
    });
  });
});
