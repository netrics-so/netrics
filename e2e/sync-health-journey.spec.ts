import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { clientRendered } from "./support/client-rendered.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { seedDataWorkspace, type SeedRange } from "./visual/data-seed.ts";

/**
 * The Sync health page (spec "Sync health", plan Task 11): its menu item
 * and the old sources#sync anchor lead there; one period governs the
 * tiles and the table, so a pressed tile's figure is the table's total
 * in every period; the period, result and source filters and the page
 * are URL state (linkable, kept on reload, undone by Back); a page or
 * source typed by hand is clamped by redirect (Review Focus 2 and 4);
 * a change keeps the shown table while the next loads; filtered-empty,
 * an empty workspace with and without connections:create (Review Focus
 * 3), a row's link, a long name cut with its title (Review Focus 1), and
 * "Try again" fetching the page again after a failure.
 */

const text = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .syncHealth as typeof sourcesEn.sources.syncHealth;
const shell = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;
const states = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).workspace
    .routeStates as typeof workspaceEn.workspace.routeStates;

const syncUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/sync${query}`;

/** The page's query parameters, in any order. */
const query = (page: Page) =>
  Object.fromEntries(new URL(page.url()).searchParams);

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
    succeeded: tile(t.results.succeeded),
    failed: tile(t.results.failed),
    running: tile(t.results.running),
  };
}

function pagination(page: Page, locale: Locale) {
  return page.getByRole("navigation", { name: text(locale).pagesLabel });
}

const range = (locale: Locale, from: number, to: number, total: number) =>
  fill(text(locale).range, { from, to, total });

/** The toolbar's count, "11 runs" or "11 Läufe". */
const count = (locale: Locale, total: number) =>
  locale === "de"
    ? `${total} ${total === 1 ? "Lauf" : "Läufe"}`
    : `${total} ${total === 1 ? "run" : "runs"}`;

async function choose(page: Page, name: string, option: string) {
  await page.getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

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
  const day = seed.runs.byRange["24h"];
  await expect(tile.runs).toHaveAttribute("aria-pressed", "true");
  await expect(tile.failed).toHaveAttribute("aria-pressed", "false");
  await expect(tile.runs).toContainText(String(day.runs));
  await expect(rows).toHaveCount(day.runs);

  await tile.failed.click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?result=failed"));
  await expect(tile.failed).toHaveAttribute("aria-pressed", "true");
  await expect(tile.runs).toHaveAttribute("aria-pressed", "false");
  await expect(rows).toHaveCount(day.failed);
  for (const row of await rows.all())
    await expect(row).toContainText(t.results.failed);
  // The focus stays on the tile through the navigation.
  await expect(tile.failed).toBeFocused();

  await tile.failed.click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId));
  await expect(tile.failed).toHaveAttribute("aria-pressed", "false");
  await expect(tile.runs).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(day.runs);
});

test("one period governs tiles and table: a pressed tile's figure is the table's total in every period", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
  const tile = tiles(page, locale);
  const toolbar = page.getByRole("search", { name: t.toolbarLabel });
  await tile.failed.click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?result=failed"));
  // The seed's failures differ by period, so agreement is not luck.
  const failed = (r: SeedRange) => seed.runs.byRange[r].failed;
  expect(new Set([failed("24h"), failed("7d"), failed("30d")]).size).toBe(3);
  for (const period of ["24h", "7d", "30d"] as const) {
    if (period !== "24h") {
      await choose(page, t.rangeFilter, t.ranges[period]);
      await expect
        .poll(() => query(page))
        .toEqual({
          range: period,
          result: "failed",
        });
    }
    await expect(tile.failed).toHaveAttribute("aria-pressed", "true");
    await expect(tile.failed).toContainText(String(failed(period)));
    await expect(toolbar).toContainText(count(locale, failed(period)));
    await expect(pagination(page, locale)).toContainText(
      range(locale, 1, failed(period), failed(period)),
    );
  }
  // Every result has its tile: Running too.
  await tile.running.click();
  await expect
    .poll(() => query(page))
    .toEqual({
      range: "30d",
      result: "running",
    });
  await expect(tile.running).toHaveAttribute("aria-pressed", "true");
  await expect(runs(page, locale).rows).toHaveCount(
    seed.runs.byRange["30d"].running,
  );
});

test("filtering by a source and reloading keeps the filter", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const ids = seed.connectionIds!;
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
  const source = page.getByRole("combobox", { name: t.sourceFilter });
  await expect(source).toContainText(t.allSources);
  await choose(page, t.sourceFilter, seed.names.failing);
  await expect(page).toHaveURL(
    syncUrl(seed.workspaceId, `?source=${ids.failing}`),
  );
  const { rows } = runs(page, locale);
  const figures = seed.runs.bySource.failing["24h"];
  await expect(rows).toHaveCount(figures.runs);
  for (const row of await rows.all())
    await expect(row).toContainText(seed.names.failing);
  // The tiles count the chosen source.
  await expect(tiles(page, locale).runs).toContainText(String(figures.runs));

  await page.reload();
  await expect(source).toContainText(seed.names.failing);
  await expect(page).toHaveURL(
    syncUrl(seed.workspaceId, `?source=${ids.failing}`),
  );
  await expect(rows).toHaveCount(figures.runs);
  await expect(rows.first()).toContainText(seed.names.failing);
});

test("pages by the pagination replace the entry: after two pages one Back leaves the list (#1239)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const total = seed.runs.byRange["7d"].runs;
  // The page the reader came from.
  await gotoReady(page, `/workspaces/${seed.workspaceId}`);
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync?range=7d`);
  const pages = pagination(page, locale);
  const pageLink = (n: number) =>
    pages.getByRole("link", { name: fill(t.page, { page: n }) });
  await expect(pages).toContainText(range(locale, 1, 25, total));
  await pageLink(2).click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?range=7d&page=2"));
  await expect(pages).toContainText(range(locale, 26, 50, total));
  await expect(pageLink(2)).toHaveAttribute("aria-current", "page");
  await pageLink(1).click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?range=7d"));
  await expect(pages).toContainText(range(locale, 1, 25, total));

  // One Back leaves the list, however many pages were turned.
  await page.goBack();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${seed.workspaceId}`);
});

test("?page=999 shows the last page", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, { locale });
  const total = seed.runs.byRange["7d"].runs;
  const last = Math.ceil(total / 25);
  await page.goto(`/workspaces/${seed.workspaceId}/sync?range=7d&page=999`);
  await expect(page).toHaveURL(
    syncUrl(seed.workspaceId, `?range=7d&page=${last}`),
  );
  await expect(pagination(page, locale)).toContainText(
    range(locale, (last - 1) * 25 + 1, total, total),
  );
  await expect(runs(page, locale).rows).toHaveCount(total - (last - 1) * 25);

  // Typed by hand: garbage is the default, and a source that is not one
  // of the workspace's is dropped, the other filters kept.
  await page.goto(`/workspaces/${seed.workspaceId}/sync?page=abc&range=1y`);
  await expect(runs(page, locale).rows).toHaveCount(
    seed.runs.byRange["24h"].runs,
  );
  await page.goto(
    `/workspaces/${seed.workspaceId}/sync?result=failed&source=00000000-0000-4000-8000-000000000000`,
  );
  await expect(page).toHaveURL(syncUrl(seed.workspaceId, "?result=failed"));
  await expect(runs(page, locale).rows).toHaveCount(
    seed.runs.byRange["24h"].failed,
  );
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
    `/workspaces/${seed.workspaceId}/sync?result=failed&source=${seed.connectionIds!.pending}`,
  );
  const { table, rows } = runs(page, locale);
  // The empty state sits in the table's frame, under its header row.
  const content = page.getByTestId("content");
  await expect(table).toBeVisible();
  await expect(content.getByText(t.filteredTitle)).toBeVisible();
  await expect(rows).toHaveCount(0);
  await content.getByRole("link", { name: t.clearFilters }).click();
  await expect(page).toHaveURL(syncUrl(seed.workspaceId));
  await expect(rows).toHaveCount(seed.runs.byRange["24h"].runs);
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
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}?tab=sync`,
  );
  // The Sync tab: the source's own runs, the newest first, in its table.
  const page_ = (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectionPage as typeof sourcesEn.sources.connectionPage;
  await expect(
    page
      .getByRole("navigation", { name: page_.tabsLabel })
      .locator('[aria-current="page"]'),
  ).toHaveText(page_.tabs.sync);
  const own = page.getByRole("table", { name: page_.sync.runsTableLabel });
  await expect(
    own.getByRole("row").filter({ hasNot: page.getByRole("columnheader") }),
  ).toHaveCount(25);
  await expect(
    page.getByRole("region", { name: page_.sync.scheduleTitle }),
  ).toBeVisible();
});

