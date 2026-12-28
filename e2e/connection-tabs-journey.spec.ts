import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { NOTICE_MS } from "../apps/web/src/lib/notify/notice-queue.ts";
import { fill, type Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { becomeViewer } from "./support/viewer.ts";
import { createModel } from "./support/api.ts";
import { shortcutReady } from "./support/shortcuts.ts";
import { OAUTH_ACCOUNT_EMAIL, seedDataWorkspace } from "./visual/data-seed.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * A source's page (spec "Detail page", plan Task 13): a header that
 * stays, one problem banner under it, and four tabs that are links
 * (`?tab=`), so a tab can be linked, reloaded and reached with Back
 * (Review Focus 4). Old `#anchor` links open the anchor's tab; a viewer
 * sees no data values and no forms (Review Focus 3); a long name never
 * pushes the header's actions out, and at 320 px only the tabs scroll
 * sideways (Review Focus 1).
 */

const text = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectionPage as typeof sourcesEn.sources.connectionPage;
const connections = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn)
    .connections as typeof workspaceEn.connections;

type Tab = "overview" | "datasets" | "sync" | "settings";

function frame(page: Page, locale: Locale) {
  const t = text(locale);
  const header = page.locator('[data-slot="page-header"]');
  const nav = page.getByRole("navigation", { name: t.tabsLabel });
  return {
    header,
    title: page.getByRole("heading", { level: 1 }),
    nav,
    tab: (tab: Tab) => nav.getByRole("link", { name: t.tabs[tab] }),
    current: nav.locator('[aria-current="page"]'),
    syncNow: header.getByRole("button", {
      name: connections(locale).actions.syncNow,
    }),
    more: header.getByRole("button", { name: t.moreActions }),
    banners: page
      .getByTestId("content")
      .locator('[data-slot="banner"]:visible'),
  };
}

/**
 * Watches the page from now on: resolves to whether its <h1> (the
 * header's title) was ever gone, as it would be while loading.tsx's
 * whole-page skeleton shows.
 */
async function watchHeader(page: Page): Promise<() => Promise<boolean>> {
  await page.evaluate(() => {
    const w = window as unknown as { headerLost: boolean };
    w.headerLost = false;
    new MutationObserver(() => {
      if (!document.querySelector("h1")) w.headerLost = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { headerLost: boolean }).headerLost,
    );
}

test("each tab is a link, changes ?tab=, survives reload, and Back returns to the previous tab", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  await expect(f.title).toHaveText(seed.names.healthy);
  await expect(f.current).toHaveText(t.tabs.overview);
  await expect(f.tab("overview")).toHaveAttribute("href", base);
  await expect(f.tab("sync")).toHaveAttribute("href", `${base}?tab=sync`);

  await f.tab("sync").click();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await expect(f.current).toHaveText(t.tabs.sync);
  await expect(page.locator("#sync-interval")).toBeVisible();

  await page.reload();
  await expect(f.current).toHaveText(t.tabs.sync);
  await expect(page.locator("#sync-interval")).toBeVisible();

  await f.tab("settings").click();
  await expect(page).toHaveURL(`${base}?tab=settings`);
  await expect(f.current).toHaveText(t.tabs.settings);

  await page.goBack();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await expect(f.current).toHaveText(t.tabs.sync);
  await page.goBack();
  await expect(page).toHaveURL(base);
  await expect(f.current).toHaveText(t.tabs.overview);
  await page.goForward();
  await expect(f.current).toHaveText(t.tabs.sync);
});

test("?tab=nope shows Overview", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  for (const query of ["?tab=nope", "?tab=Sync", "?tab=sync&tab=settings"]) {
    await gotoReady(page, `${base}${query}`);
    const f = frame(page, locale);
    await expect(f.current).toHaveText(t.tabs.overview);
    await expect(page.getByRole("group", { name: t.tilesLabel })).toBeVisible();
  }
});

test("a tab change keeps the header, with the tab busy, until the next tab is ready", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  let slow = true;
  await page.route("**/*", async (route) => {
    if (slow && route.request().headers()["rsc"])
      await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const lost = await watchHeader(page);
  await f.tab("sync").click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: fill(t.tabLoading, { tab: t.tabs.sync }) }),
  ).toBeVisible();
  // The frame and the old tab stay; no whole-page skeleton.
  await expect(f.title).toHaveText(seed.names.healthy);
  await expect(page.getByRole("group", { name: t.tilesLabel })).toBeVisible();
  await expect(page.getByText(t.loading)).toHaveCount(0);
  await expect(page.locator("#sync-interval")).toBeVisible();
  await expect(f.title).toHaveText(seed.names.healthy);

  // A link in the page to another tab (Overview's All runs) keeps the
  // frame too.
  slow = false;
  await f.tab("overview").click();
  await expect(f.current).toHaveText(t.tabs.overview);
  slow = true;
  await page.getByRole("link", { name: t.runs.allRuns }).click();
  await expect(f.title).toHaveText(seed.names.healthy);
  await expect(page.getByText(t.loading)).toHaveCount(0);
  await expect(page.locator("#sync-interval")).toBeVisible();
  await expect(f.current).toHaveText(t.tabs.sync);
  expect(await lost()).toBe(false);
  slow = false;
});

