// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import type { DashboardItem } from "./dashboard-filters";
import { DashboardsGrid, type DashboardsGridProps } from "./dashboards-grid";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
}));

const duplicateDashboard = vi.fn();
const deleteDashboard = vi.fn();
const fetchDevices = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  fetchDevices: (...args: unknown[]) => fetchDevices(...args) as unknown,
  fetchDashboards: async () => ({ dashboards: [] }),
  duplicateDashboard: (...args: unknown[]) =>
    duplicateDashboard(...args) as unknown,
  deleteDashboard: (...args: unknown[]) => deleteDashboard(...args) as unknown,
}));

type Notice = {
  kind: string;
  title: string;
  action?: { label: string; onAction(): void };
};
const notices: Notice[] = [];
const updates: Notice[] = [];
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => (notice: Notice) => {
    notices.push(notice);
    return {
      update: (next: Notice) => updates.push(next),
      dismiss: () => {},
    };
  },
}));

const t = dashboardsEn.dashboardsPage;
const de = dashboardsDe.dashboardsPage;
const REASON =
  "You can view this workspace. An owner or admin can change your role.";
const WS = "w1";
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function item(
  n: number,
  name: string,
  overrides: Partial<DashboardItem> = {},
): DashboardItem {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    name,
    projectId: null,
    version: 1,
    tileCount: 1,
    slideCount: 2,
    widgetCount: 1,
    updatedAt: ago(n * 10),
    archivedAt: null,
    theme: { builtin: "netrics_dark", id: null, name: "netrics Dark" },
    accent: "#e5572f",
    primaryFormat: "16x9",
    screenCount: 0,
    preview: {
      background: "#07090c",
      surface: "#11141a",
      border: "#23272e",
      widgets: [{ type: "metric", x: 0, y: 0, w: 3, h: 2 }],
    },
    update: null,
    updateAction: null,
    updateHref: null,
    archivedAs: null,
    ...overrides,
  };
}

const lobby = item(1, "Lobby", { screenCount: 2 });
const sales = item(2, "Sales");
const brand = item(3, "Brand", { screenCount: 1 });
const ITEMS = [lobby, sales, brand];

const OWNER = { create: true, edit: true, remove: true, screens: true };
const VIEWER = { create: false, edit: false, remove: false, screens: false };

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  duplicateDashboard.mockReset();
  deleteDashboard.mockReset();
  fetchDevices.mockReset();
  notices.length = 0;
  updates.length = 0;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

let serve: (items: DashboardItem[]) => void = () => {};
/** The server page's part: the list it renders, which a refresh renews. */
function Page(props: DashboardsGridProps) {
  const [items, setItems] = useState(props.items);
  serve = setItems;
  return <DashboardsGrid {...props} items={items} />;
}

async function mount(
  options: Partial<DashboardsGridProps> & {
    query?: string;
    locale?: "en" | "de";
  } = {},
) {
  const { query = "", locale = "en", ...props } = options;
  window.history.replaceState(null, "", `/workspaces/${WS}/dashboards${query}`);
  ({ unmount } = await mountI18n(
    <Page
      workspaceId={WS}
      items={ITEMS}
      projectName={null}
      hiddenInArchived={0}
      can={OWNER}
      createReason={null}
      projects={{ active: 1, archived: 0 }}
      {...props}
    />,
    locale,
  ));
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });

const grid = () =>
  document.querySelector<HTMLElement>(`ul[aria-label="${t.list}"]`);
const cards = () => [
  ...(grid()?.querySelectorAll<HTMLElement>("article") ?? []),
];
const names = () =>
  cards().map((card) => card.querySelector("h3")!.textContent);
const cardOf = (name: string) =>
  cards().find((card) => card.querySelector("h3")!.textContent === name)!;
const linkOf = (name: string) => cardOf(name).querySelector("a")!;
const tile = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("button[aria-pressed]")].find(
    (button) => button.textContent?.startsWith(label),
  );
