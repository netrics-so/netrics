// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DeveloperProducts } from "@netrics/contracts";

import { mountI18n, settled } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import {
  ProductsList,
  rowWords,
  type ProductsPermissions,
} from "./products-table";
import { webTranslator } from "@/lib/i18n/catalogs";

const changeDeveloperProducts = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  changeDeveloperProducts: (...args: unknown[]) =>
    changeDeveloperProducts(...args) as unknown,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

const p = dashboardsEn.developerProducts;
const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-000000000002";
const SHOP = "00000000-0000-4000-8000-0000000000b1";
const BLOG = "00000000-0000-4000-8000-0000000000b2";
const TABLE = "00000000-0000-4000-8000-0000000000c1";
const read: DeveloperProducts = {
  requestId: REQUEST,
  name: "Developer portfolio",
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
        {
          id: "rw-blog",
          name: "blog",
          domains: [],
          projectId: null,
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
  projects: [
    { id: SHOP, name: "Shop", archived: false },
    { id: BLOG, name: "Blog", archived: false },
  ],
  slides: { [SHOP]: "project-0000000000000000" },
  memberships: { [SHOP]: "b".repeat(64) },
  tables: { projects: TABLE, links: TABLE },
};

const OWNER: ProductsPermissions = {
  change: true,
  changeReason: null,
  rename: true,
  renameReason: null,
  createProject: true,
  swap: true,
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function mount(
  products: DeveloperProducts = read,
  can: ProductsPermissions = OWNER,
  options: {
    query?: string;
    locale?: "en" | "de";
    storeInstalls?: { requestId: string; name: string }[];
  } = {},
) {
  window.history.replaceState(
    null,
    "",
    `/workspaces/${W}/dashboards/developer/products/${REQUEST}${options.query ?? ""}`,
  );
  ({ unmount } = await mountI18n(
    <ProductsList
      workspaceId={W}
      install={{ requestId: REQUEST, name: "Developer portfolio" }}
      initial={products}
      storeInstalls={options.storeInstalls ?? []}
      can={can}
    />,
    options.locale ?? "en",
  ));
}

const table = () => document.querySelector("table")!;
const rows = () => [...table().querySelectorAll("tbody tr")];
const button = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (candidate) => candidate.textContent === text,
  );

/** Opens the row menu labelled `label`; answers its items. */
async function openMenu(label: string) {
  const trigger = table().querySelector<HTMLElement>(`[aria-label="${label}"]`);
  expect(trigger).not.toBeNull();
  await act(async () => {
    trigger!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    trigger!.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

describe("ProductsList", () => {
  it("lists each product with the resource of each source and its menu", async () => {
    await mount();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelector("h1")?.textContent).toBe(
      "Developer portfolio",
    );
    expect(document.body.textContent).toContain(
      "1 product, each with its own slide",
    );
    // The way back to Templates.
    expect(
      document.querySelector(`a[href="/workspaces/${W}/templates"]`)
        ?.textContent,
    ).toBe(p.templates);
    // A source's header: its connector, the source's name on one quiet
    // line under it (never three lines of a long name).
    const headers = [...table().querySelectorAll("thead th")].map((cell) => [
      cell.querySelector('[data-slot="data-table-header-label"]')?.textContent,
      cell.querySelector('[data-slot="data-table-header-description"]')
        ?.textContent ?? null,
    ]);
    expect(headers).toEqual(
      expect.arrayContaining([
        [p.product, null],
        ["Railway", "Railway team"],
        ["Vercel", "Sites"],
      ]),
    );
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.textContent).toContain("Shop");
    expect(rows()[0]!.textContent).toContain("shop-api");
    expect(rows()[0]!.textContent).toContain("shop-web");
    // The row opens its Change flyout, as Goals and Screens rows do.
    expect(
      rows()[0]!
        .querySelector('a:not([aria-hidden="true"])')
        ?.getAttribute("href"),
    ).toBe(
      `/workspaces/${W}/dashboards/developer/products/${REQUEST}?product=${SHOP}`,
    );
    const items = await openMenu("Actions for Shop");
    expect(items.map((item) => item.textContent)).toEqual([
      p.change,
      p.rename,
      p.unlink,
    ]);
    expect(
      items.every((item) => item.getAttribute("aria-disabled") !== "true"),
    ).toBe(true);
  });

  it("speaks German", async () => {
    await mount(read, OWNER, { locale: "de" });
    const d = dashboardsDe.developerProducts;
    expect(button(d.add)).toBeDefined();
    expect(
      table().querySelector(`[aria-label="Aktionen für Shop"]`),
    ).not.toBeNull();
    expect(document.body.textContent).toContain(
      "1 Produkt, jedes mit eigener Folie",
    );
  });

  it("without a product: the empty state with Add product", async () => {
    await mount({
      ...read,
      sources: read.sources.map((source) => ({
        ...source,
        resources: source.resources.map((resource) => ({
          ...resource,
          projectId: null,
        })),
      })),
    });
    expect(document.body.textContent).toContain(p.emptyTitle);
    expect(document.body.textContent).toContain("No products yet");
    const adds = [...document.querySelectorAll<HTMLElement>("button")].filter(
      (candidate) => candidate.textContent === p.add,
    );
    // The header's (and its pinned bar's) and the empty state's.
    expect(adds.length).toBeGreaterThanOrEqual(2);
    expect(adds.some((add) => add.closest('[data-slot="empty-state"]'))).toBe(
      true,
    );
  });

  it("an archived project still with a slide: only Unlink, the others say why (en, de)", async () => {
    const archived = {
      ...read,
      projects: [{ id: SHOP, name: "Shop", archived: true }],
    };
    await mount(archived);
    expect(rows()[0]!.textContent).toContain(p.archived);
    const items = await openMenu("Actions for Shop");
    expect(items.map((item) => item.getAttribute("aria-disabled"))).toEqual([
      "true",
      "true",
      null,
    ]);
    expect(document.body.textContent).toContain(p.archivedReason);
    await unmount!();
    unmount = null;
    await mount(archived, OWNER, { locale: "de" });
    expect(rows()[0]!.textContent).toContain(
      dashboardsDe.developerProducts.archived,
    );
  });

  it("a role that may not change products: Add product and the row's actions disabled with the reason", async () => {
    const reason = "Only editors, admins and owners change products.";
    await mount(read, {
      ...OWNER,
      change: false,
      changeReason: reason,
      rename: false,
      renameReason: p.cannotRename,
    });
    // The header's Add product (the first of its copies).
    const add = button(p.add)!;
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain(reason);
    const items = await openMenu("Actions for Shop");
    expect(items.map((item) => item.getAttribute("aria-disabled"))).toEqual([
      "true",
      "true",
      "true",
    ]);
    expect(document.body.textContent).toContain(p.cannotRename);
    // ?product=new opens nothing for it.
    await unmount!();
    unmount = null;
    await mount(
      read,
      { ...OWNER, change: false, changeReason: reason },
      {
        query: "?product=new",
      },
    );
    expect(document.querySelector('[data-testid="product-flyout"]')).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("Unlink is not sent when the question is cancelled", async () => {
    await mount();
    const items = await openMenu("Actions for Shop");
    await act(async () => {
      items[2]!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const dialog = document.querySelector(
      '[role="alertdialog"], [role="dialog"]',
    )!;
    expect(dialog.textContent).toContain(
      p.unlinkTitle.replace("{name}", "Shop"),
    );
    await act(async () => {
      button("Cancel")!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(changeDeveloperProducts).not.toHaveBeenCalled();
    expect(rows()[0]!.textContent).toContain("Shop");
  });

  it("while a change runs, leaving asks (a link, a reload); once it is done, not", async () => {
    let finish: (value: DeveloperProducts) => void = () => {};
    changeDeveloperProducts.mockReturnValue(
      new Promise<DeveloperProducts>((resolve) => (finish = resolve)),
    );
    await mount();
    const elsewhere = document.createElement("a");
    elsewhere.href = "/elsewhere";
    document.body.append(elsewhere);
    const leaving = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leaving()).toBe(false);

    const items = await openMenu("Actions for Shop");
    await act(async () => items[2]!.click());
    expect(await settled()).toBe(true);
    await act(async () => {
      button(p.unlinkConfirm)!.click();
    });
    expect(await settled()).toBe(true);
    expect(changeDeveloperProducts).toHaveBeenCalledTimes(1);
    expect(leaving()).toBe(true);
    await act(async () => {
      elsewhere.click();
    });
    expect(await settled()).toBe(true);
    expect(
      document.querySelector('[role="alertdialog"]')?.textContent,
    ).toContain(p.leaveRunning);
    await act(async () => {
      button("Stay")!.click();
    });
    expect(await settled()).toBe(true);

    await act(async () => {
      finish({ ...read, projects: read.projects.slice(1) });
    });
    expect(await settled()).toBe(true);
    expect(leaving()).toBe(false);
  });

  it("?product=new opens the add flyout without crypto.randomUUID (a plain-HTTP origin, #879)", async () => {
    // An insecure context has getRandomValues, but no randomUUID or subtle.
    const { getRandomValues } = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: getRandomValues.bind(globalThis.crypto),
    });
    await mount(read, OWNER, { query: "?product=new" });
    const flyout = document.querySelector('[data-testid="product-flyout"]')!;
    expect(flyout.textContent).toContain(p.flyout.addTitle);
    expect(flyout.textContent).toContain("Railway · Railway team");
    // Blog is free: "A project of this workspace" is offered too.
    expect(flyout.textContent).toContain(p.flyout.projectExisting);
  });

  it("?product=<unknown> opens nothing and drops the parameter", async () => {
    await mount(read, OWNER, { query: "?product=nope" });
    expect(document.querySelector('[data-testid="product-flyout"]')).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("?rename=<projectId> opens the rename flyout with the name", async () => {
    await mount(read, OWNER, { query: `?rename=${SHOP}` });
    const flyout = document.querySelector('[data-testid="rename-flyout"]')!;
    expect(flyout.textContent).toContain("Rename Shop");
    expect(flyout.querySelector("input")?.value).toBe("Shop");
  });

  it("an archived product's row opens its flyout read-only, with Close only", async () => {
    await mount(
      { ...read, projects: [{ id: SHOP, name: "Shop", archived: true }] },
      OWNER,
      { query: `?product=${SHOP}` },
    );
    const flyout = document.querySelector('[data-testid="product-flyout"]')!;
    expect(flyout.textContent).toContain(
      p.flyout.editTitle.replace("{name}", "Shop"),
    );
    expect(flyout.textContent).toContain(p.archivedReason);
    const labels = [...flyout.querySelectorAll("button")].map(
      (candidate) => candidate.textContent,
    );
    expect(labels).toContain("Close");
    expect(labels).not.toContain(p.flyout.saveChanges);
  });

  it("the Unlink question names the App Portfolio product it dissolves, when it does", async () => {
    const apple = "00000000-0000-4000-8000-0000000000a9";
    await mount(
      {
        ...read,
        sources: [
          ...read.sources,
          {
            connectionId: apple,
            name: "Apple team",
            connectorId: "app-store-connect",
            resources: [
              {
                id: "1001",
                name: "Shop",
                domains: [],
                projectId: SHOP,
                via: "link",
              },
            ],
          },
        ],
      },
      OWNER,
      { storeInstalls: [{ requestId: "r2", name: "App portfolio" }] },
    );
    const items = await openMenu("Actions for Shop");
    await act(async () => {
      items[2]!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(document.body.textContent).toContain(p.unlinkStores);
    await act(async () => {
      button("Cancel")!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(changeDeveloperProducts).not.toHaveBeenCalled();
  });
});

describe("rowWords", () => {
  const t = webTranslator("en", "developerProducts.lastChange");
  it("an update refused with version_conflict says so, with its way forward", () => {
    expect(
      rowWords(
        {
          key: "k",
          install: "Developer portfolio",
          template: "developer",
          requestId: REQUEST,
          store: null,
          update: { kind: "review", reason: "version_conflict" },
          finish: null,
        },
        false,
        t,
      ),
    ).toEqual({ state: "needsYou", lines: [p.lastChange.conflict] });
  });
});
