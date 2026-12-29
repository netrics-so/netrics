// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import type { InstallRow } from "./install-rows";
import { TemplatesBanner } from "./templates-banner";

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
];

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => refresh.mockReset());
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function mount(
  props: Partial<Parameters<typeof TemplatesBanner>[0]> = {},
  locale: "en" | "de" = "en",
) {
  ({ unmount } = await mountI18n(
    <TemplatesBanner
      rows={ROWS}
      can={{ update: true }}
      unread={[]}
      sourcesUnread={false}
      {...props}
    />,
    locale,
  ));
}
const banners = () => [
  ...document.querySelectorAll<HTMLElement>('[data-slot="banner"]'),
];

describe("TemplatesBanner", () => {
  it("names the one install that needs the person in one Banner, its action named with the install", async () => {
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
  });

  it("a viewer: no attention Banner (nothing it may do)", async () => {
    await mount({ can: { update: false } });
    expect(banners()).toHaveLength(0);
  });

  it("what could not be read, in one info Banner with one Try again (German too)", async () => {
    await mount({ rows: [], unread: ["developer"], sourcesUnread: true });
    expect(banners()).toHaveLength(1);
    expect(banners()[0]!.textContent).toContain(
      "Your sources and the installed Developer portfolios could not be loaded.",
    );
    const retry = [...banners()[0]!.querySelectorAll("button")];
    expect(retry.map((button) => button.textContent)).toEqual([t.retry]);
    await act(async () => retry[0]!.click());
    expect(refresh).toHaveBeenCalledTimes(1);
    await unmount?.();
    await mount({ rows: [], unread: ["stores"] }, "de");
    expect(banners()[0]!.textContent).toContain(de.unread.title);
    expect(banners()[0]!.textContent).toContain(
      "Die installierten App-Portfolios konnten nicht geladen werden.",
    );
  });

  it("nothing to say: no Banner", async () => {
    await mount({ rows: [ROWS[1]!] });
    expect(banners()).toHaveLength(0);
  });
});
