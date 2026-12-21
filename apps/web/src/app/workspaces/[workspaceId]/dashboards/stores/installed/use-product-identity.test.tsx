// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreTemplateProducts } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { suggestedWebsite } from "@/lib/product-links";
import { click } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { IdentityTab } from "./identity-tab";
import { InstalledPage } from "./installed-page";
import {
  useProductIdentity,
  type ProductIdentity,
} from "./use-product-identity";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const saveStoreTemplateProducts = vi.fn();
const retryStoreTemplateIcons = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  saveStoreTemplateProducts: (...args: unknown[]) =>
    saveStoreTemplateProducts(...args) as unknown,
  retryStoreTemplateIcons: (...args: unknown[]) =>
    retryStoreTemplateIcons(...args) as unknown,
}));

const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-0000000000f1";
const APPLE = "00000000-0000-4000-8000-0000000000a1";
const PLAY = "00000000-0000-4000-8000-0000000000a2";
const VERCEL = "00000000-0000-4000-8000-0000000000a3";
const products: StoreTemplateProducts = {
  requestId: REQUEST,
  products: [
    {
      productId: APPLE + ":1001",
      name: "Focus",
      apps: [
        {
          connectionId: APPLE,
          appId: "1001",
          name: "Focus",
          connectorId: "app-store-connect",
        },
      ],
      icon: {
        id: "focus",
        name: "Focus icon",
        contentType: "image/png",
        bytes: 1,
        width: 1,
        height: 1,
        url: "/v1/workspaces/w/images/focus",
        createdAt: "2026-01-01T00:00:00.000Z",
      } as StoreTemplateProducts["products"][number]["icon"],
      iconSource: { connectionId: APPLE, resourceId: "1001" },
      pricing: "auto",
      hadProceeds: true,
      paid: true,
      notEditable: null,
      website: {
        connectionId: VERCEL,
        projectId: "prj_focus",
        name: "focus.app",
      },
    },
    {
      productId: PLAY + ":com.timer",
      name: "Timer",
      apps: [
        {
          connectionId: PLAY,
          appId: "com.timer",
          name: "Timer",
          connectorId: "google-play",
        },
      ],
      icon: null,
      iconSource: { connectionId: PLAY, resourceId: "com.timer" },
      pricing: "auto",
      hadProceeds: false,
      paid: false,
      notEditable: null,
      website: null,
    },
  ],
  websites: [
    {
      connectionId: VERCEL,
      name: "Websites",
      projects: [
        { id: "prj_focus", name: "focus.app" },
        { id: "prj_timer", name: "timer.example" },
      ],
    },
  ],
  tables: { products: null, mapping: null },
  domains: {},
  slides: {},
};
const [focus, timer] = products.products as [
  StoreTemplateProducts["products"][number],
  StoreTemplateProducts["products"][number],
];

let hook: ProductIdentity;
function Probe(props: Parameters<typeof useProductIdentity>[0]) {
  hook = useProductIdentity(props);
  return null;
}
const mounted: { unmount(): Promise<void> }[] = [];
async function mountHook(value: StoreTemplateProducts = products) {
  mounted.push(
    await mountI18n(
      createElement(Probe, {
        workspaceId: W,
        requestId: REQUEST,
        products: value,
      }),
    ),
  );
}
async function mountTab(
  value: StoreTemplateProducts = products,
  locale: "en" | "de" = "en",
) {
  mounted.push(
    await mountI18n(
      createElement(IdentityTab, {
        workspaceId: W,
        requestId: REQUEST,
        products: value,
      }),
      locale,
    ),
  );
}
const run = (action: () => unknown) =>
  act(async () => {
    await action();
  });
/** The shown value of each Select and Combobox, row by row. */
const shown = () => allByRole("combobox").map((box) => box.textContent ?? "");

beforeEach(() => {
  saveStoreTemplateProducts.mockReset();
  retryStoreTemplateIcons.mockReset();
});
afterEach(async () => {
  while (mounted.length) await mounted.pop()!.unmount();
});

