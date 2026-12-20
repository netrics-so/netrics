// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import type { InstallRow } from "./install-rows";
import { InstallsTable, type InstallsTableProps } from "./installs-table";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

const t = dashboardsEn.templatesPage;
const de = dashboardsDe.templatesPage;
const actions = dashboardsEn.storeUpdate.actions;
const W = "/workspaces/w1";

const ROWS: InstallRow[] = [
  {
    requestId: "r1",
    name: "Games",
    template: "stores",
    dashboards: 1,
    status: "update",
    href: `${W}/dashboards/stores?install=r1`,
    updateAction: "review",
    updateHref: `${W}/dashboards/stores/updates/r1`,
    dashboardHref: `${W}/dashboards/d1`,
  },
  {
    requestId: "r2",
    name: "Shop services",
    template: "developer",
    dashboards: 1,
    status: "upToDate",
    href: `${W}/dashboards/developer/products/r2`,
    updateAction: null,
    updateHref: null,
    dashboardHref: `${W}/dashboards/d2`,
  },
  {
    requestId: "r3",
    name: "Old apps",
    template: "stores",
    dashboards: 0,
    status: "problem",
    href: `${W}/dashboards/stores?install=r3`,
    updateAction: null,
    updateHref: null,
    dashboardHref: null,
  },
];

const EDITOR = { update: true, changeApps: true, products: true };
const VIEWER = { update: false, changeApps: false, products: false };

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => refresh.mockReset());
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function mount(
  props: Partial<InstallsTableProps> = {},
  locale: "en" | "de" = "en",
) {
  ({ unmount } = await mountI18n(
    <InstallsTable rows={ROWS} unread={[]} can={EDITOR} {...props} />,
    locale,
  ));
}

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

const table = () => document.querySelector("table");
const bodyRows = () => [
  ...(table()?.querySelectorAll<HTMLTableRowElement>("tbody tr") ?? []),
];
const linkOf = (tr: HTMLElement) =>
  tr.querySelector<HTMLAnchorElement>('a:not([aria-hidden="true"])')!;
const rowNamed = (name: string) =>
  bodyRows().find((tr) => linkOf(tr)?.textContent?.includes(name))!;