const header = () => document.querySelector<HTMLElement>("header")!;
const buttonNamed = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLElement>("button, a")].find(
    (element) =>
      element.textContent === name ||
      element.getAttribute("aria-label") === name,
  );
const describedBy = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
const emptyState = () =>
  document.querySelector<HTMLElement>('[data-slot="empty-state"]');

async function openMenu(name: string): Promise<string[]> {
  const card = cardOf(name);
  await act(async () => {
    card.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    card.dispatchEvent(new PointerEvent("pointerenter"));
  });
  const trigger = card.querySelector<HTMLElement>(
    `button[aria-label="${t.menuLabel.replace("{name}", name)}"]`,
  );
  if (!trigger) return [];
  await act(async () => {
    trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    trigger.click();
  });
  await settle();
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
    (entry) => entry.textContent ?? "",
  );
}

async function pick(label: string) {
  const entry = [
    ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ].find((candidate) => candidate.textContent === label)!;
  await act(async () => entry.click());
  await settle();
}

const question = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"]');

async function answer(label: string) {
  const button = [...question()!.querySelectorAll<HTMLElement>("button")].find(
    (candidate) => candidate.textContent === label,
  )!;
  await act(async () => button.click());
  await settle();
}

describe("DashboardsGrid", () => {
  it("shows the dashboards as cards, last changed first, under the tiles and the toolbar", async () => {
    await mount({ projectName: "Mobile apps" });
    expect(header().querySelector("h1")?.textContent).toBe("Dashboards");
    expect(header().textContent).toContain("3 dashboards in Mobile apps");
    expect(names()).toEqual(["Lobby", "Sales", "Brand"]);
    expect(linkOf("Lobby").getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards/${lobby.id}`,
    );
    expect(cardOf("Lobby").textContent).toContain("On 2 screens");
    expect(cardOf("Sales").textContent).toContain("Not shown");
    // The tiles count the whole list; Update and Archived only when some.
    expect(tile(t.tiles.all)?.getAttribute("aria-pressed")).toBe("true");
    expect(tile(t.tiles.all)?.textContent).toContain("3");
    expect(tile(t.tiles.onscreens)?.textContent).toContain("2");
    expect(tile(t.tiles.notshown)?.textContent).toContain("1");
    expect(tile(t.tiles.update)).toBeUndefined();
    expect(tile(t.tiles.archived)).toBeUndefined();
    expect(document.body.textContent).toContain("3 dashboards");
    // The projects line under the grid.
    const projects = buttonNamed(document, t.projects.summary)!;
    expect(projects.getAttribute("href")).toBe(
      `/workspaces/${WS}/settings/projects`,
    );
  });

  it("orders by name or screens from ?sort=, and filters by ?show= and ?q=", async () => {
    await mount({ query: "?sort=name" });
    expect(names()).toEqual(["Brand", "Lobby", "Sales"]);
    await unmount?.();
    await mount({ query: "?sort=screens&show=onscreens" });
    expect(names()).toEqual(["Lobby", "Brand"]);
    expect(document.body.textContent).toContain("2 of 3");
    await unmount?.();
    await mount({ query: "?q=sal" });
    expect(names()).toEqual(["Sales"]);
    // The tiles still count the whole list.
    expect(tile(t.tiles.all)?.textContent).toContain("3");
  });

  it("a tile filters and writes ?show= in place, replacing the history entry", async () => {
    await mount();
    const entries = window.history.length;
    await act(async () => tile(t.tiles.notshown)!.click());
    expect(window.history.length).toBe(entries);
    expect(window.location.search).toBe("?show=notshown");
    expect(names()).toEqual(["Sales"]);
    // The pressed tile again is All.
    await act(async () => tile(t.tiles.notshown)!.click());
    expect(window.location.search).toBe("");
    expect(window.history.length).toBe(entries);
  });

  it("calls an update under way, and an update's copy, Continue update (one rule with the Templates index)", async () => {
    const progress = item(4, "App portfolio", {
      update: "progress",
      updateAction: "continue",
      updateHref: "/u/4",
    });
    const copy = item(5, "Games copy", {
      update: "copy",
      updateAction: "continue",
      updateHref: "/u/5",
    });
    await mount({ items: [...ITEMS, progress, copy] });
    expect(tile(t.tiles.update)?.textContent).toContain("1");
    const items = await openMenu("App portfolio");
    expect(items).toContain(dashboardsEn.storeUpdate.actions.continue);
    expect(items).not.toContain(dashboardsEn.storeUpdate.actions.review);
    await unmount?.();
    await mount({ items: [...ITEMS, copy] });
    expect(await openMenu("Games copy")).toContain(
      dashboardsEn.storeUpdate.actions.continue,
    );
    // The copy of a closed update (named by lastUpdate) calls for nothing.
    await unmount?.();
    await mount({ items: [...ITEMS, { ...copy, updateAction: null }] });
    const closed = await openMenu("Games copy");
    expect(closed).not.toContain(dashboardsEn.storeUpdate.actions.continue);
    expect(closed).not.toContain(dashboardsEn.storeUpdate.actions.review);
  });

  it("shows Update available and Archived tiles while some exist; archived dashboards are muted, open read-only and switch back where an update names them", async () => {
    const update = item(4, "App portfolio", {
      update: "available",
      updateAction: "review",
      updateHref: "/u/4",
    });
    const original = item(5, "Games (archived 2026-12-14)", {
      archivedAt: ago(100),
      updateHref: "/u/5",
      archivedAs: "original",
    });
    const copy = item(6, "Games", {
      archivedAt: ago(200),
      updateHref: "/u/5",
      archivedAs: "copy",
    });
    const older = item(7, "Games (archived 2026-11-01)", {
      archivedAt: ago(300),
      archivedAs: "other",
    });
    await mount({ items: [...ITEMS, update, original, copy, older] });
    expect(tile(t.tiles.update)?.textContent).toContain("1");
    expect(tile(t.tiles.archived)?.textContent).toContain("3");
    expect(names()).not.toContain(original.name);
    const updateMenu = await openMenu("App portfolio");
    expect(updateMenu).toContain(dashboardsEn.storeUpdate.actions.review);
    expect(updateMenu).not.toContain(dashboardsEn.storeUpdate.actions.continue);
    await act(async () => tile(t.tiles.archived)!.click());
    expect(names()).toEqual([original.name, copy.name, older.name]);
    // Muted, with why: no link, the reason inside the card.
    const card = cardOf(original.name);
    expect(card.getAttribute("data-disabled")).toBe("true");
    expect(card.querySelector("a")).toBeNull();
    expect(card.textContent).toContain(dashboardsEn.storeUpdate.studioArchived);
    expect(cardOf(copy.name).textContent).toContain(
      dashboardsEn.storeUpdate.studioArchivedCopy,
    );
    expect(cardOf(older.name).textContent).toContain(t.card.archivedOther);
    expect(await openMenu(original.name)).toEqual([
      t.menu.open,
      t.menu.switchBack,
    ]);
    const entries = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    expect(entries[0]!.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards/${original.id}`,
    );
    expect(entries[1]!.getAttribute("href")).toBe("/u/5");
  });

  it("an archived dashboard no update names opens read-only only; a viewer's archived menu is Open alone", async () => {
    const original = item(5, "Games (archived 2026-12-14)", {
      archivedAt: ago(100),
      updateHref: "/u/5",
      archivedAs: "original",
    });
    const older = item(7, "Games (archived 2026-11-01)", {
      archivedAt: ago(300),
      archivedAs: "other",
    });
    await mount({
      items: [...ITEMS, original, older],
      query: "?show=archived",
    });
    expect(await openMenu(older.name)).toEqual([t.menu.open]);
    await unmount?.();
    await mount({
      items: [...ITEMS, original],
      can: VIEWER,
      createReason: REASON,
      query: "?show=archived",
    });
    expect(await openMenu(original.name)).toEqual([t.menu.open]);
  });

  it("says when the template installs could not be read, and still lists every dashboard", async () => {
    const archived = item(5, "Games (archived 2026-12-14)", {
      archivedAt: ago(100),
      archivedAs: "other",
    });
    await mount({ items: [...ITEMS, archived], installsFailed: true });
    const banner = document.querySelector<HTMLElement>(
      '[data-testid="installs-failed"]',
    );
    expect(banner?.textContent).toContain(t.installsFailed.title);
    expect(names()).toEqual(["Lobby", "Sales", "Brand"]);
    expect(tile(t.tiles.archived)?.textContent).toContain("1");
    await unmount?.();
    await mount();
    expect(
      document.querySelector('[data-testid="installs-failed"]'),
    ).toBeNull();
  });

  it("with only archived dashboards, All shows the real empty state and the Archived tile stays", async () => {
    const archived = item(5, "Games (archived 2026-12-14)", {
      archivedAt: ago(100),
      archivedAs: "other",
    });
    await mount({ items: [archived] });
    expect(emptyState()!.textContent).toContain(t.empty.title);
    expect(buttonNamed(emptyState()!, t.clearFilters)).toBeUndefined();
    expect(tile(t.tiles.archived)?.textContent).toContain("1");
    await act(async () => tile(t.tiles.archived)!.click());
    expect(names()).toEqual([archived.name]);
  });

  it("the header's menu leads to the Templates index (the two template pages are there)", async () => {
    await mount();
    const more = [
      ...header().querySelectorAll<HTMLElement>("button[aria-haspopup]"),
    ].find((button) => button.getAttribute("aria-label") === t.moreActions);
    expect(more).toBeDefined();
    await act(async () => {
      more!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      more!.click();
    });
    await settle();
    const entries = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    expect(
      entries.map((entry) => [entry.textContent, entry.getAttribute("href")]),
    ).toEqual([[t.browseTemplates, `/workspaces/${WS}/templates`]]);
  });

  it("?show=archived without archived dashboards and ?show=nope show All, and leave the URL in place", async () => {
    await mount({ query: "?show=archived" });
    expect(tile(t.tiles.all)?.getAttribute("aria-pressed")).toBe("true");
    expect(names()).toEqual(["Lobby", "Sales", "Brand"]);
    await settle();
    expect(window.location.search).toBe("");
    await unmount?.();
    const entries = window.history.length;
    await mount({ query: "?show=nope&sort=nope&q=lob" });
    expect(names()).toEqual(["Lobby"]);
    await settle();
    expect(window.location.search).toBe("?q=lob");
    expect(window.history.length).toBe(entries);
  });

  it("a menu holds Open in Studio, Show on screens, TV mode, Duplicate and Delete for an owner", async () => {
    await mount();
    expect(await openMenu("Lobby")).toEqual([
      t.menu.studio,
      t.menu.screens,
      t.menu.tv,
      t.menu.duplicate,
      t.menu.delete,
    ]);
    const entries = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    expect(entries[0]!.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards/${lobby.id}/studio`,
    );
    expect(entries[1]!.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards?onscreens=${lobby.id}`,
    );
    expect(entries[2]!.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards/${lobby.id}/tv`,
    );
  });

  it("Show on screens opens its flyout as URL state, the list's filter kept", async () => {
    fetchDevices.mockResolvedValue({ devices: [] });
    await mount({ query: "?q=lob" });
    await openMenu("Lobby");
    await pick(t.menu.screens);
    expect(window.location.search).toBe(`?q=lob&onscreens=${lobby.id}`);
    // As the router renders the new URL.
    await unmount?.();
    await mount({ query: `?q=lob&onscreens=${lobby.id}` });
    await settle();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.textContent).toContain(dashboardsEn.showOnScreens.title);
    expect(dialog.textContent).toContain(
      dashboardsEn.showOnScreens.description.replace("{name}", "Lobby"),
    );
    expect(fetchDevices).toHaveBeenCalledWith(WS);
  });

  it("?onscreens= of an unknown dashboard, or for a role that may not manage screens, opens nothing and drops it", async () => {
    fetchDevices.mockResolvedValue({ devices: [] });
    await mount({ query: "?onscreens=nope" });
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(notices.map((notice) => notice.title)).toContain(
      dashboardsEn.showOnScreens.notFound,
    );
    expect(window.location.search).toBe("");
    notices.length = 0;
    await unmount?.();
    await mount({ query: `?onscreens=${lobby.id}`, can: VIEWER });
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(fetchDevices).not.toHaveBeenCalled();
    expect(notices.map((notice) => notice.title)).toContain(
      dashboardsEn.showOnScreens.noAccess,
    );
    expect(window.location.search).toBe("");
  });

  it("without dashboards shows the empty state with New dashboard and Browse templates, and no tiles", async () => {
    await mount({ items: [] });
    const empty = emptyState()!;
    expect(empty.textContent).toContain(t.empty.title);
    expect(empty.textContent).toContain(t.empty.text);
    expect(buttonNamed(empty, t.newDashboard)?.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards?new=blank`,
    );
    expect(buttonNamed(empty, t.browseTemplates)?.getAttribute("href")).toBe(
      `/workspaces/${WS}/templates`,
    );
    expect(tile(t.tiles.all)).toBeUndefined();
    expect(grid()).toBeNull();
    expect(header().textContent).toContain("No dashboards yet");
  });

  it("an active project without dashboards names it; archived projects that hide some say so", async () => {
    await mount({ items: [], projectName: "Mobile apps" });
    expect(emptyState()!.textContent).toContain(
      "No dashboards in Mobile apps yet",
    );
    expect(emptyState()!.textContent).toContain(t.emptyProject.text);
    expect(buttonNamed(emptyState()!, t.newDashboard)).toBeDefined();
    await unmount?.();
    await mount({
      items: [],
      hiddenInArchived: 1,
      projects: { active: 0, archived: 1 },
    });
    expect(emptyState()!.textContent).toContain(
      "1 dashboard is in an archived project.",
    );
    expect(document.body.textContent).toContain(
      "Projects: none active · 1 archived.",
    );
  });

  it("a search that matches nothing offers Clear filters", async () => {
    await mount({ query: "?show=onscreens&q=zzz" });
    expect(names()).toEqual([]);
    const empty = emptyState()!;
    expect(empty.textContent).toContain(t.filteredTitle);
    await act(async () => buttonNamed(empty, t.clearFilters)!.click());
    expect(window.location.search).toBe("");
    expect(names()).toEqual(["Lobby", "Sales", "Brand"]);
  });

  it("a viewer sees New dashboard disabled with its reason, a menu without Duplicate and Delete, and a read-only empty state", async () => {
    await mount({ can: VIEWER, createReason: REASON });
    const button = buttonNamed(header(), t.newDashboard)!;
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(describedBy(button)).toContain(REASON);
    expect(await openMenu("Lobby")).toEqual([t.menu.tv]);
    await unmount?.();
    await mount({ can: VIEWER, createReason: REASON, items: [] });
    expect(emptyState()!.textContent).toContain(t.empty.readOnly);
    expect(buttonNamed(emptyState()!, t.newDashboard)).toBeUndefined();
    expect(buttonNamed(emptyState()!, t.browseTemplates)).toBeUndefined();
  });

  it("?new=blank opens the create flyout; ?new=nope and a viewer's ?new=blank open nothing and say why", async () => {
    await mount({ query: "?new=blank" });
    expect(
      document.querySelector<HTMLElement>('[role="dialog"]')?.textContent,
    ).toContain(t.newDashboard);
    await unmount?.();
    await mount({ query: "?new=nope" });
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(notices.map((notice) => notice.title)).toContain(t.newGone);
    expect(window.location.search).toBe("");
    notices.length = 0;
    await unmount?.();
    await mount({ query: "?new=blank", can: VIEWER, createReason: REASON });
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(notices.map((notice) => notice.title)).toContain(REASON);
  });

  it("Duplicate runs once, tells it with Open, and refreshes the list", async () => {
    let finish: (value: unknown) => void = () => {};
    duplicateDashboard.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await mount();
    await openMenu("Sales");
    await pick(t.menu.duplicate);
    // A second Duplicate while the first runs sends nothing.
    await openMenu("Sales");
    await pick(t.menu.duplicate);
    expect(duplicateDashboard).toHaveBeenCalledTimes(1);
    expect(duplicateDashboard).toHaveBeenCalledWith(WS, sales.id);
    expect(notices[0]).toMatchObject({
      kind: "progress",
      title: "Duplicating Sales…",
    });
    await act(async () => {
      finish({ dashboard: { ...sales, id: "copy-1", name: "Sales (copy)" } });
    });
    await settle();
    expect(updates[0]).toMatchObject({
      kind: "success",
      title: "Sales is duplicated.",
    });
    expect(updates[0]!.action?.label).toBe(t.open);
    updates[0]!.action!.onAction();
    expect(push).toHaveBeenCalledWith(`/workspaces/${WS}/dashboards/copy-1`);
    expect(refresh).toHaveBeenCalled();
  });

  it("Delete asks, naming how many screens will show nothing, then deletes once", async () => {
    deleteDashboard.mockResolvedValue(undefined);
    await mount();
    await openMenu("Lobby");
    await pick(t.menu.delete);
    expect(question()!.textContent).toContain("Delete “Lobby”?");
    expect(question()!.textContent).toContain(
      "The 2 screens that show it will show nothing.",
    );
    await answer(t.deleteConfirm);
    expect(deleteDashboard).toHaveBeenCalledTimes(1);
    expect(deleteDashboard).toHaveBeenCalledWith(WS, lobby.id);
    expect(notices.map((notice) => notice.title)).toContain("Deleting Lobby…");
    expect(updates.map((notice) => notice.title)).toContain(
      "Lobby is deleted.",
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("after a delete the focus goes to the next card, the previous for the last, New dashboard when none is left", async () => {
    deleteDashboard.mockResolvedValue(undefined);
    await mount();
    const remove = async (name: string, rest: DashboardItem[]) => {
      await openMenu(name);
      await pick(t.menu.delete);
      await answer(t.deleteConfirm);
      await act(async () => serve(rest));
      await settle();
    };
    await remove("Sales", [lobby, brand]);
    expect(document.activeElement).toBe(linkOf("Brand"));
    await remove("Brand", [lobby]);
    expect(document.activeElement).toBe(linkOf("Lobby"));
    await remove("Lobby", []);
    expect(document.activeElement?.textContent).toContain(t.newDashboard);
  });

  it("keeps the focus when the card is still there after the refresh", async () => {
    deleteDashboard.mockResolvedValue(undefined);
    await mount();
    await openMenu("Sales");
    await pick(t.menu.delete);
    await answer(t.deleteConfirm);
    // A refresh that does not have the delete yet: no move, and none later.
    await act(async () => serve([...ITEMS]));
    await settle();
    await act(async () => serve([lobby, brand]));
    await settle();
    expect(document.activeElement).not.toBe(linkOf("Brand"));
  });

  it("speaks German", async () => {
    await mount({ locale: "de", projectName: "Mobile Apps" });
    expect(header().textContent).toContain("3 Dashboards in Mobile Apps");
    expect(tile(de.tiles.onscreens)).toBeDefined();
    expect(cardOf("Lobby").textContent).toContain("Auf 2 Bildschirmen");
  });
});