test("…#sync-interval opens the Sync tab at the interval setting; …#replace-key opens Settings", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale, connected: true });
  const healthy = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await page.goto(`${healthy}#sync-interval`);
  await expect(page).toHaveURL(`${healthy}?tab=sync#sync-interval`);
  const f = frame(page, locale);
  await expect(f.current).toHaveText(t.tabs.sync);
  await expect(page.locator("#sync-interval")).toBeInViewport();

  // Back does not return to the old anchor's URL.
  const store = `/workspaces/${seed.workspaceId}/connections/${seed.connected!.ids.outage}`;
  await page.goto(`${store}#replace-key`);
  await expect(page).toHaveURL(`${store}?tab=settings#replace-key`);
  await expect(f.current).toHaveText(t.tabs.settings);
  await expect(page.locator("#replace-key")).toBeInViewport();

  // An Overview anchor from another tab goes back to Overview.
  await page.goto(`${healthy}?tab=sync#freshness`);
  await expect(page).toHaveURL(`${healthy}#freshness`);
  await expect(f.current).toHaveText(t.tabs.overview);
});

test("Settings: a store's key card opens its form in a flyout; a typed key asks before it is dropped", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const k = connections(locale).keyPanel;
  const seed = await seedDataWorkspace(page, { locale, connected: true });
  const store = `/workspaces/${seed.workspaceId}/connections/${seed.connected!.ids.outage}?tab=settings`;
  await gotoReady(page, `${store}#replace-key`, page.locator("#replace-key"));
  const card = page.getByRole("region", {
    name: k.title.replace("{name}", "App Store Connect"),
  });
  // Arriving by the anchor puts the focus on the card's heading.
  await expect(card.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(card.locator('[data-slot="status-chip"]')).toBeVisible();
  await expect(card.locator("form")).toHaveCount(0);

  const opener = card.getByRole("button", { name: k.replace });
  await opener.focus();
  await page.keyboard.press("Enter");
  const flyout = page.getByRole("dialog", { name: k.replace });
  await expect(flyout).toBeVisible();
  await page.locator("#key-keyId").fill("NEWKEY0002");

  // Escape with a typed key asks; keeping it keeps the key.
  await page.keyboard.press("Escape");
  const question = page.getByRole("alertdialog", { name: k.discardTitle });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: k.keepEditing }).click();
  await expect(page.locator("#key-keyId")).toHaveValue("NEWKEY0002");
  await expect(question).toHaveCount(0);
  await expect(page.locator("#key-keyId")).toBeFocused();

  await page.keyboard.press("Escape");
  await question.getByRole("button", { name: k.discard }).click();
  await expect(flyout).toHaveCount(0);
  await expect(opener).toBeFocused();
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoHorizontalOverflow(page);
});

test("an old anchor keeps the URL's result: the notice is told, and the switch never drops the header", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const pending = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.pending}`;
  // From the first paint on: was the header's <h1> ever gone once shown?
  await page.addInitScript(() => {
    const w = window as unknown as {
      headerShown: boolean;
      headerLost: boolean;
    };
    w.headerShown = false;
    w.headerLost = false;
    new MutationObserver(() => {
      const h1 = document.querySelector("h1");
      if (h1) w.headerShown = true;
      else if (w.headerShown) w.headerLost = true;
    }).observe(document, { childList: true, subtree: true });
  });
  // Every RSC request of the switch takes a moment.
  await page.route("**/*", async (route) => {
    if (route.request().headers()["rsc"])
      await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto(`${pending}?oauth=reauthorized#finish-setup`);
  // Told once (the notice), then the anchor's tab without the result.
  const reconnected = (
    locale === "de" ? sourcesDe : sourcesEn
  ).sources.connectedList.notices.reauthorized.replace("{name}", "Google");
  await expect(page.getByText(reconnected).first()).toBeVisible();
  await expect(page).toHaveURL(`${pending}?tab=settings#finish-setup`);
  await expect(frame(page, locale).current).toHaveText(t.tabs.settings);
  expect(
    await page.evaluate(
      () => (window as unknown as { headerLost: boolean }).headerLost,
    ),
  ).toBe(false);
});

