import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { LOCALE_NAMES } from "../packages/domain/src/i18n/locale.ts";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { formatsDe } from "../apps/web/src/messages/formats/de.ts";
import { formatsEn } from "../apps/web/src/messages/formats/en.ts";
import { NOTICE_MS } from "../apps/web/src/lib/notify/notice-queue.ts";
import { clientRendered } from "./support/client-rendered.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { CONNECTED_COUNTS, seedDataWorkspace } from "./visual/data-seed.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The Connected list (spec "List page", plan Task 12): the workspace's
 * sources as a table under filter tiles (All, Healthy, Needs attention,
 * Setting up) and a search, both kept in the URL. A long name is cut
 * with its title and never widens the page (Review Focus 1); a tile
 * shows only its sources and a search that matches nothing offers Clear
 * filters (Review Focus 2); a viewer sees Add source disabled with the
 * reason and a row menu that only navigates (Review Focus 3); a phone
 * row is name, status and menu; the result of a disconnect is told once
 * and leaves the URL.
 *
 * gotoReady without a marker waits for the shell only; the list hydrates
 * later, in the page's own Suspense boundary, and a click, key or fill
 * before that reaches no listener (#1279). So a case that touches the
 * list first waits for the element it touches (gotoReady's marker, or
 * hydrated after a reload), or for clientRendered where it points at a
 * row.
 */

const text = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectedList as typeof sourcesEn.sources.connectedList;
const shell = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;
const workspace = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn;

const formats = (locale: Locale) =>
  (locale === "de" ? formatsDe : formatsEn).formats as typeof formatsEn.formats;

const sourcesUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/sources${query}`;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The table and its source rows (those with a link). */
function list(page: Page, locale: Locale) {
  const table = page.getByRole("table", { name: text(locale).tableLabel });
  return {
    table,
    rows: table.getByRole("row").filter({ has: page.getByRole("link") }),
    // The link's name starts with the source's: a paused source's reason
    // is the line under it.
    row: (name: string) =>
      table.getByRole("row").filter({
        has: page.getByRole("link", { name: new RegExp(`^${escape(name)}`) }),
      }),
  };
}

function tiles(page: Page, locale: Locale) {
  const t = text(locale);
  const group = page.getByRole("group", { name: t.tilesLabel });
  const tile = (label: string) =>
    group.getByRole("button", { name: new RegExp(`^${label}`) });
  return {
    group,
    all: tile(t.tiles.all),
    healthy: tile(t.tiles.healthy),
    attention: tile(t.tiles.attention),
    setup: tile(t.tiles.setup),
  };
}

/** The rows' names in order: the first line of each name cell. */
const rowNames = (page: Page, locale: Locale) =>
  list(page, locale)
    .table.locator(
      'tbody [data-slot="data-table-link"] [data-slot="data-table-name"] [data-slot="truncate"]:first-child',
    )
    .allTextContents();

const search = (page: Page, locale: Locale) =>
  page.getByRole("searchbox", { name: text(locale).searchLabel });

test("a 60-character source name is cut in the table, readable by title, and the page does not scroll sideways at 320 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  const wide = seed.connected!.names.wide;
  if (locale === "en") expect(wide).toHaveLength(60);
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const { table, row } = list(page, locale);
  const name = row(wide)
    .locator('[data-slot="data-table-name"]')
    .getByText(wide, { exact: true });
  // Point once the rows stop moving: support/client-rendered.ts (#1132).
  await clientRendered(table);
  await name.hover();
  await expect(name).toHaveAttribute("title", wide);
  expect(
    await name.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(list(page, locale).row(wide)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("the Needs attention tile shows what the Data badge counts, the unfinished setup included; a search with no match offers Clear filters", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  const tile = tiles(page, locale);
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sources`,
    tile.attention,
  );
  const { rows, row } = list(page, locale);
  const toolbar = page.getByRole("search", { name: t.toolbarLabel });
  await expect(tile.all).toHaveAttribute("aria-pressed", "true");
  await expect(tile.all).toContainText(String(CONNECTED_COUNTS.all));
  await expect(rows).toHaveCount(CONNECTED_COUNTS.all);

  // One rule (#1191): the tile counts what Sync health's badge counts.
  await expect(tile.attention).toContainText(
    String(CONNECTED_COUNTS.attention),
  );
  await expect(
    page.getByRole("link", {
      name: new RegExp(`^${escape(shell(locale).items.syncHealth)}`),
    }),
  ).toContainText(String(CONNECTED_COUNTS.attention));

  await tile.attention.click();
  await expect(page).toHaveURL(
    sourcesUrl(seed.workspaceId, "?filter=attention"),
  );
  await expect(tile.attention).toHaveAttribute("aria-pressed", "true");
  await expect(tile.all).toHaveAttribute("aria-pressed", "false");
  await expect(tile.attention).toContainText(
    String(CONNECTED_COUNTS.attention),
  );
  await expect(rows).toHaveCount(CONNECTED_COUNTS.attention);
  await expect(row(seed.names.failing)).toHaveCount(1);
  await expect(row(seed.connected!.names.outage)).toHaveCount(1);
  await expect(row(seed.names.pending)).toHaveCount(1);
  // Why Railway does not sync is text in its row (keyboard, touch and
  // screen readers reach it), not a tooltip on hover.
  await expect(
    row(seed.names.failing).getByText(
      formats(locale).nextSync.pausedCredentials,
      { exact: true },
    ),
  ).toBeVisible();
  await expect(toolbar).toContainText(
    fill(t.countOf, {
      shown: CONNECTED_COUNTS.attention,
      total: CONNECTED_COUNTS.all,
    }),
  );

  // Linkable: a reload keeps the tile.
  await page.reload();
  await expect(tile.attention).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(CONNECTED_COUNTS.attention);
  // Typed into only once the reloaded list answers (#1279).
  await hydrated(search(page, locale));

  // Typed: the search is in the URL too; nothing matches.
  await search(page, locale).fill("zzz");
  await expect(page).toHaveURL(
    sourcesUrl(seed.workspaceId, "?filter=attention&q=zzz"),
  );
  const content = page.getByTestId("content");
  await expect(
    content.getByText(t.filteredTitle, { exact: true }),
  ).toBeVisible();
  await expect(rows).toHaveCount(0);
  // The tiles count under the search: the pressed one says 0 too.
  await expect(tile.attention).toContainText("0");

  await content.getByRole("button", { name: t.clearFilters }).click();
  await expect(page).toHaveURL(sourcesUrl(seed.workspaceId));
  await expect(search(page, locale)).toHaveValue("");
  await expect(tile.all).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(CONNECTED_COUNTS.all);

  // The search matches the connector as well as the name.
  await search(page, locale).fill("railway");
  await expect(rows).toHaveCount(1);
  await expect(row(seed.names.failing)).toHaveCount(1);
});

