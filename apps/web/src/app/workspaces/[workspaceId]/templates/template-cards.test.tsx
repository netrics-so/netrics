// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  appPortfolioHref,
  developerPortfolioHref,
  newDashboardHref,
} from "@/lib/build-links";
import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsEn } from "@/messages/dashboards/en";

import { TemplateCards, type TemplateCardsProps } from "./template-cards";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

const t = dashboardsEn.templatesPage;
const source = (
  connectorId: string,
  name = connectorId,
  setupPending = false,
) => ({
  connectorId,
  name,
  setupPending,
});
const ALL = { stores: true, developer: true, create: true };
const NONE = { stores: false, developer: false, create: false };

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => refresh.mockReset());
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function mount(props: Partial<TemplateCardsProps> = {}) {
  ({ unmount } = await mountI18n(
    <TemplateCards
      workspaceId="w1"
      sources={[source("app-store-connect"), source("railway")]}
      can={ALL}
      reason={t.roleCannot}
      installed={{ stores: 0, developer: 0 }}
      {...props}
    />,
  ));
}

const titles = {
  stores: dashboardsEn.storeTemplate.title,
  developer: dashboardsEn.developerTemplate.title,
  overview: t.cards.overview.title,
  brand: t.cards.brand.title,
  blank: t.cards.blank.title,
};
/** A card: the link (or the disabled role="link") whose name starts with its title. */
const card = (title: string) =>
  [...document.querySelectorAll<HTMLElement>('a, [role="link"]')].find(
    (element) => element.textContent?.startsWith(title),
  )!;

describe("TemplateCards", () => {
  it("links each template where it starts", async () => {
    await mount();
    const list = document.querySelector(`ul[aria-label="${t.start.label}"]`)!;
    expect(list.querySelectorAll(":scope > li")).toHaveLength(5);
    expect(card(titles.stores).getAttribute("href")).toBe(
      appPortfolioHref("w1"),
    );
    expect(card(titles.developer).getAttribute("href")).toBe(
      developerPortfolioHref("w1"),
    );
    expect(card(titles.overview).getAttribute("href")).toBe(
      newDashboardHref("w1", "overview"),
    );
    expect(card(titles.brand).getAttribute("href")).toBe(
      newDashboardHref("w1", "brand"),
    );
    expect(card(titles.blank).getAttribute("href")).toBe(
      newDashboardHref("w1", "blank"),
    );
    // What each reads, in its line; met, so no warning.
    expect(card(titles.stores).textContent).toContain(
      t.cards.stores.description,
    );
    expect(document.querySelector('[data-tone="warning"]')).toBeNull();
  });

  it("says what a template still needs, and still leads to the template (its first step offers Add source)", async () => {
    await mount({ sources: [source("railway")] });
    const stores = card(titles.stores);
    expect(stores.textContent).toContain(t.cards.needsSource);
    expect(stores.textContent).toContain(t.cards.stores.connectFirst);
    expect(stores.getAttribute("href")).toBe(appPortfolioHref("w1"));
    // Railway is a developer source, and any source starts an Overview.
    expect(card(titles.developer).textContent).toContain(
      t.cards.developer.description,
    );
    expect(card(titles.overview).getAttribute("href")).toBe(
      newDashboardHref("w1", "overview"),
    );
  });

  it("without any source, every template but Blank says so and leads to itself", async () => {
    await mount({ sources: [] });
    for (const [title, href] of [
      [titles.stores, appPortfolioHref("w1")],
      [titles.developer, developerPortfolioHref("w1")],
      [titles.overview, newDashboardHref("w1", "overview")],
      [titles.brand, newDashboardHref("w1", "brand")],
    ] as const) {
      expect(card(title).getAttribute("href")).toBe(href);
      expect(card(title).textContent).toContain(t.cards.needsSource);
    }
    expect(card(titles.blank).textContent).not.toContain(t.cards.needsSource);
  });

  it("a source whose setup is unfinished does not count: finish setting it up first", async () => {
    await mount({
      sources: [source("google-play", "Play console", true), source("railway")],
    });
    const stores = card(titles.stores);
    expect(stores.textContent).toContain(t.cards.setupPending);
    expect(stores.textContent).toContain(
      t.cards.finishSetup.replace("{source}", "Play console"),
    );
    expect(stores.getAttribute("href")).toBe(appPortfolioHref("w1"));
    // A set-up source of its kind is enough.
    await unmount?.();
    await mount({
      sources: [
        source("google-play", "Play console", true),
        source("app-store-connect"),
      ],
    });
    expect(card(titles.stores).textContent).not.toContain(t.cards.setupPending);
  });

  it("says how often each portfolio is installed", async () => {
    await mount({ installed: { stores: 2, developer: 0 } });
    expect(card(titles.stores).textContent).toContain("2 installed");
    expect(card(titles.developer).textContent).not.toContain("installed");
  });

  it("gives no count for a portfolio whose list could not be read", async () => {
    await mount({ installed: { stores: 2, developer: null } });
    expect(card(titles.stores).textContent).toContain("2 installed");
    expect(card(titles.developer).textContent).not.toContain("installed");
  });

  it("shows every template when the sources could not be read, says so and tries again", async () => {
    await mount({ sources: null });
    expect(card(titles.stores).getAttribute("href")).toBe(
      appPortfolioHref("w1"),
    );
    expect(document.body.textContent).toContain(t.sourcesUnread.title);
    const retry = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === t.retry,
    )!;
    await act(async () => retry.click());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a role that may not install sees the templates disabled with the reason", async () => {
    await mount({ can: NONE });
    for (const title of Object.values(titles)) {
      const element = card(title);
      expect(element.getAttribute("aria-disabled")).toBe("true");
      expect(element.hasAttribute("href")).toBe(false);
      expect(element.textContent).toContain(t.roleCannot);
    }
  });
});