test("a failing source shows one banner with its fix button and no second alert", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = connections(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  await expect(f.banners).toHaveCount(1);
  await expect(f.banners).toContainText(c.detail.pausedCredentials);
  await expect(page.getByTestId("content").getByRole("alert")).toHaveCount(0);
  const fix = f.banners.getByRole("link", { name: t.problems.fixToken });
  await expect(fix).toHaveAttribute("href", `${base}?tab=settings#sign-in`);
  await fix.click();
  await expect(page).toHaveURL(`${base}?tab=settings#sign-in`);
  await expect(f.current).toHaveText(t.tabs.settings);
  await expect(page.locator("#sign-in")).toBeInViewport();
  // The refused token's field is open there; the card holds no alert of
  // its own (the banner says it).
  await expect(
    page
      .getByRole("region", { name: t.settings.signInTitle })
      .getByRole("textbox"),
  ).toBeVisible();
  await expect(page.getByTestId("content").getByRole("alert")).toHaveCount(0);
  // The same banner on every tab, still only one.
  await expect(f.banners).toHaveCount(1);

  // A setup never finished: its banner leads to the Settings form.
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.pending}`,
  );
  await expect(f.banners).toHaveCount(1);
  await expect(f.banners).toContainText(t.problems.setupTitle);
  await f.banners.getByRole("link", { name: t.problems.setupAction }).click();
  await expect(page).toHaveURL(/\?tab=settings#finish-setup$/);
  await expect(page.locator("#finish-setup")).toBeInViewport();
  // One message for the problem: the card holds the form, no alert.
  await expect(page.getByTestId("content").getByRole("alert")).toHaveCount(0);
  await expect(f.banners).toHaveCount(1);
});

test("a failed reconnect attempt shows its reason inside the one reconnect banner, until dismissed", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const ws = (
    locale === "de" ? workspaceDe : workspaceEn
  ) as typeof workspaceEn;
  const list = (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectedList as typeof sourcesEn.sources.connectedList;
  const seed = await seedDataWorkspace(page, { locale });
  // The failing source's grant needs reconnecting (as after a refused
  // token refresh).
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update connection_state set auth_state = 'needs_reauthorization'
      where connection_id = ${seed.connectionIds!.failing}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`;
  // On Playwright's clock: "a while later" is fast-forwarded.
  await page.clock.install();
  await gotoReady(page, `${base}?oauth=denied`);
  const f = frame(page, locale);
  const reason = ws.connections.oauth.outcome.denied.replace(
    "{name}",
    "Google",
  );
  await expect(f.banners).toHaveCount(1);
  await expect(f.banners).toContainText(
    list.banners.oauthFailed.replace("{name}", "Google"),
  );
  await expect(f.banners).toContainText(reason);
  // Still there a while later: not a passing notice (NOTICE_MS).
  await page.clock.fastForward(NOTICE_MS + 1000);
  await expect(f.banners).toContainText(reason);
  await f.banners.getByRole("button", { name: list.banners.dismiss }).click();
  await expect(f.banners).toHaveCount(1);
  await expect(f.banners).not.toContainText(reason);
  await expect(page).toHaveURL(base);
  await page.reload();
  await expect(f.banners).toHaveCount(1);
  await expect(f.banners).not.toContainText(reason);
});

test("a viewer sees Overview without latest values and no forms in Settings", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = connections(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await becomeViewer(seed.workspaceId);
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  await expect(f.title).toHaveText(seed.names.healthy);
  // Sync now stays, disabled with the reason.
  await expect(f.syncNow).toHaveAttribute("aria-disabled", "true");
  await expect(f.syncNow).toHaveAccessibleDescription(t.reasons.cannotUpdate);
  // The tiles count rows; no data values, no latest observations.
  const tiles = page.getByRole("group", { name: t.tilesLabel });
  await expect(tiles).toContainText(t.tiles.rowsLastRun);
  await expect(
    page.getByRole("heading", { name: c.detail.latestObservations }),
  ).toHaveCount(0);

  await f.tab("datasets").click();
  await expect(f.current).toHaveText(t.tabs.datasets);
  await expect(
    page.getByRole("heading", { name: c.detail.latestObservations }),
  ).toHaveCount(0);

  await f.tab("settings").click();
  await expect(f.current).toHaveText(t.tabs.settings);
  const content = page.getByTestId("content");
  await expect(content.getByRole("textbox")).toHaveCount(0);
  await expect(content.locator("form")).toHaveCount(0);
  // General shows the facts read-only (plan Task 16), no form.
  await expect(page.locator("#edit-connection")).toContainText(
    seed.names.healthy,
  );
  await expect(page.locator("#edit-connection form")).toHaveCount(0);

  // The menu's Disconnect stays, disabled with the reason.
  await f.more.click();
  const disconnect = page.getByRole("menuitem", { name: t.menu.delete });
  await expect(disconnect).toHaveAttribute("aria-disabled", "true");
});

