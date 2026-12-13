import { expect, test, type Locator, type Page } from "@playwright/test";

import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { layoutBeforeAndAfterHydration } from "./support/first-paint.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import {
  givesWayProblems,
  tableReport,
  widthProblems,
} from "./support/table-layout.ts";
import { seedDataWorkspace } from "./visual/data-seed.ts";

/**
 * DataTable column widths on the pages that showed #1109 and in the
 * gallery, measured in the browser: no text cut while a short column
 * keeps spare width, the name at least a quarter of the table, headers
 * on at most two lines, nothing clipped; every value still shown when a
 * column gives way (as a "Header: value" line); and the layout the
 * server sends is the layout after hydration (no shift).
 */

const sources = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources as typeof sourcesEn.sources;
const gallery = (locale: Locale) =>
  (locale === "de" ? galleryDe : galleryEn).gallery
    .tables as typeof galleryEn.gallery.tables;

const WIDE = [1024, 1330, 1600];
const ALL_WIDTHS = [768, 1024, 1160, 1330, 1600];
const data = (locale: Locale) =>
  (locale === "de" ? dataDe : dataEn).data.list as typeof dataEn.data.list;

async function seeded(page: Page, locale: Locale) {
  const seed = await seedDataWorkspace(page, {
    locale,
    connected: true,
    data: true,
  });
  await page.clock.setFixedTime(seed.clock);
  return seed;
}

const syncTable = (page: Page, locale: Locale) =>
  page.getByRole("table", { name: sources(locale).syncHealth.tableLabel });
const connectedTable = (page: Page, locale: Locale) =>
  page.getByRole("table", { name: sources(locale).connectedList.tableLabel });

async function showSync(page: Page, workspaceId: string, locale: Locale) {
  await page.goto(`/workspaces/${workspaceId}/sync?range=7d`);
  const table = syncTable(page, locale);
  // The rows, not the loading skeleton.
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.getByRole("row").nth(5)).toBeAttached();
  await expect(
    table.locator('[data-slot="data-table-link"]').first(),
  ).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  return table;
}

async function showConnected(page: Page, workspaceId: string, locale: Locale) {
  await page.goto(`/workspaces/${workspaceId}/sources`);
  const table = connectedTable(page, locale);
  // The rows, not the loading skeleton.
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.getByRole("row").nth(5)).toBeAttached();
  await expect(
    table.locator('[data-slot="data-table-link"]').first(),
  ).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  return table;
}

/** Arrow keys to an open list's option, then Enter to choose it. */
async function chooseByKeyboard(page: Page, option: Locator) {
  for (let step = 0; step < 12; step++) {
    if (
      await option.evaluate(
        (node) =>
          node === document.activeElement ||
          node.hasAttribute("data-highlighted"),
      )
    )
      break;
    await page.keyboard.press("ArrowDown");
  }
  await page.keyboard.press("Enter");
}

test("Sync health, the Connected list and the Data lists give the width to the names and text, and give way no earlier than they must (768, 1024, 1160, 1330, 1600 px)", async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const locale = testInfo.project.name as Locale;
  const seed = await seeded(page, locale);
  const showData = async (section: "" | "?section=models", tab: string) => {
    await page.goto(`/workspaces/${seed.workspaceId}/data${section}`);
    const table = page.getByRole("table", { name: tab, exact: true });
    await expect(table).not.toHaveAttribute("aria-busy", "true");
    await expect(
      table.locator('[data-slot="data-table-link"]').first(),
    ).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    return table;
  };
  for (const width of ALL_WIDTHS) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, show] of [
      ["Sync health", () => showSync(page, seed.workspaceId, locale)],
      ["Connected list", () => showConnected(page, seed.workspaceId, locale)],
      ["Data: tables", () => showData("", data(locale).tabs.datasets)],
      [
        "Data: models",
        () => showData("?section=models", data(locale).tabs.models),
      ],
    ] as const) {
      const table = await show();
      expect(
        widthProblems(await tableReport(table)),
        `${name} at ${width}px`,
      ).toEqual([]);
      expect(await givesWayProblems(table), `${name} at ${width}px`).toEqual(
        [],
      );
    }
  }
});

