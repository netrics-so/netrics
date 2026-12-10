import { expect, test, type Page } from "@playwright/test";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { seedDataWorkspace } from "./visual/data-seed.ts";

/**
 * The Sync health page (spec "Sync health", plan Task 11): its menu item
 * and the old sources#sync anchor lead there; the tiles, the result and
 * source filters and the page number are URL state (linkable, kept on
 * reload, undone by Back); a page or source typed by hand is clamped by
 * redirect (Review Focus 2 and 4); filtered-empty, an empty workspace
 * with and without connections:create (Review Focus 3), and a row's link.
 */

const text = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .syncHealth as typeof sourcesEn.sources.syncHealth;
const shell = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;

const syncUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/sync${query}`;

/** The runs table and its data rows (those with a result). */
function runs(page: Page, locale: Locale) {
  const t = text(locale);
  const table = page.getByRole("table", { name: t.tableLabel });
  const result = new RegExp(
    `^(${t.results.succeeded}|${t.results.failed}|${t.results.running})$`,
  );
  return {
    table,
    rows: table.getByRole("row").filter({ has: page.getByText(result) }),
  };
}

function tiles(page: Page, locale: Locale) {
  const t = text(locale);
  const group = page.getByRole("group", { name: t.tilesLabel });
  const tile = (label: string) =>
    group.getByRole("button", { name: new RegExp(`^${label}`) });
  return {
    group,
    runs: tile(t.tiles.runs),
    failed: tile(t.tiles.failed),
    succeeded: tile(t.tiles.succeeded),
  };
}

function pagination(page: Page, locale: Locale) {
  return page.getByRole("navigation", { name: text(locale).pagesLabel });
}

const range = (locale: Locale, from: number, to: number, total: number) =>
  fill(text(locale).range, { from, to, total });

test("the menu item opens …/sync and is marked current", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await page.getByTestId("area-data").click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/sources`);
  await page.getByTestId("nav-syncHealth").click();
  await expect(page).toHaveURL(syncUrl(workspaceId));
  await expect(page.getByTestId("nav-syncHealth")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByTestId("nav-sources")).not.toHaveAttribute(
    "aria-current",
  );
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: shell(locale).items.syncHealth,
    }),
  ).toBeVisible();
});

test("…/sources#sync lands on …/sync", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await page.goto(`/workspaces/${workspaceId}/sources#sync`);
  await expect(page).toHaveURL(syncUrl(workspaceId));
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: shell(locale).items.syncHealth,
    }),
  ).toBeVisible();
});

test("the Failed tile filters the table, is pressed, and the URL has result=failed; pressing it again clears", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
  const tile = tiles(page, locale);
  const { rows } = runs(page, locale);
  await expect(tile.runs).toHaveAttribute("aria-pressed", "true");
  await expect(tile.failed).toHaveAttribute("aria-pressed", "false");
  await expect(tile.failed).toContainText(String(seed.runs.last24Hours.failed));
  await expect(rows).toHaveCount(25);

  await tile.failed.click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?result=failed"));
  await expect(tile.failed).toHaveAttribute("aria-pressed", "true");
  await expect(tile.runs).toHaveAttribute("aria-pressed", "false");
  await expect(rows).toHaveCount(seed.runs.failed);
  for (const row of await rows.all())
    await expect(row).toContainText(t.results.failed);
  // The focus stays on the tile through the navigation.
  await expect(tile.failed).toBeFocused();

  await tile.failed.click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId));
  await expect(tile.failed).toHaveAttribute("aria-pressed", "false");
  await expect(tile.runs).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(25);
});