test("a viewer sees a disabled Add source with its reason on focus and no row menu items that change anything", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  await becomeViewer(seed.workspaceId);
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sources`,
    tiles(page, locale).all,
  );
  const header = page.locator('[data-slot="page-header"]');
  const add = header.getByRole("button", { name: t.addSource });
  const reason = workspace(locale).workspace.viewerHint.text;
  await expect(add).toBeVisible();
  await expect(header.getByRole("link", { name: t.addSource })).toHaveCount(0);
  // Reached by the keyboard: the reason shows and describes it.
  await add.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(add).toBeFocused();
  await expect(add).toHaveAccessibleDescription(reason);
  await expect(
    page.getByText(reason, { exact: true }).locator("visible=true"),
  ).toBeVisible();
  // Enter and Space go nowhere (they show the reason, as a tap does).
  await add.press("Space");
  await expect(page).toHaveURL(sourcesUrl(seed.workspaceId));
  await add.press("Enter");
  await expect(page).toHaveURL(sourcesUrl(seed.workspaceId));
  await expect(add).toBeFocused();

  // The row menu only navigates.
  const name = seed.names.healthy;
  const row = list(page, locale).row(name);
  await row.hover();
  await row.getByRole("button", { name: fill(t.menuLabel, { name }) }).click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveText([t.menu.open, t.menu.sync, t.menu.settings]);
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await expect(items.nth(0)).toHaveAttribute("href", base);
  await expect(items.nth(1)).toHaveAttribute("href", `${base}?tab=sync`);
  await expect(items.nth(2)).toHaveAttribute("href", `${base}?tab=settings`);
  await items.nth(1).click();
  await expect(page).toHaveURL(`${ORIGIN}${base}?tab=sync`);
});

test("at 375 px a row shows name, status and menu (in German the status under the name)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const name = seed.names.pending;
  const row = list(page, locale).row(name);
  const link = row.getByRole("link", { name, exact: true });
  const status = row.getByText(workspace(locale).workspace.finishSetup, {
    exact: true,
  });
  const menu = row.getByRole("button", { name: fill(t.menuLabel, { name }) });
  for (const part of [link, status, menu]) await expect(part).toBeVisible();
  const [a, b, c] = await Promise.all(
    [link, status, menu].map(async (part) => (await part.boundingBox())!),
  );
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
  if (locale === "en") {
    // One line: name, status and menu side by side.
    expect(Math.abs(middle(a!) - middle(b!))).toBeLessThan(16);
    expect(Math.abs(middle(b!) - middle(c!))).toBeLessThan(16);
    expect(a!.x).toBeLessThan(b!.x);
    expect(b!.x).toBeLessThan(c!.x);
  } else {
    // The list's widest German chip ("Anmeldung fehlgeschlagen") beside
    // a name needs more than the 21.4 rem frame (#1180): name and menu
    // on one line, the chip under the name, where the name starts (its
    // text after the chip's padding and dot).
    expect(middle(c!)).toBeGreaterThan(a!.y);
    expect(c!.y).toBeLessThan(a!.y + 20);
    expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.height - 1);
    expect(b!.x).toBeGreaterThanOrEqual(a!.x);
    expect(b!.x - a!.x).toBeLessThan(32);
    expect(a!.x).toBeLessThan(c!.x);
  }
  // The other columns are not columns here: visually hidden cells for
  // assistive technology, their values on the row's lines.
  const header = await list(page, locale)
    .table.getByRole("columnheader", { name: t.columns.lastSuccess })
    .boundingBox();
  expect(header?.width ?? 0).toBeLessThanOrEqual(2);
  await expect(row.locator('[data-slot="data-table-secondary"]')).toContainText(
    `${t.columns.nextSync}:`,
  );
});

test("a row opens its source, sorted by name; Status sorts the problems first", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  const { table, rows } = list(page, locale);
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sources`,
    table.getByRole("button", { name: t.columns.status }),
  );
  const names = Object.values({ ...seed.names, ...seed.connected!.names });
  const collator = new Intl.Collator(locale);
  await expect(rows).toHaveCount(names.length);
  expect(await rowNames(page, locale)).toEqual(
    [...names].sort(collator.compare),
  );
  await table.getByRole("button", { name: t.columns.status }).click();
  await expect(
    table.getByRole("columnheader", { name: t.columns.status }),
  ).toHaveAttribute("aria-sort", "ascending");
  const attention = [
    seed.names.failing,
    seed.connected!.names.outage,
    seed.names.pending,
  ];
  const first = await rowNames(page, locale);
  expect(new Set(first.slice(0, 3))).toEqual(new Set(attention));

  await list(page, locale)
    .row(seed.names.healthy)
    .getByRole("link", { name: seed.names.healthy })
    .click();
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`,
  );
});

test("a disconnect's result is told once and leaves the URL in place, without loading the page again", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  // A slow network: any request for the page again would show.
  const rsc: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const headers = route.request().headers();
    // Not the menu's prefetch of the page: a navigation to it.
    if (
      headers["rsc"] &&
      !headers["next-router-prefetch"] &&
      url.pathname.endsWith("/sources")
    ) {
      rsc.push(route.request().url());
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await route.continue();
  });
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sources?disconnected=revoked&provider=google&filter=setup`,
  );
  const told = page.getByText(fill(t.notices.disconnected, { name: "Google" }));
  await expect(told.first()).toBeVisible();
  await expect(page).toHaveURL(sourcesUrl(seed.workspaceId, "?filter=setup"));
  // No new request, no skeleton, the list as it was (still filtered).
  const { table, rows } = list(page, locale);
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(rows).toHaveCount(CONNECTED_COUNTS.setup);
  await page.waitForTimeout(500);
  expect(rsc).toEqual([]);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: shell(locale).items.sources }),
  ).toBeVisible();
  await expect(told).toHaveCount(0);
  await expect(rows).toHaveCount(CONNECTED_COUNTS.setup);
});