test("a 60-character name does not push the header's actions out at 375 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 375, height: 800 });
  const seed = await seedDataWorkspace(page, { locale });
  expect(seed.names.long.length).toBeGreaterThanOrEqual(60);
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.long}`,
  );
  const f = frame(page, locale);
  await expect(f.title).toHaveText(seed.names.long);
  await expect(f.syncNow).toBeInViewport({ ratio: 1 });
  const box = await f.syncNow.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  await expectNoHorizontalOverflow(page);
});

test("the tabs scroll sideways at 320 px, the page does not", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 320, height: 700 });
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.long}`;
  await gotoReady(page, `${base}?tab=settings`);
  const f = frame(page, locale);
  const list = f.nav.getByRole("list");
  // The list scrolls inside itself; in German the four names do not fit.
  expect(await list.evaluate((el) => getComputedStyle(el).overflowX)).toBe(
    "auto",
  );
  if (locale === "de")
    await expect
      .poll(() => list.evaluate((el) => el.scrollWidth > el.clientWidth))
      .toBe(true);
  // The current tab is scrolled into view.
  await expect(f.tab("settings")).toBeInViewport({ ratio: 1 });
  await expect(f.current).toHaveText(t.tabs.settings);
  await expectNoHorizontalOverflow(page);
});

test("by the keyboard alone: header, then tabs, then the tab's content; Enter opens a tab and keeps the focus there", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  const crumb = page
    .getByRole("navigation", { name: t.breadcrumbLabel })
    .getByRole("link");
  await crumb.focus();
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el?.getAttribute("aria-label") ?? el?.textContent?.trim() ?? "";
    });
  const order: string[] = [];
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press("Tab");
    order.push(await focused());
  }
  // PageHeader puts the primary action last, after the menu.
  expect(order).toEqual([
    t.moreActions,
    connections(locale).actions.syncNow,
    t.tabs.overview,
    t.tabs.datasets,
    t.tabs.sync,
    t.tabs.settings,
    // The content's first stop: the Recent runs' All runs link.
    t.runs.allRuns,
  ]);
  // Back to the tabs; a tab shows its focus.
  await page.keyboard.press("Shift+Tab");
  await expect(f.tab("settings")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(f.tab("sync")).toBeFocused();
  expect(
    await f.tab("sync").evaluate((el) => el.matches(":focus-visible")),
  ).toBe(true);

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await expect(f.current).toHaveText(t.tabs.sync);
  await expect(f.tab("sync")).toBeFocused();
  await expect(page.locator("#sync-interval")).toBeVisible();

  // On to the content of the new tab.
  await page.keyboard.press("Tab");
  await expect(f.tab("settings")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() => {
      const el = document.activeElement;
      return (
        el?.closest('[data-testid="content"]') !== null &&
        el?.closest('[data-slot="page-header"], [data-slot="link-tabs"]') ===
          null
      );
    }),
  ).toBe(true);

  // Back and forward by the keyboard's history keys.
  await page.goBack();
  await expect(f.current).toHaveText(t.tabs.overview);
  await page.goForward();
  await expect(f.current).toHaveText(t.tabs.sync);
});