describe("useProductIdentity (#708)", () => {
  it("starts from each product's own choice, clean; a choice back to its own is no change", async () => {
    await mountHook();
    expect(hook.choiceOf(focus)).toEqual({
      pricing: "auto",
      website: `${VERCEL}|prj_focus`,
    });
    expect(hook.dirty).toBe(false);
    await run(() => hook.choose(timer, { pricing: "paid" }));
    expect(hook.dirty).toBe(true);
    await run(() => hook.choose(timer, { pricing: "auto" }));
    expect(hook.dirty).toBe(false);
  });

  it("orders the rows by name, then by store, whatever order the API gives", async () => {
    await mountHook({
      ...products,
      products: [
        timer,
        {
          ...focus,
          productId: "z",
          apps: [{ ...focus.apps[0]!, connectorId: "google-play" }],
        },
        focus,
      ],
    });
    expect(
      hook.rows.map((row) => [row.name, row.apps[0]!.connectorId]),
    ).toEqual([
      ["Focus", "app-store-connect"],
      ["Focus", "google-play"],
      ["Timer", "google-play"],
    ]);
  });

  it("keeps product ids that are object property names apart", async () => {
    // Valid ids in the editable Products table: no inherited property.
    const odd = ["constructor", "__proto__", "toString"].map((productId) => ({
      ...timer,
      productId,
    }));
    await mountHook({ ...products, products: odd });
    for (const entry of odd)
      expect(hook.choiceOf(entry)).toEqual({ pricing: "auto", website: "" });
    await run(() => hook.choose(odd[1]!, { pricing: "free" }));
    expect(hook.choiceOf(odd[0]!).pricing).toBe("auto");
    expect(hook.choiceOf(odd[1]!).pricing).toBe("free");
  });

  it("saves only the changed products, once, and is clean on the answer", async () => {
    await mountHook();
    await run(() => hook.choose(focus, { pricing: "paid" }));
    await run(() => hook.choose(timer, { website: `${VERCEL}|prj_timer` }));
    let release!: (value: unknown) => void;
    saveStoreTemplateProducts.mockReturnValue(
      new Promise((resolve) => (release = resolve)),
    );
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await run(() => {
      first = hook.save();
      second = hook.save();
    });
    expect(saveStoreTemplateProducts).toHaveBeenCalledOnce();
    expect(saveStoreTemplateProducts.mock.calls[0]![2]).toEqual({
      products: [
        {
          productId: focus.productId,
          pricing: "paid",
          website: { connectionId: VERCEL, projectId: "prj_focus" },
        },
        {
          productId: timer.productId,
          pricing: "auto",
          website: { connectionId: VERCEL, projectId: "prj_timer" },
        },
      ],
    });
    const answer = {
      ...products,
      products: [
        { ...focus, pricing: "paid" as const },
        {
          ...timer,
          website: {
            connectionId: VERCEL,
            projectId: "prj_timer",
            name: "timer.example",
          },
        },
      ],
    };
    await run(() => release(answer));
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(hook.dirty).toBe(false);
    expect(hook.products).toBe(answer);
  });

  it("keeps every choice when saving fails, and says why", async () => {
    await mountHook();
    await run(() => hook.choose(timer, { pricing: "free" }));
    saveStoreTemplateProducts.mockRejectedValue(
      new ApiError(400, "store_website_invalid"),
    );
    await run(() => hook.save());
    expect(hook.error).toBeTruthy();
    expect(hook.dirty).toBe(true);
    expect(hook.choiceOf(timer).pricing).toBe("free");
  });

  it("suggests the one project named like the app, domain ending aside (#783)", () => {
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

  it("offers a website named like a product without one", async () => {
    await mountHook();
    expect(hook.suggestionFor(timer)?.name).toBe("timer.example");
    // One with a website has no suggestion.
    expect(hook.suggestionFor(focus)).toBeNull();
  });
});

describe("the Identity tab", () => {
  it("shows each app's icon, automatic paid or free and website", async () => {
    await mountTab();
    expect(byRole("table", "App identity")).toBeTruthy();
    const icons = [...document.querySelectorAll("img")].map((img) =>
      img.getAttribute("src"),
    );
    expect(icons).toEqual(["/v1/workspaces/w/images/focus"]);
    // Only the app without an icon offers to get one.
    expect(allByRole("button", "Use app icon")).toHaveLength(1);
    expect(shown()).toEqual([
      "Automatic (now paid: proceeds in the last 90 days)",
      "focus.app",
      "Automatic (now free: no proceeds in the last 90 days)",
      "No website",
    ]);
    expect(hasText("Connect Vercel Web Analytics first")).toBe(false);
    // The project named like Timer, one press away.
    expect(byRole("button", "Use timer.example for Timer")).toBeTruthy();
    const save = byRole("button", "Save app identity");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(save)).toContain(
      "Change an app’s pricing or website first.",
    );
    await click(byRole("button", "Use timer.example for Timer"));
    expect(shown()[3]).toBe("timer.example");
    expect(
      byRole("button", "Save app identity").getAttribute("aria-disabled"),
    ).toBeNull();
  });

  it("says how many app icons could not be loaded, with a retry (#740)", async () => {
    const missing = (count: number) => ({
      ...products,
      products: [
        focus,
        ...Array.from({ length: count }, (_, n) => ({
          ...timer,
          productId: `${PLAY}:com.timer${n}`,
        })),
        // No app to fetch an icon from: nothing to retry.
        { ...timer, productId: "none", iconSource: null },
      ],
    });
    await mountTab(missing(2));
    expect(hasText("2 app icons could not be loaded.")).toBe(true);
    expect(allByRole("button", "Retry")).toHaveLength(1);
    retryStoreTemplateIcons.mockResolvedValue(missing(0));
    await click(byRole("button", "Retry"));
    expect(retryStoreTemplateIcons).toHaveBeenCalledWith(W, REQUEST);
    expect(hasText("could not be loaded")).toBe(false);
    await mounted.pop()!.unmount();
    await mountTab(missing(1));
    expect(hasText("1 app icon could not be loaded.")).toBe(true);
    await mounted.pop()!.unmount();
    await mountTab(missing(2), "de");
    expect(hasText("2 App-Icons konnten nicht geladen werden.")).toBe(true);
  });

  it("speaks German and points to Vercel when no website can be linked", async () => {
    await mountTab(
      {
        ...products,
        products: [{ ...timer, pricing: "paid" }],
        websites: [],
      },
      "de",
    );
    expect(byRole("table", "App-Identität")).toBeTruthy();
    expect(shown()).toEqual(["Kostenpflichtig"]);
    // Why a website is worth it, and where to add one.
    expect(
      hasText(
        "Um Besucher pro App zu zeigen, verbinde zuerst Vercel Web Analytics.",
      ),
    ).toBe(true);
    expect(
      byRole("link", "Vercel Web Analytics verbinden").getAttribute("href"),
    ).toBe(`/workspaces/${W}/sources`);
  });

  it("shows a product whose id cannot have settings as not editable", async () => {
    await mountTab(
      {
        ...products,
        products: [
          {
            ...timer,
            productId: "x".repeat(600),
            notEditable: "store_product_id_too_long",
          },
        ],
      },
      "de",
    );
    const boxes = allByRole("combobox");
    expect(boxes).toHaveLength(2);
    for (const box of boxes)
      expect(
        box.hasAttribute("disabled") ||
          box.getAttribute("aria-disabled") === "true" ||
          box.hasAttribute("data-disabled"),
      ).toBe(true);
    expect(hasText("Produkt-ID ist zu lang")).toBe(true);
  });
});

describe("an installed App Portfolio's page", () => {
  const install = {
    requestId: REQUEST,
    name: "My apps",
    status: "update" as const,
    updateAction: "review" as const,
    updateHref: `/workspaces/${W}/dashboards/stores/updates/${REQUEST}`,
    dashboardHref: `/workspaces/${W}/dashboards/d1`,
  };

  it("explains an identity that cannot be read under the tabs, at heading level 2", async () => {
    mounted.push(
      await mountI18n(
        createElement(InstalledPage, {
          workspaceId: W,
          install,
          note: null,
          data: {
            tab: "identity",
            read: { error: { status: 413, code: "data_source_row_limit" } },
          },
          canFixSources: true,
        }),
      ),
    );
    expect(byRole("heading", "My apps").tagName).toBe("H1");
    expect(allByRole("heading").filter((h) => h.tagName === "H1")).toHaveLength(
      1,
    );
    const state = byRole("heading", "The app identity could not be loaded.");
    expect(state.tagName).toBe("H2");
    expect(hasText("row limit")).toBe(true);
    expect(byRole("button", "Try again")).toBeTruthy();
    // The tabs are there, Identity the current one.
    expect(
      byRole("link", "Identity").getAttribute("aria-current"),
    ).toBeTruthy();
    expect(byRole("link", "Apps").getAttribute("href")).toBe(
      `/workspaces/${W}/dashboards/stores?install=${REQUEST}`,
    );
    // The header's action follows the install's update (in the header
    // and its pinned bar).
    for (const link of allByRole("link", "Review update"))
      expect(link.getAttribute("href")).toBe(install.updateHref);
    expect(hasText("Update available")).toBe(true);
    expect(allByRole("combobox")).toEqual([]);
  });

  it("shows the Apps tab's lock on the Apps tab only", async () => {
    const page = (data: Parameters<typeof InstalledPage>[0]["data"]) =>
      createElement(InstalledPage, {
        workspaceId: W,
        install: { ...install, status: "progress", updateAction: "continue" },
        note: "unpublished",
        data,
        canFixSources: true,
      });
    const lock =
      "This dashboard’s update has drafts that are not published yet.";
    mounted.push(
      await mountI18n(page({ tab: "identity", read: { products } })),
    );
    expect(hasText(lock)).toBe(false);
    expect(byRole("table", "App identity")).toBeTruthy();
    expect(allByRole("link", "Continue update").length).toBeGreaterThan(0);
    await mounted.pop()!.unmount();
    mounted.push(
      await mountI18n(
        page({
          tab: "apps",
          read: {
            scope: { requestId: REQUEST, connections: [APPLE], appScope: null },
            options: {
              connections: [
                {
                  id: APPLE,
                  name: "Apple team",
                  connectorId: "app-store-connect",
                  setupPending: false,
                  apps: [],
                },
              ],
            },
          },
        }),
      ),
    );
    expect(hasText(lock)).toBe(true);
    expect(
      document.querySelectorAll('[data-testid="install-note"]'),
    ).toHaveLength(1);
  });

  it("an install that cannot change: the page's note above the tabs, each tab held with its way on, no Try again", async () => {
    for (const tab of ["apps", "products", "identity"] as const) {
      mounted.push(
        await mountI18n(
          createElement(InstalledPage, {
            workspaceId: W,
            install: {
              ...install,
              status: "problem",
              updateAction: null,
              updateHref: null,
            },
            note: "unavailable",
            data: { tab, read: { held: true } } as Parameters<
              typeof InstalledPage
            >[0]["data"],
            canFixSources: true,
          }),
        ),
      );
      const note = document.querySelector('[data-testid="install-note"]')!;
      const tabs = byRole("navigation", "Parts of this App portfolio");
      expect(
        note.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(hasText("This App portfolio can’t be changed here")).toBe(true);
      expect(queryByRole("button", "Try again")).toBeNull();
      expect(byRole("link", "Install App portfolio").getAttribute("href")).toBe(
        `/workspaces/${W}/dashboards/stores`,
      );
      await mounted.pop()!.unmount();
    }
  });

  it("a read the server refuses for no baseline is held, not an error with a retry", async () => {
    mounted.push(
      await mountI18n(
        createElement(InstalledPage, {
          workspaceId: W,
          install,
          note: null,
          data: {
            tab: "products",
            read: {
              error: {
                status: 409,
                code: "store_template_baseline_unavailable",
              },
            },
          },
          canFixSources: true,
        }),
      ),
    );
    expect(hasText("Its product links can’t be changed")).toBe(true);
    expect(queryByRole("button", "Try again")).toBeNull();
  });

  it("puts each control's name over it where the rows stack, and a suggestion after the control it fills", async () => {
    await mountTab();
    const timerRow = allByRole("row").find((row) =>
      row.textContent?.includes("Timer"),
    )!;
    const website = byRole("combobox", "Website for Timer", timerRow);
    const use = byRole("button", "Use timer.example for Timer", timerRow);
    expect(
      website.compareDocumentPosition(use) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The stacked rows' label is the column's name, beside the control.
    const cell = website.closest("td")!;
    expect(cell.textContent).toContain("Website");
  });
});