test("what asks for a step at the provider stays as a banner with its link until dismissed, and Back does not bring it again", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const banner = page.locator('[data-slot="banner"]');

  // A disconnect the provider did not confirm: its permissions page. On
  // Playwright's clock: "a while" is fast-forwarded.
  await page.clock.install();
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/sources?disconnected=failed&provider=google`,
  );
  await expect(banner).toContainText(
    fill(t.banners.disconnectUnconfirmed, { name: "Google" }),
  );
  await expect(
    banner.getByRole("link", {
      name: fill(t.banners.openPermissions, { name: "Google" }),
    }),
  ).toHaveAttribute("href", "https://myaccount.google.com/permissions");
  // It stays (a notice would be gone after NOTICE_MS).
  await page.clock.fastForward(NOTICE_MS + 1000);
  await expect(banner).toBeVisible();
  await page
    .locator('[data-slot="page-header"]')
    .getByRole("link", { name: t.addSource })
    .click();
  await expect(page).toHaveURL(/\/connections\/new$/);
  await page.goBack();
  await expect(banner).toBeVisible();
  // The page loaded again: dismissed once its client part answers (#1279).
  const dismiss = banner.getByRole("button", { name: t.banners.dismiss });
  await hydrated(dismiss);
  await dismiss.click();
  await expect(banner).toHaveCount(0);
  // The focus moves on to the page's title, not the page's body.
  await expect(
    page.getByRole("heading", { level: 1, name: shell(locale).items.sources }),
  ).toBeFocused();
  await expect(page).toHaveURL(sourcesUrl(workspaceId));
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: shell(locale).items.sources }),
  ).toBeVisible();
  await expect(banner).toHaveCount(0);

  // The Apple Ads key of a deleted connection: the long text and the
  // way to Apple Ads, readable on a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/sources?keyRemoved=apple-ads`,
  );
  await expect(banner).toContainText(t.banners.keyRemoved);
  await expect(banner).toContainText(t.banners.keyRemovedAppleAds);
  await expect(
    banner.getByRole("link", { name: t.banners.openAppleAds }),
  ).toHaveAttribute("href", /^https:\/\//);
  await expectNoHorizontalOverflow(page);
  // Not the same words twice.
  expect(t.banners.keyRemovedAppleAds).not.toContain(t.banners.keyRemoved);

  // An OAuth failure is one too.
  await gotoReady(page, `/workspaces/${workspaceId}/sources?oauth=denied`);
  await expect(banner).toContainText(
    fill(t.banners.oauthFailed, { name: "Google" }),
  );
});