test("a sortable column that gave way: its header has no focus stop, and the Sort by control sorts by it by keyboard (375 px)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = sources(locale).connectedList;
  const seed = await seeded(page, locale);
  await page.setViewportSize({ width: 375, height: 900 });
  const table = await showConnected(page, seed.workspaceId, locale);
  // No visually hidden element can take the focus.
  const hiddenFocusable = await table.evaluate((element) =>
    [
      ...element
        .closest('[data-slot="data-table"]')!
        .querySelectorAll<HTMLElement>("a[href], button, [tabindex]"),
    ]
      .filter((node) => node.tabIndex >= 0 && node.getClientRects().length)
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width <= 2 || rect.height <= 2;
      })
      .map((node) => node.outerHTML.slice(0, 80)),
  );
  expect(hiddenFocusable).toEqual([]);
  const sortBy = page.getByRole("combobox", { name: t.sortBy.label });
  await expect(sortBy).toBeVisible();
  await sortBy.focus();
  await page.keyboard.press("Enter");
  const option = page.getByRole("option", {
    name: `${t.columns.lastSuccess}, ${t.sortBy.descending}`,
  });
  await expect(option).toBeVisible();
  await chooseByKeyboard(page, option);
  await expect(sortBy).toContainText(
    `${t.columns.lastSuccess}, ${t.sortBy.descending}`,
  );
  await expect(page).toHaveURL(/[?&]sort=-lastSuccess(&|$)/);
});

test("the Sort by control appears with the columns that gave way and goes with them, by keyboard (768 and 1330 px, gallery)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = gallery(locale);
  await page.setViewportSize({ width: 768, height: 900 });
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const table = page.getByRole("table", { name: t.label, exact: true });
  await table.scrollIntoViewIfNeeded();
  const frame = page.getByTestId("gallery-table-sources").locator("..");
  const sortBy = frame
    .locator('[data-slot="data-table-sort-by"]')
    .getByRole("combobox", { name: t.sortBy.label });
  // 768 px: Last sync and Project (low) gave way, so the control shows.
  await expect(sortBy).toBeVisible();
  await sortBy.focus();
  await page.keyboard.press("Enter");
  const option = page.getByRole("option", {
    name: `${t.lastSync}, ${t.sortBy.ascending}`,
  });
  await expect(option).toBeVisible();
  await chooseByKeyboard(page, option);
  await expect(sortBy).toContainText(`${t.lastSync}, ${t.sortBy.ascending}`);
  await expect(
    table.getByRole("columnheader", { name: t.lastSync }),
  ).toHaveAttribute("aria-sort", "ascending");
  // 1330 px: every column is a column again; no control, sort buttons in
  // the headers.
  await page.setViewportSize({ width: 1330, height: 900 });
  await expect(sortBy).toBeHidden();
  await table
    .getByRole("columnheader", { name: t.lastSync })
    .getByRole("button")
    .focus();
  await page.keyboard.press("Enter");
  await expect(
    table.getByRole("columnheader", { name: t.lastSync }),
  ).toHaveAttribute("aria-sort", "descending");
});

test("the Connected list gives the names the width first: while a name is cut, Connector keeps its least width and a long header wraps (1160 and 1330 px)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = sources(locale).connectedList.columns;
  const seed = await seeded(page, locale);
  for (const width of [1160, 1330]) {
    await page.setViewportSize({ width, height: 1000 });
    const report = await tableReport(
      await showConnected(page, seed.workspaceId, locale),
    );
    expect(report.layout).toBe("columns");
    expect(report.nameFirst).toBe(true);
    const primary = report.columns.find((column) => column.kind === "primary")!;
    // Only while a name is cut: then nothing else keeps width it could
    // give the name (whatever the seed's names are).
    if (!primary.cutNow) continue;
    // Connector (low priority) may have given way in a longer language;
    // while it is a column, it keeps no more than its least width.
    const connector = report.columns.find(
      (column) => column.name === t.connector,
    );
    if (connector)
      expect(connector.width, `${width}px`).toBeLessThanOrEqual(
        connector.least + 2,
      );
    // A header longer than its one-line cap (7 rem of text) wraps
    // rather than take width from the name ("Nächste Synchronisierung").
    for (const column of report.columns)
      if (column.kind === "content" && !column.headerFits)
        expect(column.headerLines, `${column.name} at ${width}px`).toBe(2);
    // The name has more than its floor (12 rem or a quarter). (Since
    // #1140 the time columns hold their longest words, 8.75 rem each:
    // at 1160 px that leaves the name about 22 px above its floor.)
    expect(primary.width, `${width}px`).toBeGreaterThan(
      Math.max(192, report.width / 4) + 8,
    );
  }
});

