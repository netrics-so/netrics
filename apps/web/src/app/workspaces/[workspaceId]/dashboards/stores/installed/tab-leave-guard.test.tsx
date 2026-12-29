// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import { AppsTab } from "./apps-tab";
import { IdentityTab } from "./identity-tab";
import { ProductsTab } from "./products-tab";

/*
 * Each tab of an installed App Portfolio keeps its leave guard while a
 * save is on its way, with its own question (as the products page asks
 * while its change runs): leaving does not pretend the work is unsaved,
 * and staying keeps the tab, which then says how the save ended.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/w",
}));
const asks = vi.fn();
vi.mock("@/lib/leave-guard", async (original) => ({
  ...(await original<typeof import("@/lib/leave-guard")>()),
  useLeaveGuard: (dirty: boolean, message: string) => {
    asks(dirty, message);
    return null;
  },
}));
let scope: Record<string, unknown> = {};
let links: Record<string, unknown> = {};
let identity: Record<string, unknown> = {};
vi.mock("./use-install-scope", () => ({ useInstallScope: () => scope }));
vi.mock("./use-product-links", async (original) => ({
  ...(await original<typeof import("./use-product-links")>()),
  useProductLinks: () => links,
}));
vi.mock("./use-product-identity", () => ({
  useProductIdentity: () => identity,
}));

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  asks.mockClear();
});

const PRODUCTS = {
  requestId: "r1",
  products: [],
  tables: { products: "t", links: "t" },
  slides: {},
  websites: [],
} as never;

const forms = (saving: boolean, error: string | null) => {
  scope = {
    step: "edit",
    plan: null,
    options: { connections: [] },
    selected: [],
    chosen: [],
    mode: "portfolio",
    scope: "",
    apps: [],
    scopeApp: null,
    problem: null,
    problemField: null,
    reviewable: true,
    refreshing: false,
    refreshFailed: false,
    refreshed: false,
    planning: false,
    dirty: true,
    saving,
    error,
  };
  links = {
    conflict: { pending: null, banner: null, open: false },
    dirty: true,
    saving,
    error,
    keepLink: () => {},
    keeps: () => true,
    linked: [],
    linking: 1,
    unlinking: 0,
    overflow: null,
    suggestions: [],
    toggleSuggestion: () => {},
    save: async () => false,
  };
  identity = {
    dirty: true,
    saving,
    error,
    pending: null,
    rows: [],
    products: { products: [], websites: [] },
    websites: [],
    iconsMissing: 0,
    choiceOf: () => ({ pricing: "auto", website: "" }),
    choose: () => {},
    loadIcon: () => {},
    retryIcons: () => {},
    suggestionFor: () => null,
    websiteKnown: () => true,
    save: async () => false,
  };
};

const TABS = {
  apps: () => (
    <AppsTab
      workspaceId="w1"
      requestId="r1"
      scope={{ connections: [], appScope: null } as never}
      options={{ connections: [] }}
      locked={null}
      note={null}
      canFixSources
    />
  ),
  products: () => (
    <ProductsTab
      workspaceId="w1"
      requestId="r1"
      products={PRODUCTS}
      accounts={{}}
      fixedApp={false}
    />
  ),
  identity: () => (
    <IdentityTab workspaceId="w1" requestId="r1" products={PRODUCTS} />
  ),
};

describe.each(Object.keys(TABS) as (keyof typeof TABS)[])(
  "the %s tab while its save is on its way",
  (tab) => {
    it("asks before leaving, in its own words (en and de)", async () => {
      forms(true, null);
      view = await mountI18n(TABS[tab]());
      expect(asks).toHaveBeenLastCalledWith(
        true,
        dashboardsEn.installedPortfolio.leaveSaving,
      );
      await view.unmount();
      view = await mountI18n(TABS[tab](), "de");
      expect(asks).toHaveBeenLastCalledWith(
        true,
        dashboardsDe.installedPortfolio.leaveSaving,
      );
    });

    it("stayed: a failed save is said on the tab, the unsaved question back", async () => {
      forms(false, "Not saved: the server refused it.");
      view = await mountI18n(TABS[tab]());
      expect(asks).toHaveBeenLastCalledWith(
        true,
        dashboardsEn.installedPortfolio.unsaved,
      );
      const alert = [...document.querySelectorAll('[role="alert"]')].find(
        (element) =>
          element.textContent?.includes("Not saved: the server refused it."),
      );
      expect(alert).toBeTruthy();
    });
  },
);