test("a long source name is cut, with the whole name as its title", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
  const { table, rows } = runs(page, locale);
  const row = rows.filter({ hasText: seed.names.long }).first();
  const name = row
    .locator('[data-slot="data-table-name"]')
    .getByText(seed.names.long, { exact: true });
  // Point once the rows stop moving: support/client-rendered.ts (#1132).
  await clientRendered(table);
  await name.hover();
  await expect(name).toHaveAttribute("title", seed.names.long);
  // Cut: narrower than its text.
  expect(
    await name.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);
  // The source filter lists it whole.
  await page.getByRole("combobox", { name: t.sourceFilter }).click();
  await expect(
    page.getByRole("option", { name: seed.names.long, exact: true }),
  ).toBeVisible();
});

test("a filter or page change keeps the shown table, with a spinner, until the next one is ready", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sync?range=7d`);
  const { table, rows } = runs(page, locale);
  const spinner = page.getByRole("status").filter({ hasText: t.loading });
  // Every RSC request of the next view takes a moment.
  let slow = true;
  await page.route("**/*", async (route) => {
    if (slow && route.request().headers()["rsc"])
      await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });

  await tiles(page, locale).failed.click();
  await expect(spinner).toBeVisible();
  // Still the old table, not the loading skeleton.
  await expect(rows).toHaveCount(25);
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(rows).toHaveCount(seed.runs.byRange["7d"].failed);
  await expect(spinner).toHaveCount(0);

  await tiles(page, locale).runs.click();
  await expect(rows).toHaveCount(25);
  await pagination(page, locale)
    .getByRole("link", { name: fill(t.page, { page: 2 }) })
    .click();
  await expect(spinner).toBeVisible();
  await expect(pagination(page, locale)).toContainText(
    range(locale, 1, 25, seed.runs.byRange["7d"].runs),
  );
  await expect(pagination(page, locale)).toContainText(
    range(locale, 26, 50, seed.runs.byRange["7d"].runs),
  );
  slow = false;
});

test("Try again fetches the page again: after the API recovers, the runs show", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, { locale, runs: false });
  // A run the API cannot answer with (a negative row count fails its
  // response check): the page's data fails on the server, in this
  // workspace only.
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into sync_runs
        (workspace_id, connection_id, mode, requested_from, requested_to,
         attempt, status, started_at, finished_at, observations_written)
      values (${seed.workspaceId}, ${seed.connectionIds!.healthy},
        'incremental', now() - interval '1 hour', now(), 1, 'succeeded',
        now() - interval '1 minute', now(), -1)`;
    await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
    const title = page.getByRole("heading", {
      level: 1,
      name: states(locale).errorTitle,
    });
    await expect(title).toBeVisible();

    await sql`
      update sync_runs set observations_written = 0
      where workspace_id = ${seed.workspaceId}`;
    await page.getByRole("button", { name: states(locale).retry }).click();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: shell(locale).items.syncHealth,
      }),
    ).toBeVisible();
    await expect(runs(page, locale).rows).toHaveCount(1);
    await expect(title).toHaveCount(0);
  } finally {
    await sql.end({ timeout: 5 });
  }
});
