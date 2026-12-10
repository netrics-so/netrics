import { expect, test, type Page } from "@playwright/test";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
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
 */

const text = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectedList as typeof sourcesEn.sources.connectedList;
const shell = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;
const workspace = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn;

const sourcesUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/sources${query}`;

/** The table and its source rows (those with a link). */
function list(page: Page, locale: Locale) {
  const table = page.getByRole("table", { name: text(locale).tableLabel });
  return {
    table,
    rows: table.getByRole("row").filter({ has: page.getByRole("link") }),
    row: (name: string) =>
      table
        .getByRole("row")
        .filter({ has: page.getByRole("link", { name, exact: true }) }),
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

/** The rows' names in order (the connector marks beside them are hidden). */
const rowNames = (page: Page, locale: Locale) =>
  list(page, locale)
    .rows.getByRole("link")
    .evaluateAll((links) =>
      links.map((link) => {
        const copy = link.cloneNode(true) as Element;
        for (const hidden of copy.querySelectorAll('[aria-hidden="true"]'))
          hidden.remove();
        return copy.textContent;
      }),
    );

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
  const name = list(page, locale)
    .row(wide)
    .locator('[data-slot="data-table-name"]')
    .getByText(wide, { exact: true });
  await name.hover();
  await expect(name).toHaveAttribute("title", wide);
  expect(
    await name.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(list(page, locale).row(wide)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("the Needs attention tile shows only failing sources; a search with no match offers Clear filters", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const tile = tiles(page, locale);
  const { rows, row } = list(page, locale);
  const toolbar = page.getByRole("search", { name: t.toolbarLabel });
  await expect(tile.all).toHaveAttribute("aria-pressed", "true");
  await expect(tile.all).toContainText(String(CONNECTED_COUNTS.all));
  await expect(rows).toHaveCount(CONNECTED_COUNTS.all);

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
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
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
  // Enter goes nowhere (it shows the reason, as a tap does).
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

test("at 375 px a row shows name, status and menu", async ({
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
  // One line: name, status and menu side by side.
  const [a, b, c] = await Promise.all(
    [link, status, menu].map(async (part) => (await part.boundingBox())!),
  );
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
  expect(Math.abs(middle(a!) - middle(b!))).toBeLessThan(16);
  expect(Math.abs(middle(b!) - middle(c!))).toBeLessThan(16);
  expect(a!.x).toBeLessThan(b!.x);
  expect(b!.x).toBeLessThan(c!.x);
  // The other columns wait for wider screens.
  await expect(
    list(page, locale).table.getByRole("columnheader", {
      name: t.columns.lastSuccess,
    }),
  ).toBeHidden();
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
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const { table, rows } = list(page, locale);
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
  const attention = [seed.names.failing, seed.connected!.names.outage];
  const first = await rowNames(page, locale);
  expect(new Set(first.slice(0, 2))).toEqual(new Set(attention));

  await list(page, locale)
    .row(seed.names.healthy)
    .getByRole("link", { name: seed.names.healthy })
    .click();
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`,
  );
});

test("a disconnect's result is told once and leaves the URL; an OAuth failure stays a banner", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/sources?disconnected=revoked&provider=google&filter=setup`,
  );
  const told = page.getByText(fill(t.notices.disconnected, { name: "Google" }));
  await expect(told.first()).toBeVisible();
  await expect(page).toHaveURL(sourcesUrl(workspaceId, "?filter=setup"));
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: shell(locale).items.sources }),
  ).toBeVisible();
  await expect(told).toHaveCount(0);

  await gotoReady(page, `/workspaces/${workspaceId}/sources?oauth=denied`);
  await expect(
    page.getByText(fill(t.notices.oauthFailed, { name: "Google" })),
  ).toBeVisible();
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