test("the gallery's tables keep the rule at 1024, 1330 and 1600 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = gallery(locale);
  for (const width of WIDE) {
    await page.setViewportSize({ width, height: 1000 });
    await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
    for (const name of [
      t.label,
      t.widthsLabel,
      t.describedLabel,
      t.timedLabel,
    ]) {
      const table = page.getByRole("table", { name, exact: true });
      await table.scrollIntoViewIfNeeded();
      expect(
        widthProblems(await tableReport(table)),
        `${name} at ${width}px`,
      ).toEqual([]);
    }
  }
});

test("a column that gives way still shows its value: Sync health's mode and rows, the Connected list's next sync (768 and 1024 px)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = sources(locale);
  const seed = await seeded(page, locale);
  for (const width of [768, 1024]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [show, names] of [
      [showSync, [t.syncHealth.columns.mode, t.syncHealth.columns.rows]],
      [showConnected, [t.connectedList.columns.nextSync]],
    ] as const) {
      const table = await show(page, seed.workspaceId, locale);
      const shown = await table.evaluate(
        (element, headers) => {
          const visible = (node: Element) => {
            const rect = node.getBoundingClientRect();
            return (
              rect.width > 2 &&
              getComputedStyle(node).position !== "absolute" &&
              getComputedStyle(node).display !== "none"
            );
          };
          const asColumn = (header: string) =>
            [...element.querySelectorAll("thead th")].some(
              (th) =>
                visible(th) &&
                (
                  th.querySelector('[data-slot="data-table-header-label"]') ??
                  th
                ).textContent?.trim() === header,
            );
          const rows = [
            ...element.querySelectorAll('tbody [data-slot="data-table-row"]'),
          ];
          // Not a column: every row says "Header: value" where it can be seen.
          return headers.map((header) =>
            asColumn(header)
              ? "column"
              : rows.every((row) =>
                    [
                      ...row.querySelectorAll(
                        '[data-slot="data-table-secondary-item"]',
                      ),
                    ].some(
                      (item) =>
                        visible(item) &&
                        (item as HTMLElement).innerText.startsWith(
                          `${header}:`,
                        ),
                    ),
                  )
                ? "line"
                : `missing (${rows.length} rows; first: ${(rows[0] as HTMLElement | undefined)?.innerText.slice(0, 80)})`,
          );
        },
        [...names],
      );
      for (const entry of shown)
        expect(entry, `${names.join(", ")} at ${width}px`).not.toMatch(
          /^missing/,
        );
    }
  }
});

test("the server sends the layout the table keeps after hydration (768 and 1024 px)", async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const locale = testInfo.project.name as Locale;
  const seed = await seeded(page, locale);
  for (const width of [768, 1024]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [path, label] of [
      [
        `/workspaces/${seed.workspaceId}/sync?range=7d`,
        sources(locale).syncHealth.tableLabel,
      ],
      [
        `/workspaces/${seed.workspaceId}/sources`,
        sources(locale).connectedList.tableLabel,
      ],
    ] as const) {
      const { before, after } = await layoutBeforeAndAfterHydration(
        page,
        path,
        label,
      );
      expect(before, `${path} at ${width}px`).not.toBeNull();
      expect(after, `${path} at ${width}px`).toEqual(before);
    }
  }
});