test("filter and search are URL state: Back from a source, a reload and a language switch keep them", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sources`,
    tiles(page, locale).attention,
  );
  const { rows, row } = list(page, locale);
  await tiles(page, locale).attention.click();
  await search(page, locale).fill("rail");
  await expect(rows).toHaveCount(1);
  // Into the URL once typing pauses.
  await expect(page).toHaveURL(
    sourcesUrl(seed.workspaceId, "?filter=attention&q=rail"),
  );

  // Back from a source: the same view.
  await row(seed.names.failing)
    .getByRole("link", { name: seed.names.failing })
    .click();
  await expect(page).toHaveURL(/\/connections\//);
  await page.goBack();
  await expect(page).toHaveURL(
    sourcesUrl(seed.workspaceId, "?filter=attention&q=rail"),
  );
  await expect(tiles(page, locale).attention).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(search(page, locale)).toHaveValue("rail");
  await expect(rows).toHaveCount(1);

  // A search typed and a row opened at once: the search is written as
  // the field loses the focus.
  await search(page, locale).fill("");
  await search(page, locale).fill("app");
  await row(seed.names.failing)
    .getByRole("link", { name: seed.names.failing })
    .click();
  await expect(page).toHaveURL(/\/connections\//);
  await page.goBack();
  await expect(search(page, locale)).toHaveValue("app");

  // A reload.
  await page.reload();
  await expect(tiles(page, locale).attention).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(search(page, locale)).toHaveValue("app");

  // The sort too: Status descending, then a source and Back. Clicked
  // only once the reloaded list answers (#1279).
  const t = text(locale);
  const table = list(page, locale).table;
  const status = table.getByRole("columnheader", { name: t.columns.status });
  await hydrated(table.getByRole("button", { name: t.columns.status }));
  await table.getByRole("button", { name: t.columns.status }).click();
  await table.getByRole("button", { name: t.columns.status }).click();
  await expect(status).toHaveAttribute("aria-sort", "descending");
  await expect(page).toHaveURL(
    sourcesUrl(seed.workspaceId, "?filter=attention&q=app&sort=-status"),
  );
  const sorted = await rowNames(page, locale);
  await row(sorted[0]!).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/connections\//);
  await page.goBack();
  await expect(status).toHaveAttribute("aria-sort", "descending");
  expect(await rowNames(page, locale)).toEqual(sorted);
  // A fresh load; the account menu below is clicked once it answers.
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sources?filter=attention&q=app&sort=-status`,
  );
  await expect(status).toHaveAttribute("aria-sort", "descending");

  // A language switch refreshes the page: the URL and the view stay.
  const other: Locale = locale === "de" ? "en" : "de";
  await page.getByTestId("account-menu").click();
  const menu = page.getByTestId("account-menu-popover");
  await menu.getByRole("radio", { name: LOCALE_NAMES[other] }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", other);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(
    sourcesUrl(seed.workspaceId, "?filter=attention&q=app&sort=-status"),
  );
  await expect(tiles(page, other).attention).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(list(page, other).rows).toHaveCount(
    // Railway apps and App Store sales both need attention and hold "app".
    2,
  );
});