test("another workspace's connection, or an id that is none, is not found", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const other = await seedDataWorkspace(page, { locale, runs: false });
  const mine = await seedDataWorkspace(page, { locale, runs: false });
  const notFound = (locale === "de" ? workspaceDe : workspaceEn).workspace
    .routeStates.notFoundTitle;
  for (const id of [other.connectionIds!.healthy, "not-a-uuid"]) {
    await page.goto(`/workspaces/${mine.workspaceId}/connections/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(notFound);
    await expect(page.getByText(other.names.healthy)).toHaveCount(0);
  }
});

// ── Settings (plan Task 16) ──────────────────────────────────────────

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const shell = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;

/** The Settings tab of `connectionId`, loaded and ready. */
async function openSettings(
  page: Page,
  workspaceId: string,
  connectionId: string,
  anchor = "",
) {
  const base = `/workspaces/${workspaceId}/connections/${connectionId}`;
  await gotoReady(
    page,
    `${base}?tab=settings${anchor}`,
    page.locator("#danger-zone, #edit-connection").first(),
  );
  return base;
}

const leaveQuestion = (page: Page, locale: Locale) =>
  page.getByRole("alertdialog", { name: common(locale).leaveUnsaved });

test("Settings: a dirty name then the Sync tab link asks; Stay keeps the text and the tab; Leave switches", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = await openSettings(
    page,
    seed.workspaceId,
    seed.connectionIds!.healthy,
  );
  const f = frame(page, locale);
  const name = page.getByRole("textbox", {
    name: t.settings.name,
    exact: true,
  });
  await name.fill("Website analytics EU");
  await f.tab("sync").click();
  const question = leaveQuestion(page, locale);
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: c.stay, exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(`${base}?tab=settings`);
  await expect(f.current).toHaveText(t.tabs.settings);
  await expect(name).toHaveValue("Website analytics EU");

  await f.tab("sync").click();
  await question.getByRole("button", { name: c.leave, exact: true }).click();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await expect(f.current).toHaveText(t.tabs.sync);
  await expect(leaveQuestion(page, locale)).toHaveCount(0);
});

/**
 * A jump through the browser's history list to the entry with `url`, as
 * a long press on Back or the history menu makes it (Chromium's DevTools
 * protocol: the browser's own traversal, not the page's).
 */
async function jumpTo(page: Page, url: string) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { entries } = await cdp.send("Page.getNavigationHistory");
    const target = entries.find((entry) => entry.url === url);
    expect(target, `no history entry ${url}`).toBeDefined();
    await cdp.send("Page.navigateToHistoryEntry", { entryId: target!.id });
  } finally {
    await cdp.detach();
  }
}

test("Settings: a dirty name, then browser Back asks; Stay keeps the text and the tab", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  await f.tab("settings").click();
  await expect(page).toHaveURL(`${base}?tab=settings`);
  const name = page.getByRole("textbox", {
    name: t.settings.name,
    exact: true,
  });
  await name.fill("Website analytics EU");

  await page.goBack();
  const question = leaveQuestion(page, locale);
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: c.stay, exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(`${base}?tab=settings`);
  await expect(name).toHaveValue("Website analytics EU");

  await page.goBack();
  await question.getByRole("button", { name: c.leave, exact: true }).click();
  await expect(name).toHaveCount(0);
  await expect(f.current).toHaveText(t.tabs.overview);
});

test("Back through the history list from a dirty form asks; Stay stays; Leave leaves", async ({
  page,
}, testInfo) => {
  // The journeys run in Chromium (playwright.config.ts): its protocol
  // makes the jump.
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  // Three entries of the page: Overview, Sync, Settings (the tabs are
  // the router's pushes).
  await f.tab("sync").click();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await f.tab("settings").click();
  await expect(page).toHaveURL(`${base}?tab=settings`);
  const name = page.getByRole("textbox", {
    name: t.settings.name,
    exact: true,
  });
  await name.fill("Website analytics EU");
  const overview = new URL(base, page.url()).href;

  // Past the tab before, to the first: asked before anything moves.
  await jumpTo(page, overview);
  const question = leaveQuestion(page, locale);
  await expect(question).toBeVisible();
  await expect(page).toHaveURL(`${base}?tab=settings`);
  await question.getByRole("button", { name: c.stay, exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(`${base}?tab=settings`);
  await expect(name).toHaveValue("Website analytics EU");

  await name.fill("Website analytics EU 2");
  await jumpTo(page, overview);
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: c.leave, exact: true }).click();
  await expect(page).toHaveURL(base);
  await expect(f.current).toHaveText(t.tabs.overview);
  await expect(name).toHaveCount(0);
  await expect(leaveQuestion(page, locale)).toHaveCount(0);
});

test("Settings: two dirty forms then the palette ask once, and Stay returns focus to the palette's trigger", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const seed = await seedDataWorkspace(page, { locale });
  // Railway apps: its token was refused, so Sign-in's field is open.
  const base = await openSettings(
    page,
    seed.workspaceId,
    seed.connectionIds!.failing,
  );
  const name = page.getByRole("textbox", {
    name: t.settings.name,
    exact: true,
  });
  await name.fill("Railway apps EU");
  const token = page
    .getByRole("region", { name: t.settings.signInTitle })
    .getByRole("textbox");
  await token.fill("not-a-real-token");

  // Count every leave question that ever opens from now on.
  await page.evaluate(() => {
    const w = window as unknown as { questions: Set<Element> };
    w.questions = new Set();
    new MutationObserver(() => {
      for (const dialog of document.querySelectorAll('[role="alertdialog"]'))
        w.questions.add(dialog);
    }).observe(document.body, { childList: true, subtree: true });
  });
  const trigger = page.getByTestId("search-open");
  await trigger.focus();
  await shortcutReady(page, "palette");
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByTestId("command-palette");
  await expect(palette.getByRole("combobox")).toBeFocused();
  await palette.getByRole("combobox").fill(shell(locale).items.goals);
  await page.keyboard.press("Enter");
  const question = leaveQuestion(page, locale);
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: c.stay, exact: true }).click();
  await expect(question).toHaveCount(0);
  // No second question after Stay.
  await page.waitForTimeout(600);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { questions: Set<Element> }).questions.size,
    ),
  ).toBe(1);
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(`${base}?tab=settings`);
  await expect(name).toHaveValue("Railway apps EU");
  await expect(token).toHaveValue("not-a-real-token");
  // Masked, but no password field: no password manager fills, generates
  // or saves an API token as this site's password (SecretInput).
  await expect(token).toHaveAttribute("type", "text");
  await expect(token).toHaveAttribute("autocomplete", "off");
  await expect(token).toHaveCSS("-webkit-text-security", "disc");
});

test("Settings: Delete asks in a modal that names the source; the typed name enables the button; the Connected list tells the result", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const list = (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectedList as typeof sourcesEn.sources.connectedList;
  // A workspace of this test's own: the source really goes.
  const seed = await seedDataWorkspace(page, { locale });
  await openSettings(page, seed.workspaceId, seed.connectionIds!.healthy);
  const zone = page.getByRole("region", { name: t.settings.dangerTitle });
  await expect(zone).toBeVisible();
  await zone.getByRole("button", { name: t.settings.delete }).click();
  const name = seed.names.healthy;
  const dialog = page.getByRole("alertdialog", {
    name: connections(locale).actions.confirmDelete.replace("{name}", name),
  });
  await expect(dialog).toBeVisible();
  const confirm = dialog.getByRole("button", { name: c.delete, exact: true });
  // Nothing destructive has the focus, and it cannot run yet.
  await expect(confirm).toBeDisabled();
  await expect(confirm).not.toBeFocused();
  await expect(
    dialog.getByRole("button", { name: c.cancel, exact: true }),
  ).toBeVisible();
  const typed = dialog.getByRole("textbox");
  await expect(typed).toBeFocused();
  await typed.fill(name.slice(0, 5));
  await expect(confirm).toBeDisabled();
  await typed.fill(name);
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page).toHaveURL(`/workspaces/${seed.workspaceId}/sources`);
  await expect(
    page.getByRole("status").filter({ hasText: list.notices.deleted }),
  ).toHaveCount(1);
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
});

test("Settings: deleting a failing source takes it off Sync health's badge on the way to the Connected list, without a reload", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await openSettings(page, seed.workspaceId, seed.connectionIds!.failing);
  // The badge is the workspace layout's: a client navigation alone would
  // keep it as it was.
  const link = page.getByTestId("nav-syncHealth");
  // The badge's figure (its spoken label is a sentence beside it).
  const figure = link.locator('[aria-hidden="true"]').filter({
    hasText: /^\d+$/,
  });
  const before = Number(await figure.textContent());
  expect(before).toBeGreaterThan(0);
  await page.evaluate(() => {
    (window as unknown as { sameDocument: boolean }).sameDocument = true;
  });
  const zone = page.getByRole("region", { name: t.settings.dangerTitle });
  await zone.getByRole("button", { name: t.settings.delete }).click();
  const name = seed.names.failing;
  const dialog = page.getByRole("alertdialog", {
    name: connections(locale).actions.confirmDelete.replace("{name}", name),
  });
  await dialog.getByRole("textbox").fill(name);
  await dialog.getByRole("button", { name: c.delete, exact: true }).click();
  await expect(page).toHaveURL(/\/sources\?|\/sources$/);
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  if (before > 1) await expect(figure).toHaveText(String(before - 1));
  else await expect(figure).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { sameDocument?: boolean }).sameDocument,
    ),
  ).toBe(true);
});

test("Settings: a viewer sees stored-credential facts and no form, no danger zone", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const d = connections(locale).detail;
  const seed = await seedDataWorkspace(page, { locale });
  await becomeViewer(seed.workspaceId);
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}?tab=settings`,
    page.locator("#sign-in"),
  );
  const content = page.getByTestId("content");
  const signIn = page.getByRole("region", { name: t.settings.signInTitle });
  await expect(signIn).toContainText(d.credentialsStored);
  await expect(signIn).toContainText(d.signInStates.auth_failed);
  const general = page.getByRole("region", { name: t.settings.generalTitle });
  await expect(general).toContainText(seed.names.failing);
  await expect(content.locator("form")).toHaveCount(0);
  await expect(content.getByRole("textbox")).toHaveCount(0);
  await expect(content.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.locator("#danger-zone")).toHaveCount(0);
  const replace = signIn.getByRole("button", { name: t.settings.replaceToken });
  await expect(replace).toHaveAttribute("aria-disabled", "true");
  await expect(replace).toHaveAccessibleDescription(t.reasons.cannotUpdate);
  await expectNoHorizontalOverflow(page);
});