test("filtering by a source and reloading keeps the filter", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
  const source = page.getByRole("combobox", { name: t.sourceFilter });
  await expect(source).toContainText(t.allSources);
  await source.click();
  await page.getByRole("option", { name: seed.names.failing }).click();
  await expect(page).toHaveURL(
    syncUrl(seed.workspaceId, `?source=${seed.connectionIds.failing}`),
  );
  const { rows } = runs(page, locale);
  await expect(rows).toHaveCount(25);
  for (const row of await rows.all())
    await expect(row).toContainText(seed.names.failing);
  await expect(pagination(page, locale)).toContainText(
    range(locale, 1, 25, 30),
  );

  await page.reload();
  await expect(source).toContainText(seed.names.failing);
  await expect(page).toHaveURL(
    syncUrl(seed.workspaceId, `?source=${seed.connectionIds.failing}`),
  );
  await expect(rows.first()).toContainText(seed.names.failing);
  await expect(pagination(page, locale)).toContainText(
    range(locale, 1, 25, 30),
  );
});

test("page 2 by the pagination, Back returns to page 1", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
  const pages = pagination(page, locale);
  await expect(pages).toContainText(range(locale, 1, 25, 60));
  await pages.getByRole("link", { name: fill(t.page, { page: 2 }) }).click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?page=2"));
  await expect(pages).toContainText(range(locale, 26, 50, 60));
  await expect(
    pages.getByRole("link", { name: fill(t.page, { page: 2 }) }),
  ).toHaveAttribute("aria-current", "page");

  await page.goBack();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId));
  await expect(pages).toContainText(range(locale, 1, 25, 60));
});

test("?page=999 shows the last page", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, { locale });
  await page.goto(`/workspaces/${seed.workspaceId}/sync?page=999`);
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?page=3"));
  await expect(pagination(page, locale)).toContainText(
    range(locale, 51, 60, 60),
  );
  await expect(runs(page, locale).rows).toHaveCount(10);

  // Typed by hand: garbage is the first page, and a source that is not
  // one of the workspace's is dropped, the other filters kept.
  await page.goto(`/workspaces/${seed.workspaceId}/sync?page=abc`);
  await expect(pagination(page, locale)).toContainText(
    range(locale, 1, 25, 60),
  );
  await page.goto(
    `/workspaces/${seed.workspaceId}/sync?result=failed&source=00000000-0000-4000-8000-000000000000`,
  );
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?result=failed"));
  await expect(runs(page, locale).rows).toHaveCount(seed.runs.failed);
});

test('a result filter with no runs shows "No runs match" and Clear filters', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  // The source whose setup was never finished has no runs at all.
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/sync?result=failed&source=${seed.connectionIds.pending}`,
  );
  const { table, rows } = runs(page, locale);
  // The empty state sits in the table's frame, under its header row.
  const content = page.getByTestId("content");
  await expect(table).toBeVisible();
  await expect(content.getByText(t.filteredTitle)).toBeVisible();
  await expect(rows).toHaveCount(0);
  await content.getByRole("link", { name: t.clearFilters }).click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId));
  await expect(rows).toHaveCount(25);
  await expect(tiles(page, locale).runs).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a workspace without sources shows the empty state with Add source (hidden without connections:create)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/sync`);
  const content = page.getByTestId("content");
  await expect(runs(page, locale).table).toBeVisible();
  await expect(content.getByText(t.noSourcesTitle)).toBeVisible();
  const add = content.getByRole("link", { name: t.addSource });
  await expect(add).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/connections/new`,
  );
  // Nothing to count or filter yet.
  await expect(tiles(page, locale).group).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: t.sourceFilter }),
  ).toHaveCount(0);

  await becomeViewer(workspaceId);
  await page.reload();
  await expect(content.getByText(t.noSourcesTitle)).toBeVisible();
  await expect(add).toHaveCount(0);
});

test("a row opens the source's Sync tab", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, { locale });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
  const row = runs(page, locale).rows.first();
  await expect(row).toContainText(seed.names.healthy);
  await row.getByRole("link", { name: new RegExp(seed.names.healthy) }).click();
  // The connection page gets its tabs in Task 14; until then the URL.
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${seed.workspaceId}/connections/${seed.connectionIds.healthy}?tab=sync`,
  );
});
