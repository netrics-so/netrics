// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";
import { studioEn } from "@/messages/studio/en";
import { workspaceEn } from "@/messages/workspace/en";

import { DashboardHeader, type DashboardHeaderProps } from "./dashboard-header";

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace, refresh }),
}));

const deleteDashboard = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  fetchDevices: async () => ({ devices: [] }),
  fetchDashboards: async () => ({ dashboards: [] }),
  duplicateDashboard: vi.fn(),
  deleteDashboard: (...args: unknown[]) => deleteDashboard(...args) as unknown,
}));

vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => () => ({ update: () => {}, dismiss: () => {} }),
}));

const list = dashboardsEn.dashboardsPage;
const card = list.card;
const WS = "w1";
const ID = "00000000-0000-4000-8000-000000000001";
const OWNER = { edit: true, manageScreens: true, create: true, remove: true };
const VIEWER = {
  edit: false,
  manageScreens: false,
  create: false,
  remove: false,
};

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  refresh.mockReset();
  deleteDashboard.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

async function mount(
  props: Partial<DashboardHeaderProps> & { locale?: "en" | "de" } = {},
) {
  const { locale = "en", ...rest } = props;
  window.history.replaceState(null, "", `/workspaces/${WS}/dashboards/${ID}`);
  ({ unmount } = await mountI18n(
    <DashboardHeader
      workspaceId={WS}
      dashboard={{ id: ID, name: "Lobby", archived: false }}
      screenCount={2}
      can={OWNER}
      changeAppsHref={null}
      {...rest}
    />,
    locale,
  ));
}

const header = () =>
  document.querySelector<HTMLElement>("header") ?? document.body;
const named = (selector: string, name: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter(
    (element) => element.textContent?.trim() === name,
  );
/** The text of the element(s) an aria-describedby names. */
const description = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

describe("DashboardHeader (plan Task 16)", () => {
  it("DashboardHeader: one h1; the actions are links or buttons, never a button inside a link", async () => {
    await mount();
    const h1 = document.querySelectorAll("h1");
    expect(h1).toHaveLength(1);
    expect(h1[0]!.textContent).toBe("Lobby");
    // The breadcrumb leads back to the list.
    const crumb = document.querySelector<HTMLAnchorElement>("nav a[href]")!;
    expect(crumb.getAttribute("href")).toBe(`/workspaces/${WS}/dashboards`);
    expect(crumb.textContent).toBe(studioEn.dashboard.breadcrumb);
    // No nesting of interactive elements.
    expect(document.querySelectorAll("a button, button a")).toHaveLength(0);
    // Open in Studio, Show on screens and TV mode are links.
    const studio = named(`header a`, list.menu.studio);
    expect(studio.length).toBeGreaterThan(0);
    expect(studio[0]!.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards/${ID}/studio`,
    );
    expect(named("header a", list.menu.tv)[0]!.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards/${ID}/tv`,
    );
    expect(named("header a", list.menu.screens)[0]!.getAttribute("href")).toBe(
      `/workspaces/${WS}/dashboards/${ID}?onscreens=1`,
    );
    expect(header().textContent).toContain("On 2 screens");
  });

  it("says Not shown for a dashboard on no screen", async () => {
    await mount({ screenCount: 0 });
    expect(header().textContent).toContain(card.notShown);
  });

  it("no screen chip without devices:view", async () => {
    await mount({ screenCount: null, can: VIEWER });
    expect(header().textContent).not.toContain(card.notShown);
    expect(header().textContent).not.toMatch(/On \d+ screens?/);
  });

  it("a viewer sees Open in Studio and Show on screens disabled with their reasons", async () => {
    await mount({ screenCount: null, can: VIEWER });
    const studio = named("header button", list.menu.studio)[0]!;
    expect(studio.getAttribute("aria-disabled")).toBe("true");
    expect(description(studio)).toContain(
      workspaceEn.workspace.viewerHint.text,
    );
    const screens = named("header button", list.menu.screens)[0]!;
    expect(screens.getAttribute("aria-disabled")).toBe("true");
    expect(description(screens)).toContain(dashboardsEn.showOnScreens.noAccess);
    // TV mode stays a link for every role.
    expect(named("header a", list.menu.tv)).toHaveLength(1);
  });

  it("an archived dashboard says Archived and is read-only, with the reason", async () => {
    await mount({
      dashboard: { id: ID, name: "Lobby (archived)", archived: true },
      screenCount: 0,
    });
    expect(header().textContent).toContain(card.archived);
    expect(header().textContent).not.toContain(card.notShown);
    const studio = named("header button", list.menu.studio)[0]!;
    expect(studio.getAttribute("aria-disabled")).toBe("true");
    expect(description(studio)).toContain(card.archivedOther);
  });

  it("Delete asks, counting the screens, and leaves for the list by replace", async () => {
    deleteDashboard.mockResolvedValue(undefined);
    await mount();
    // The overflow menu at every size holds Duplicate and Delete.
    const more = document.querySelector<HTMLButtonElement>(
      `header button[aria-label="${list.moreActions}"]`,
    )!;
    await act(async () => {
      more.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(
      (item) => item.textContent,
    );
    expect(items).toEqual([list.menu.duplicate, list.menu.delete]);
    await act(async () => {
      named('[role="menuitem"]', list.menu.delete)[0]!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const dialog = document.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain("The 2 screens that show it");
    await act(async () => {
      named('[role="alertdialog"] button', list.deleteConfirm)[0]!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(deleteDashboard).toHaveBeenCalledWith(WS, ID);
    expect(replace).toHaveBeenCalledWith(`/workspaces/${WS}/dashboards`);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("an archived dashboard a screen still shows says both", async () => {
    await mount({
      dashboard: { id: ID, name: "Lobby (archived)", archived: true },
      screenCount: 1,
    });
    expect(header().textContent).toContain(card.archived);
    expect(header().textContent).toContain("On 1 screen");
  });

  it("screens that could not be read: no chip, and Delete asks without a count", async () => {
    deleteDashboard.mockResolvedValue(undefined);
    await mount({ screenCount: null });
    expect(header().textContent).not.toContain(card.notShown);
    expect(header().textContent).not.toMatch(/On \d+ screens?/);
    const more = document.querySelector<HTMLButtonElement>(
      `header button[aria-label="${list.moreActions}"]`,
    )!;
    await act(async () => {
      more.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await act(async () => {
      named('[role="menuitem"]', list.menu.delete)[0]!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const dialog = document.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain(list.deleteScreensUnknown);
    expect(dialog.textContent).not.toContain(list.deleteNotShown);
  });

  it("offers Change apps for a store-template dashboard", async () => {
    await mount({ changeAppsHref: `/workspaces/${WS}/dashboards/stores?x=1` });
    const more = document.querySelector<HTMLButtonElement>(
      `header button[aria-label="${list.moreActions}"]`,
    )!;
    await act(async () => {
      more.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(
      named('[role="menuitem"]', dashboardsEn.storeUpdate.changeApps),
    ).toHaveLength(1);
  });

  it("speaks German", async () => {
    await mount({ locale: "de", screenCount: 1 });
    expect(
      named("header a", dashboardsDe.dashboardsPage.menu.studio),
    ).not.toHaveLength(0);
    expect(header().textContent).toContain("Auf 1 Bildschirm");
  });
});