test("Settings: the menu's Delete connection… lands on the danger zone with the focus on it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, base);
  const f = frame(page, locale);
  await f.more.click();
  await page.getByRole("menuitem", { name: t.menu.delete }).click();
  await expect(page).toHaveURL(`${base}?tab=settings#danger-zone`);
  const heading = page.getByRole("heading", { name: t.settings.dangerTitle });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  // An old link to the anchor does the same.
  await page.goto(`${base}#danger-zone`);
  await expect(page).toHaveURL(`${base}?tab=settings#danger-zone`);
  await expect(heading).toBeFocused();
});

test("Settings by the keyboard alone: save the name, then the danger zone up to the last question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = await openSettings(
    page,
    seed.workspaceId,
    seed.connectionIds!.long,
  );
  const f = frame(page, locale);
  await f.tab("settings").focus();
  const name = page.getByRole("textbox", {
    name: t.settings.name,
    exact: true,
  });
  // Tab into the General form: the name is its first field.
  for (
    let i = 0;
    i < 10 && !(await name.evaluate((el) => el === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Keyboard source");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("status").filter({
      hasText: connections(locale).edit.updated,
    }),
  ).toHaveCount(1);
  await expect(f.title).toHaveText("Keyboard source");
  await expect(name).toHaveValue("Keyboard source");

  // On to the danger zone's button by Tab.
  const remove = page
    .getByRole("region", { name: t.settings.dangerTitle })
    .getByRole("button", { name: t.settings.delete });
  for (
    let i = 0;
    i < 30 && !(await remove.evaluate((el) => el === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  // The focus starts in the name field (nothing destructive has it).
  await expect(dialog.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("Keyboard source");
  await expect(dialog.getByRole("textbox")).toHaveValue("Keyboard source");
  await expect(
    dialog.getByRole("button", { name: c.delete, exact: true }),
  ).toBeEnabled();
  // Not through: Escape closes it, and the source stays.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await expect(page).toHaveURL(`${base}?tab=settings`);
});

test("Settings at 320 px: no sideways scroll", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 320, height: 700 });
  const seed = await seedDataWorkspace(page, { locale });
  await openSettings(page, seed.workspaceId, seed.connectionIds!.failing);
  await expectNoHorizontalOverflow(page);
});