test("by the keyboard alone: header, tiles, search, rows; tiles toggle with Space and Enter; the focus stays and shows", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  // Hydrated (tiles answer) before the first key.
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sources`,
    tiles(page, locale).all,
  );
  const focused = () =>
    page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      return {
        name:
          element?.getAttribute("aria-label") ??
          element?.textContent?.trim() ??
          "",
        role: element?.getAttribute("role") ?? element?.tagName.toLowerCase(),
        visible: element?.matches(":focus-visible") ?? false,
      };
    });
  // Start at the title, as a reader would after the skip link.
  await page
    .getByRole("heading", { level: 1, name: shell(locale).items.sources })
    .click();
  const header = page.locator('[data-slot="page-header"]');
  const tile = tiles(page, locale);

  await page.keyboard.press("Tab");
  await expect(header.getByRole("link", { name: t.addSource })).toBeFocused();
  expect((await focused()).visible).toBe(true);
  for (const next of [tile.all, tile.healthy, tile.attention, tile.setup]) {
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
    expect((await focused()).visible).toBe(true);
  }
  await page.keyboard.press("Tab");
  await expect(search(page, locale)).toBeFocused();
  // The sort buttons of the headers, then the first row's link and menu.
  const table = list(page, locale).table;
  for (const column of [t.columns.name, t.columns.status]) {
    await page.keyboard.press("Tab");
    await expect(
      table.getByRole("button", { name: column, exact: true }),
    ).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(
    table.getByRole("button", { name: t.columns.lastSuccess, exact: true }),
  ).toBeFocused();
  const first = list(page, locale).rows.first();
  await page.keyboard.press("Tab");
  await expect(first.getByRole("link")).toBeFocused();
  expect((await focused()).visible).toBe(true);
  await page.keyboard.press("Tab");
  await expect(first.getByRole("button")).toBeFocused();
  expect((await focused()).visible).toBe(true);

  // Tiles: Space and Enter toggle; the focus stays on the tile.
  await page.keyboard.press("Shift+Tab");
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("Shift+Tab");
  await expect(tile.attention).toBeFocused();
  await page.keyboard.press("Space");
  await expect(tile.attention).toHaveAttribute("aria-pressed", "true");
  await expect(tile.attention).toBeFocused();
  await expect(list(page, locale).rows).toHaveCount(CONNECTED_COUNTS.attention);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(tile.healthy).toHaveAttribute("aria-pressed", "true");
  await expect(tile.healthy).toBeFocused();
  await expect(list(page, locale).rows).toHaveCount(CONNECTED_COUNTS.healthy);
  await page.keyboard.press("Enter");
  await expect(tile.all).toHaveAttribute("aria-pressed", "true");

  // Search typed and cleared by the keyboard; the focus stays in it.
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("Tab");
  await expect(search(page, locale)).toBeFocused();
  await page.keyboard.type("railway");
  await expect(list(page, locale).rows).toHaveCount(1);
  await expect(search(page, locale)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search(page, locale)).toHaveValue("");
  await expect(search(page, locale)).toBeFocused();
  await expect(list(page, locale).rows).toHaveCount(CONNECTED_COUNTS.all);

  // Enter on a row's link opens the source.
  await page.keyboard.type("railway");
  await expect(list(page, locale).rows).toHaveCount(1);
  for (let i = 0; i < 5; i += 1) await page.keyboard.press("Tab");
  await expect(list(page, locale).rows.first().getByRole("link")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`,
  );
});