/** Opens a row's menu (it mounts on first use) and answers its items. */
async function openMenu(name: string): Promise<HTMLElement[]> {
  const tr = rowNamed(name);
  await act(async () => {
    tr.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    tr.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
  });
  const trigger = tr.querySelector<HTMLElement>(
    `button[aria-label="${t.menuLabel.replace("{name}", name)}"]`,
  )!;
  await act(async () => trigger.click());
  await settle();
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}
describe("InstallsTable", () => {
  it("lists the installs: the name as the row's link, the template, the dashboards and the status", async () => {
    await mount();
    expect(bodyRows()).toHaveLength(3);
    const games = rowNamed("Games");
    expect(linkOf(games).getAttribute("href")).toBe(ROWS[0]!.href);
    expect(games.textContent).toContain(dashboardsEn.storeTemplate.title);
    expect(games.textContent).toContain(t.status.update);
    const shop = rowNamed("Shop services");
    expect(linkOf(shop).getAttribute("href")).toBe(ROWS[1]!.href);
    expect(shop.textContent).toContain(dashboardsEn.developerTemplate.title);
    expect(shop.textContent).toContain(t.status.upToDate);
    expect(rowNamed("Old apps").textContent).toContain(t.status.problem);
    expect(document.body.textContent).not.toContain(t.empty);
  });

  it("says in one line that nothing is installed, without a table", async () => {
    await mount({ rows: [] });
    expect(table()).toBeNull();
    expect(document.body.textContent).toContain(t.empty);
  });

  it("offers Review update, Change apps and Open dashboard for an App Portfolio with an update", async () => {
    await mount();
    const items = await openMenu("Games");
    expect(items.map((item) => item.textContent)).toEqual([
      actions.review,
      t.menu.changeApps,
      t.menu.openDashboard,
    ]);
    expect(items[0]!.getAttribute("href")).toBe(ROWS[0]!.updateHref);
    expect(items[1]!.getAttribute("href")).toBe(ROWS[0]!.href);
    expect(items[2]!.getAttribute("href")).toBe(ROWS[0]!.dashboardHref);
  });

  it("offers Products and Open dashboard for a Developer Portfolio; a problem row has nothing to offer", async () => {
    await mount();
    const developer = await openMenu("Shop services");
    expect(developer.map((item) => item.textContent)).toEqual([
      t.menu.products,
      t.menu.openDashboard,
    ]);
    expect(developer[0]!.getAttribute("href")).toBe(ROWS[1]!.href);
    // Problem: no update, no Change apps (as the update page), no
    // dashboard: no menu button at all.
    expect(
      rowNamed("Old apps").querySelector(
        `button[aria-label="${t.menuLabel.replace("{name}", "Old apps")}"]`,
      ),
    ).toBeNull();
  });

  it("calls an update under way Continue update and offers no Change apps then, as the update page", async () => {
    const progress: InstallRow = {
      ...ROWS[0]!,
      status: "progress",
      updateAction: "continue",
    };
    await mount({ rows: [progress] });
    const items = await openMenu("Games");
    expect(items.map((item) => item.textContent)).toEqual([
      actions.continue,
      t.menu.openDashboard,
    ]);
  });

  it("names the one install that needs the person in one Banner, its action named with the install, and counts only those", async () => {
    await mount();
    const banners = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-testid="install-attention"]',
      ),
    ];
    expect(banners).toHaveLength(1);
    expect(banners[0]!.textContent).toContain(
      t.attention.update.replace("{name}", "Games"),
    );
    const action = banners[0]!.querySelector("a")!;
    expect(action.textContent).toBe(actions.review);
    expect(action.getAttribute("aria-label")).toBe("Review update: Games");
    expect(action.getAttribute("href")).toBe(ROWS[0]!.updateHref);
    // Three installed; only the update needs the person (not the problem).
    expect(document.body.textContent).toContain("3 installed · 1 needs you");
  });

  it("with three installs that need the person, ONE Banner counts them and links each to its own update", async () => {
    const three: InstallRow[] = [
      ROWS[0]!,
      {
        ...ROWS[0]!,
        requestId: "r4",
        name: "Store apps",
        status: "progress",
        updateAction: "continue",
        updateHref: `${W}/dashboards/stores/updates/r4`,
      },
      {
        ...ROWS[1]!,
        requestId: "r5",
        name: "Shop services",
        status: "update",
        updateAction: "review",
        updateHref: `${W}/dashboards/developer/updates/r5`,
      },
    ];
    await mount({ rows: three });
    const banners = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-testid="install-attention"]',
      ),
    ];
    expect(banners).toHaveLength(1);
    expect(banners[0]!.textContent).toContain(
      "3 templates have an update for you",
    );
    const links = [...banners[0]!.querySelectorAll("a")];
    expect(
      links.map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Review update: Games", `${W}/dashboards/stores/updates/r1`],
      ["Continue update: Store apps", `${W}/dashboards/stores/updates/r4`],
      ["Review update: Shop services", `${W}/dashboards/developer/updates/r5`],
    ]);
    expect(document.body.textContent).toContain("3 installed · 3 need you");
  });

  it("shows a viewer no update action and no count of what needs them", async () => {
    await mount({ can: VIEWER });
    expect(
      document.querySelector('[data-testid="install-attention"]'),
    ).toBeNull();
    expect(document.body.textContent).toContain("3 installed");
    expect(document.body.textContent).not.toContain("needs you");
  });

  it("gives a viewer only Open dashboard: no Review update, no Change apps", async () => {
    await mount({ can: VIEWER });
    const items = await openMenu("Games");
    expect(items.map((item) => item.textContent)).toEqual([
      t.menu.openDashboard,
    ]);
    // A row with nothing the viewer may open has no menu button.
    expect(
      rowNamed("Old apps").querySelector(
        `button[aria-label="${t.menuLabel.replace("{name}", "Old apps")}"]`,
      ),
    ).toBeNull();
  });

  it("names each list that could not be read, with Try again, instead of the empty line", async () => {
    await mount({ rows: [], unread: ["stores", "developer"] });
    const text = document.body.textContent ?? "";
    expect(text).toContain(t.unread.stores);
    expect(text).toContain(t.unread.developer);
    expect(text).not.toContain(t.empty);
    const retry = [...document.querySelectorAll("button")].filter(
      (button) => button.textContent === t.retry,
    );
    expect(retry).toHaveLength(2);
    await act(async () => retry[0]!.click());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the readable list's rows beside the banner of the other", async () => {
    await mount({ rows: [ROWS[0]!], unread: ["developer"] });
    expect(bodyRows()).toHaveLength(1);
    expect(document.body.textContent).toContain(t.unread.developer);
    expect(document.body.textContent).not.toContain(t.unread.stores);
    // A count of the readable list alone would be partial: none is shown.
    expect(document.body.textContent).not.toContain("1 installed");
  });

  it("speaks German", async () => {
    await mount({}, "de");
    expect(rowNamed("Games").textContent).toContain(de.status.update);
  });
});