test("Settings: the delete question names the model that reads the source's data", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  // A workspace of this test's own: Railway apps' deployments table, and a
  // model that reads it.
  const seed = await seedDataWorkspace(page, { locale });
  const connectionId = seed.connectionIds!.failing;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  let datasetId: string;
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into data_datasets (workspace_id, connection_id, kind, key, name)
      values (${seed.workspaceId}, ${connectionId}, 'source', 'deployments',
        'Deployments')
      returning id`;
    datasetId = row!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
  await createModel(page, seed.workspaceId, {
    name: "Deploy model",
    definition: {
      version: 1,
      datasets: [datasetId],
      relationships: [],
      dimensions: [],
      // A row count needs no field of the table.
      measures: [
        {
          id: "deploys",
          name: "Deploys",
          kind: "aggregate",
          datasetId,
          aggregate: { id: "deploys", name: "Deploys", op: "count" },
        },
      ],
    },
  });
  await openSettings(page, seed.workspaceId, connectionId);
  await page
    .getByRole("region", { name: t.settings.dangerTitle })
    .getByRole("button", { name: t.settings.delete })
    .click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    locale === "de"
      ? "Das Modell „Deploy model“ liest ihre Daten."
      : "The model “Deploy model” reads its data.",
  );
});

test("Settings: a 120-character unbroken name wraps in the delete question at 320 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 320, height: 700 });
  const seed = await seedDataWorkspace(page, { locale });
  // No space, no hyphen: no break opportunity of its own.
  const long = "Railway".repeat(18).slice(0, 120);
  expect(long).toHaveLength(120);
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update connections set name = ${long}
      where id = ${seed.connectionIds!.healthy}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  await openSettings(page, seed.workspaceId, seed.connectionIds!.healthy);
  const remove = page
    .getByRole("region", { name: t.settings.dangerTitle })
    .getByRole("button", { name: t.settings.delete });
  await remove.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading")).toContainText(long);
  // The title wraps inside the dialog; nothing scrolls sideways.
  const fits = await dialog.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const heading = element.querySelector("h2, h3, [id]") as HTMLElement;
    return (
      box.right <= document.documentElement.clientWidth + 1 &&
      element.scrollWidth <= element.clientWidth + 1 &&
      (heading?.scrollWidth ?? 0) <= (heading?.clientWidth ?? 0) + 1
    );
  });
  expect(fits).toBe(true);
  await expectNoHorizontalOverflow(page);
});

/** Sets a seeded connection's sign-in state (and its setup) by hand. */
async function setAuthState(
  connectionId: string,
  authState: string,
  setupPending = false,
) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update connection_state set auth_state = ${authState}
      where connection_id = ${connectionId}`;
    await sql`
      update connections set setup_pending = ${setupPending}
      where id = ${connectionId}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("Settings: an OAuth source names its account, and a different account starts Google's sign-in with the account choice", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = connections(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    connected: true,
    oauthAccount: true,
  });
  await openSettings(page, seed.workspaceId, seed.connected!.ids.setup);
  const signIn = page.locator("#sign-in");
  await expect(signIn).toContainText(
    c.detail.connectedAs.replace("{email}", OAUTH_ACCOUNT_EMAIL),
  );
  // The start of the sign-in is answered here: nothing reaches Google.
  let sent: { allowAccountChange?: boolean; connectionId?: string } | null =
    null;
  await page.route("**/oauth/authorizations", async (route) => {
    sent = route.request().postDataJSON() as typeof sent;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        authorizationUrl: new URL("/oauth-test-landing", page.url()).href,
        purpose: "reauthorize",
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      }),
    });
  });
  await signIn
    .getByRole("checkbox", {
      name: c.oauthButton.otherAccount.replace("{name}", "Google"),
    })
    .click();
  await signIn
    .getByRole("button", {
      name: c.oauthButton.reconnect.replace("{name}", "Google"),
    })
    .click();
  await expect(page).toHaveURL(/oauth-test-landing/);
  expect(sent).toMatchObject({
    allowAccountChange: true,
    connectionId: seed.connected!.ids.setup,
  });
});

test("Settings: a Google grant to reconnect is the one problem; the Search Console card waits for it instead of failing", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = connections(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    connected: true,
    oauthAccount: true,
  });
  await setAuthState(seed.connected!.ids.setup, "needs_reauthorization");
  await openSettings(page, seed.workspaceId, seed.connected!.ids.setup);
  const f = frame(page, locale);
  const reconnect = c.oauthButton.reconnect.replace("{name}", "Google");
  await expect(f.banners.first()).toBeVisible();
  await expect(
    page
      .locator('[data-slot="banner"]')
      .first()
      .getByRole("button", { name: reconnect }),
  ).toBeVisible();
  const card = page.locator("#provider-settings");
  await expect(card).toContainText(c.searchConsole.reconnectTitle);
  await expect(card).not.toContainText(c.searchConsole.loadFailed);
});

test("Settings: a pending setup whose grant needs reconnecting offers the reconnect before its form", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = connections(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    connected: true,
    oauthAccount: true,
  });
  await setAuthState(seed.connected!.ids.setup, "needs_reauthorization", true);
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connected!.ids.setup}`;
  await gotoReady(page, `${base}?tab=settings`, page.locator("#finish-setup"));
  const finish = page.locator("#finish-setup");
  await expect(finish).toContainText(
    c.finishSetup.connectedAs.replace("{email}", OAUTH_ACCOUNT_EMAIL),
  );
  await expect(
    finish.getByRole("button", {
      name: c.oauthButton.reconnect.replace("{name}", "Google"),
    }),
  ).toBeVisible();
  // No General card while the setup is pending, and no second form.
  await expect(page.locator("#edit-connection")).toHaveCount(0);
  await expect(page.locator("#provider-settings")).toHaveCount(0);
});