test("500 sources: pages of 50, sorted across all, filtered and searched quickly", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into connections
        (workspace_id, connector_id, name, setup_pending, config,
         credentials_encrypted)
      select ${workspaceId}, 'demo', 'Source ' || lpad(i::text, 3, '0'),
        i % 10 = 0, ${sql.json({})}, ${Buffer.from("not-a-real-envelope")}
      from generate_series(1, 500) as i`;
    await sql`
      insert into connection_state
        (connection_id, workspace_id, last_success_at, next_due_at,
         auth_state, consecutive_failures)
      select id, workspace_id, now() - interval '1 hour',
        now() + interval '10 years',
        case when name like '%7' then 'outage' else 'ok' end, 0
      from connections where workspace_id = ${workspaceId}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  const t = text(locale);
  const started = Date.now();
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/sources`,
    tiles(page, locale).all,
  );
  const { rows } = list(page, locale);
  // Pages of 50, sorted across all 500.
  await expect(rows).toHaveCount(50);
  const pages = page.getByRole("navigation", { name: t.pagesLabel });
  await expect(pages).toContainText(
    fill(t.range, { from: 1, to: 50, total: 500 }),
  );
  await expect(tiles(page, locale).all).toContainText("500");
  const loaded = Date.now() - started;
  const firstName = () =>
    rows
      .first()
      .getByRole("link")
      .evaluate((link) => {
        const copy = link.cloneNode(true) as Element;
        for (const hidden of copy.querySelectorAll('[aria-hidden="true"]'))
          hidden.remove();
        return copy.textContent;
      });
  expect(await firstName()).toBe("Source 001");

  // Page 10, in place.
  await pages.getByRole("link", { name: fill(t.page, { page: 10 }) }).click();
  await expect(page).toHaveURL(sourcesUrl(workspaceId, "?page=10"));
  await expect(pages).toContainText(
    fill(t.range, { from: 451, to: 500, total: 500 }),
  );
  expect(await firstName()).toBe("Source 451");

  /** Presses tile `index` in the page and times it until the first row is `name`. */
  const timed = (index: number, name: string) =>
    page.evaluate(
      async ([index, name]) => {
        const first = () => {
          const link = document.querySelector(
            'tbody [data-slot="data-table-row"] [data-slot="data-table-link"]',
          );
          const copy = link?.cloneNode(true) as Element | undefined;
          copy
            ?.querySelectorAll('[aria-hidden="true"]')
            .forEach((hidden) => hidden.remove());
          return copy?.textContent;
        };
        const start = performance.now();
        [
          ...document.querySelectorAll<HTMLButtonElement>(
            "button[aria-pressed]",
          ),
        ][index]!.click();
        // One generous limit: a hang fails, a slow runner does not.
        while (first() !== name) {
          if (performance.now() - start > 15_000)
            throw new Error(`no "${name}" after 15 s`);
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        return Math.round(performance.now() - start);
      },
      [index, name] as const,
    );
  // Source …7 is in an outage and every tenth an unfinished setup
  // (#1191): 100 of them, from page 1 again.
  const filtering = await timed(2, "Source 007");
  // The point: never more than a page of rows in the document.
  expect(
    await page.locator('tbody [data-slot="data-table-row"]').count(),
  ).toBeLessThanOrEqual(50);
  await expect(rows).toHaveCount(50);
  await expect(page).toHaveURL(sourcesUrl(workspaceId, "?filter=attention"));
  // "Source 1" … ending in 7 or 0: 100, 107, 110, 117, …, 190, 197.
  const started2 = Date.now();
  await search(page, locale).fill("source 1");
  await expect(rows).toHaveCount(20);
  const searching = Date.now() - started2;
  await search(page, locale).fill("");
  const all = await timed(0, "Source 001");
  expect(
    await page.locator('tbody [data-slot="data-table-row"]').count(),
  ).toBeLessThanOrEqual(50);
  // Recorded, not asserted (locally under 100 ms; about 250 ms at 6x CPU
  // throttling): a loaded runner must not fail the journey.
  testInfo.annotations.push({
    type: "timing",
    description: `load ${loaded} ms, tile ${filtering} ms, search ${searching} ms (with Playwright's polling), back to all ${all} ms`,
  });
});

test("a workspace without sources shows the empty state with Add source", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  const content = page.getByTestId("content");
  await expect(list(page, locale).table).toBeVisible();
  await expect(content.getByText(t.emptyTitle, { exact: true })).toBeVisible();
  await expect(
    content
      .locator('[data-slot="data-table-empty"]')
      .getByRole("link", { name: t.addSource }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/connections/new`);
  await expect(tiles(page, locale).group).toHaveCount(0);
  await expect(search(page, locale)).toHaveCount(0);
});