test("Settings: a store's settings are on the tab once, in its own card; a failed check says what to do", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = connections(locale);
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale, connected: true });
  await openSettings(page, seed.workspaceId, seed.connected!.ids.outage);
  const content = page.getByTestId("content");
  const general = page.locator("#edit-connection");
  await expect(general).toContainText(t.settings.generalDescriptionBasic);
  // The name is General's alone; the connector's settings its card's.
  await expect(
    content.getByRole("textbox", { name: c.edit.name, exact: true }),
  ).toHaveCount(1);
  await expect(content.getByText(c.apps.name, { exact: true })).toHaveCount(0);
  const card = page.locator("#provider-settings");
  await expect(
    card.getByRole("textbox", { name: /Vendor|Anbieter/ }),
  ).toHaveCount(1);
  await expect(
    general.getByRole("textbox", { name: /Vendor|Anbieter/ }),
  ).toHaveCount(0);
  // App Store Connect has no advanced settings: no empty disclosure.
  await expect(card.locator('[data-slot="disclosure"]')).toHaveCount(0);
  // Save waits for the check, with its reason.
  const save = card.getByRole("button", { name: c.apps.save });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  const checkAccess = card.getByRole("button", { name: c.apps.check });
  await checkAccess.click();
  // The seed has no vendor number: said at the field, which takes the
  // focus; nothing is asked and no advice about the key is given.
  const vendor = card.getByRole("textbox", { name: /Vendor|Anbieter/ });
  await expect(vendor).toHaveAttribute("aria-invalid", "true");
  await expect(vendor).toBeFocused();
  await expect(card.getByRole("alert")).toHaveCount(0);
  await vendor.fill("85000000");
  await expect(vendor).not.toHaveAttribute("aria-invalid", "true");
  await checkAccess.click();
  // The seed's key cannot be read: a title and what to do, not only the
  // server's words.
  const alert = card.getByRole("alert");
  await expect(alert).toContainText(
    new RegExp(`${c.apps.checkFailedTitle}|${c.apps.accessFailed}`),
  );
  await expect(alert).toContainText(
    new RegExp(
      `${escape(c.apps.checkFailedDescription)}|${escape(c.apps.accessFailedDescription)}`,
    ),
  );
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoHorizontalOverflow(page);
});

test("Settings: Search Console's card says in words when its properties cannot be loaded", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = connections(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    connected: true,
    oauthAccount: true,
  });
  await openSettings(page, seed.workspaceId, seed.connected!.ids.setup);
  const card = page.locator("#provider-settings");
  await expect(card).toContainText(c.searchConsole.loadFailed);
  await expect(card).toContainText(c.searchConsole.loadFailedDescription);
  await expect(
    card.getByRole("button", { name: common(locale).retry }),
  ).toBeVisible();
  // General: name and project only, as its description says.
  await expect(page.locator("#edit-connection")).toContainText(
    text(locale).settings.generalDescriptionBasic,
  );
});

/** A catalog text as a literal in a RegExp. */
function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
