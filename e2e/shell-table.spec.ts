import { expect, test, type Locator, type Page } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { clientRendered } from "./support/client-rendered.ts";
import type { Locale } from "./support/labels.ts";
import { expectForcedColourTiles } from "./support/forced-colours.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { seedDataWorkspace } from "./visual/data-seed.ts";

/**
 * DataTable, Toolbar and Pagination of @netrics/ui in the gallery (spec
 * "Data table"): the row is one link and its menu a separate tab stop,
 * columns give way by width, search filters down to the filtered-empty
 * state and back, and the headers sort by keyboard.
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .tables as typeof galleryEn.gallery.tables;
}

async function openTables(page: Page, locale: Locale) {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const table = page.getByRole("table", {
    name: text(locale).label,
    exact: true,
  });
  await table.scrollIntoViewIfNeeded();
  return table;
}

const bodyRows = (table: ReturnType<Page["getByRole"]>) =>
  table.getByRole("rowgroup").nth(1).getByRole("row");

test.describe("data table", () => {
  test("Tab reaches the row link, then the row's menu button, then the next row", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const table = await openTables(page, locale);
    const first = table.getByRole("link", { name: t.sources.billing });
    await first.focus();
    await expect(first).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      table.getByRole("button", {
        name: t.menuLabel.replace("{name}", t.sources.billing),
      }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      table.getByRole("link", { name: t.sources.web }),
    ).toBeFocused();
  });

  test("Enter on the row link navigates, Enter on the menu button opens the menu and Escape returns focus to it", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    let table = await openTables(page, locale);
    await table.getByRole("link", { name: t.sources.billing }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/gallery\/page-frame\?source=billing$/);

    table = await openTables(page, locale);
    const menu = table.getByRole("button", {
      name: t.menuLabel.replace("{name}", t.sources.web),
    });
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: t.syncNow })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(menu).toBeFocused();
    await expect(page).toHaveURL(/\/gallery\?/);
  });

  test("clicking anywhere on a row follows its link, clicking the menu button does not", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    let table = await openTables(page, locale);
    // The menu button: the menu opens, the page stays.
    await table
      .getByRole("button", {
        name: t.menuLabel.replace("{name}", t.sources.crashes),
      })
      .click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/gallery\?/);

    // A plain cell (last sync), under the stretched link.
    const row = bodyRows(table).filter({ hasText: t.sources.crashes });
    // The pointer where the cell is: the row's stretched link takes it.
    const cell = await row.getByRole("cell").nth(3).boundingBox();
    if (!cell) throw new Error("the last sync cell has no box");
    await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
    await expect(page).toHaveURL(/\/gallery\/page-frame\?source=crashes$/);

    // A cut cell (project), above the link: a Cmd/Ctrl click opens the
    // row's page in a new tab, as anywhere else on the row, and a plain
    // click follows it.
    table = await openTables(page, locale);
    const project = bodyRows(table)
      .filter({ hasText: t.sources.uptime })
      .getByRole("cell", { name: t.projects.infrastructure, exact: true });
    const [opened] = await Promise.all([
      page.context().waitForEvent("page"),
      project.click({ modifiers: ["ControlOrMeta"] }),
    ]);
    await expect(opened).toHaveURL(/\/gallery\/page-frame\?source=uptime$/);
    await opened.close();
    await expect(page).toHaveURL(/\/gallery\?/);
    await project.click();
    await expect(page).toHaveURL(/\/gallery\/page-frame\?source=uptime$/);
  });

  test("where all columns do not fit the low priority ones give way to the row's line, at 375 px a row shows name, status and menu", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    /** Shown as a column: wider than a visually hidden cell. */
    const asColumn = async (name: string) =>
      ((await table.getByRole("columnheader", { name }).boundingBox())?.width ??
        0) > 2;
    await page.setViewportSize({ width: 1000, height: 900 });
    let table = await openTables(page, locale);
    for (const name of [t.rows, t.lastSync, t.project])
      expect(await asColumn(name), name).toBe(true);

    // 768 px: the frame is narrower than all columns need.
    await page.setViewportSize({ width: 768, height: 900 });
    table = await openTables(page, locale);
    expect(await asColumn(t.rows)).toBe(true);
    for (const low of [t.lastSync, t.project])
      expect(await asColumn(low), low).toBe(false);
    // Still a cell for assistive technology, and on the row's line.
    await expect(
      table.getByRole("cell", { name: t.projects.revenue, exact: true }),
    ).toHaveCount(1);
    const first = bodyRows(table).first();
    await expect(
      first.locator('[data-slot="data-table-secondary"]'),
    ).toContainText(`${t.project}: ${t.projects.revenue}`);

    await page.setViewportSize({ width: 375, height: 812 });
    table = await openTables(page, locale);
    const row = bodyRows(table).first();
    // Stacked rows with their lines are taller than the screen.
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByText(t.sources.billing)).toBeVisible();
    await expect(row.getByText(t.healthy)).toBeVisible();
    await expect(
      row.getByRole("button", {
        name: t.menuLabel.replace("{name}", t.sources.billing),
      }),
    ).toBeInViewport();
    // Not a column (a cell for assistive technology only).
    expect(await asColumn(t.lastSync)).toBe(false);
    // Sort buttons are 44 px touch targets on phones.
    for (const name of [t.name, t.status]) {
      const sort = table
        .getByRole("columnheader", { name })
        .getByRole("button");
      if ((await sort.count()) === 0) continue;
      const box = (await sort.boundingBox())!;
      expect(box.height, `${name} sort button height`).toBeGreaterThanOrEqual(
        44,
      );
    }
    // The row's table semantics survive its grid layout.
    await expect(row.getByRole("cell").first()).toBeVisible();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a search that matches nothing shows the filtered-empty state and Clear filters restores the rows", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const table = await openTables(page, locale);
    await expect(bodyRows(table)).toHaveCount(8);
    const search = page.getByRole("searchbox", { name: t.search });
    await search.fill("zzzz-nothing");
    await expect(bodyRows(table)).toHaveCount(0);
    await expect(page.getByText(t.filteredTitle)).toBeVisible();
    await expect(
      page.getByText(t.count.replace("{shown}", "0").replace("{total}", "8")),
    ).toBeVisible();
    await page.getByRole("button", { name: t.clearFilters }).click();
    await expect(bodyRows(table)).toHaveCount(8);
    await expect(search).toHaveValue("");
  });

  test("sorting by keyboard (Enter on a header) reorders the rows", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const table = await openTables(page, locale);
    const header = table.getByRole("columnheader", { name: t.rows });
    await expect(header).toHaveAttribute("aria-sort", "none");
    await header.getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    await expect(bodyRows(table).first()).toContainText(t.sources.reviews);
    await page.keyboard.press("Enter");
    await expect(header).toHaveAttribute("aria-sort", "descending");
    await expect(bodyRows(table).first()).toContainText(t.sources.web);
    // No rows (null) stay last.
    await expect(bodyRows(table).last()).toContainText(t.sources.support);
  });

  test("a never-used row menu opens by keyboard or click with the focus in it, and Escape returns the focus to its button", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const table = await openTables(page, locale);
    const menu = page.getByRole("menu");
    const button = (source: keyof typeof t.sources) =>
      table.getByRole("button", {
        name: t.menuLabel.replace("{name}", t.sources[source]),
      });
    const focusedLabel = () =>
      page.evaluate(() => document.activeElement?.getAttribute("aria-label"));

    // Focus straight onto a row's button (the pointer never visited the
    // row): it stays on that row's button, never on <body>.
    await button("crashes").focus();
    expect(await focusedLabel()).toBe(
      t.menuLabel.replace("{name}", t.sources.crashes),
    );
    await page.keyboard.press("Space");
    await expect(menu).toBeVisible();
    await expect
      .poll(() => menu.evaluate((m) => m.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button("crashes")).toBeFocused();

    // A click that arrives without focus or pointer first (a screen
    // reader's browse mode) on another untouched row.
    await button("support").dispatchEvent("click");
    await expect(menu).toBeVisible();
    await expect
      .poll(() => menu.evaluate((m) => m.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button("support")).toBeFocused();
  });
});

/** What the layout of a table gives its columns, measured in the page. */
async function layout(table: ReturnType<Page["getByRole"]>) {
  return table.evaluate((element) => {
    const frame = element.closest<HTMLElement>('[data-slot="data-table"]')!;
    const shown = (node: Element) =>
      node.getClientRects().length > 0 &&
      getComputedStyle(node).position !== "absolute";
    const headers = [
      ...element.querySelectorAll<HTMLElement>("thead th"),
    ].filter(shown);
    const range = document.createRange();
    /** Lines of a node's text, by the distinct tops of its line boxes. */
    const lines = (node: Node) => {
      range.selectNodeContents(node);
      return new Set(
        [...range.getClientRects()]
          .filter((rect) => rect.width > 0)
          .map((rect) => Math.round(rect.top)),
      ).size;
    };
    const natural = (node: Node) => {
      range.selectNodeContents(node);
      return range.getBoundingClientRect().width;
    };
    const rows = [
      ...element.querySelectorAll<HTMLElement>(
        'tbody [data-slot="data-table-row"]',
      ),
    ];
    return {
      stacked: getComputedStyle(element).display !== "grid",
      table: element.getBoundingClientRect().width,
      tableScroll: element.scrollWidth,
      frame: frame.clientWidth,
      columns: headers.map((th, index) => {
        const label =
          th.querySelector('[data-slot="data-table-header-label"]') ?? th;
        const cells = rows
          .map((row) => row.querySelectorAll<HTMLElement>("td")[index])
          .filter((cell): cell is HTMLElement => !!cell && shown(cell));
        return {
          name: label.textContent ?? "",
          width: th.getBoundingClientRect().width,
          headerLines: th.getAttribute("aria-hidden") ? 1 : lines(label),
          widest: Math.max(
            natural(label),
            ...cells.map((cell) => natural(cell)),
          ),
          /** Cells whose content does not fit (cut ones excepted). */
          clipped: cells
            .filter((cell) => !cell.querySelector('[data-slot="truncate"]'))
            .filter((cell) => cell.scrollWidth > cell.clientWidth + 1)
            .map((cell) => cell.textContent),
        };
      }),
    };
  });
}

test.describe("data table column widths (#1109)", () => {
  async function openWidths(page: Page, locale: Locale) {
    await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
    const table = page.getByRole("table", {
      name: text(locale).widthsLabel,
      exact: true,
    });
    await table.scrollIntoViewIfNeeded();
    return table;
  }

  for (const width of [1024, 1330, 1600])
    test(`at ${width} px the name keeps its share, short columns fit their values on one line, the long error takes the rest`, async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const t = text(locale);
      await page.setViewportSize({ width, height: 900 });
      const table = await openWidths(page, locale);
      const measured = await layout(table);
      expect(measured.stacked).toBe(false);
      // Nothing is clipped, and the table fits its frame.
      expect(measured.tableScroll).toBeLessThanOrEqual(measured.frame + 1);
      for (const column of measured.columns)
        expect(column.clipped, `${column.name} clipped`).toEqual([]);
      const column = (name: string) =>
        measured.columns.find((entry) => entry.name === name)!;
      const primary = column(t.source);
      expect(primary.width).toBeGreaterThanOrEqual(
        Math.max(192, measured.table / 4) - 1,
      );
      const short = [t.result, t.started, t.duration, t.rowsWritten];
      for (const name of short) {
        const entry = column(name);
        // A header wider than its values ("Rows written" over figures)
        // wraps onto two lines instead of widening its column.
        expect(entry.headerLines, `${name} header lines`).toBeLessThanOrEqual(
          2,
        );
        // As wide as the widest value or header, with the cell padding:
        // no spare width.
        // (A header counts up to 7 rem of its text, 9 rem with padding.)
        expect(entry.width, `${name} width`).toBeLessThanOrEqual(
          Math.max(entry.widest + 41, 145),
        );
      }
      // The error column (fill) takes the spare width with the name:
      // at least its 10 rem, and wider than any short column.
      const error = column(t.error);
      expect(error.width).toBeGreaterThanOrEqual(159);
      for (const name of short)
        expect(error.width).toBeGreaterThan(column(name).width);
    });

  test("at 768 px, beside the sidebar, columns that cannot fit stack the rows instead of clipping one", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 768, height: 900 });
    const table = await openWidths(page, locale);
    const measured = await layout(table);
    expect(measured.stacked).toBe(true);
    expect(measured.tableScroll).toBeLessThanOrEqual(measured.frame + 1);
    const row = table
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name: t.sources.billing }) });
    await expect(row.getByText(t.failed, { exact: true })).toBeVisible();
    // Wider again: columns again.
    await page.setViewportSize({ width: 1330, height: 900 });
    await expect.poll(async () => (await layout(table)).stacked).toBe(false);
  });

  for (const width of [720, 768, 900, 1000])
    test(`at ${width} px no column of the list is clipped without priorities set for it`, async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const t = text(locale);
      await page.setViewportSize({ width, height: 900 });
      for (const name of [t.label, t.widthsLabel, t.describedLabel]) {
        await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
        const table = page.getByRole("table", { name, exact: true });
        await table.scrollIntoViewIfNeeded();
        const measured = await layout(table);
        // Columns that fit, or rows stacked as on a phone: never a
        // column cut off at the frame's edge.
        expect(measured.tableScroll, name).toBeLessThanOrEqual(
          measured.frame + 1,
        );
        if (!measured.stacked)
          for (const column of measured.columns)
            expect(column.clipped, `${name}: ${column.name}`).toEqual([]);
      }
    });

  for (const width of [375, 768, 1330])
    test(`at ${width} px a failed run's whole error is a line under its row, describing the row's link`, async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const t = text(locale);
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
      const table = page.getByRole("table", {
        name: t.describedLabel,
        exact: true,
      });
      await table.scrollIntoViewIfNeeded();
      const link = table.getByRole("link", { name: t.sources.billing });
      await expect(link).toHaveAccessibleDescription(
        new RegExp(`^${t.errorClasses.auth}: The provider answered 401`),
      );
      // In the row of its run (no row of its own), after the link.
      const row = table
        .getByRole("row")
        .filter({ has: page.getByRole("link", { name: t.sources.billing }) });
      const cell = row.locator('[data-slot="data-table-row-detail"]');
      await expect(cell).toBeVisible();
      await expect(cell).toContainText("The provider answered 401");
      await expect(cell.locator('[lang="en"]')).toContainText(
        "Reconnect the source to grant access again.",
      );
      const box = await cell.evaluate((node) => ({
        width: node.getBoundingClientRect().width,
        table: node.closest("table")!.getBoundingClientRect().width,
        cut: node.scrollWidth > node.clientWidth + 1,
        lines: node.getBoundingClientRect().height,
        // The row's link stays inside its cell (the name is cut there).
        linkInCell: (() => {
          const td = node.closest("td")!;
          const link = td.querySelector("a")!;
          return (
            link.getBoundingClientRect().right <=
            td.getBoundingClientRect().right + 1
          );
        })(),
        // Under every other visible cell of its row, never over one.
        overlaps: [...node.closest("tr")!.querySelectorAll("td")]
          .filter(
            (td) =>
              !td.contains(node) &&
              td.getClientRects().length > 0 &&
              getComputedStyle(td).position !== "absolute",
          )
          .some(
            (td) =>
              td.getBoundingClientRect().bottom >
              node.getBoundingClientRect().top + 1,
          ),
      }));
      // Across the columns, whole, wrapping.
      // The frame's padding (20 px; the row's 16 px on phones) aside.
      expect(box.width).toBeGreaterThanOrEqual(box.table - 41);
      expect(box.cut).toBe(false);
      expect(box.overlaps).toBe(false);
      expect(box.linkInCell).toBe(true);
      // Every row's link stays inside its cell, with or without a line.
      const outside = await table.evaluate((node) =>
        [...node.querySelectorAll('[data-slot="data-table-link"]')]
          .filter(
            (link) =>
              link.getBoundingClientRect().right >
              link.closest("td")!.getBoundingClientRect().right + 1,
          )
          .map((link) => link.textContent),
      );
      expect(outside).toEqual([]);
      expect(box.lines).toBeGreaterThan(20);
      // Only failed runs have a line, and the rows stay one per run.
      await expect(
        table.locator('[data-slot="data-table-row-detail"]'),
      ).toHaveCount(2);
      await expect(table.getByRole("row")).toHaveCount(1 + 4);
    });
});

test.describe("pagination focus (#1110)", () => {
  test("Enter on next until the last page keeps the focus on next, now disabled; the same for previous at the first page", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await gotoReady(page, `/gallery?theme=light&locale=${locale}&runs=8`);
    const pages = page.getByRole("navigation", { name: t.pagesLabel });
    await pages.scrollIntoViewIfNeeded();
    const next = pages.getByRole("link", { name: t.next });
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/[?&]runs=9(&|$)/);
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await expect(next).toBeFocused();
    // Enter again goes nowhere, and the focus stays.
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/[?&]runs=9(&|$)/);
    await expect(next).toBeFocused();

    await gotoReady(page, `/gallery?theme=light&locale=${locale}&runs=2`);
    const previous = pages.getByRole("link", { name: t.previous });
    await previous.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/[?&]runs=1(&|$)/);
    await expect(previous).toHaveAttribute("aria-disabled", "true");
    await expect(previous).toBeFocused();
    // Still in the tab order: Tab moves on to the page numbers.
    await page.keyboard.press("Tab");
    await expect(
      pages.getByRole("link", { name: t.page.replace("{page}", "1") }),
    ).toBeFocused();
  });
});

/**
 * Filter tiles on a phone (#1187): compact, two per row, one line each
 * of at least 44 px, so the toolbar and the list under them start on
 * the first screen. Sync health has the most tiles (five).
 */
test.describe("filter tiles on a phone (#1187)", () => {
  test("at 375 px five filter tiles and the toolbar are in the first 600 px", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = (
      (locale === "de" ? sourcesDe : sourcesEn)
        .sources as typeof sourcesEn.sources
    ).syncHealth;
    const seed = await seedDataWorkspace(page, { locale });
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoReady(page, `/workspaces/${seed.workspaceId}/sync`);
    const tiles = page.getByRole("group", { name: t.tilesLabel });
    const toolbar = page.getByRole("search", { name: t.toolbarLabel });
    await clientRendered(page.getByRole("table", { name: t.tableLabel }));
    await page.evaluate(() => document.fonts.ready);
    const shape = await tiles.evaluate((group) => {
      const boxes = [...group.children].map((tile) =>
        tile.getBoundingClientRect(),
      );
      return {
        count: boxes.length,
        rows: new Set(boxes.map((box) => Math.round(box.top))).size,
        least: Math.min(...boxes.map((box) => box.height)),
        widest: Math.max(...boxes.map((box) => box.width)),
        width: group.getBoundingClientRect().width,
      };
    });
    expect(shape.count).toBe(5);
    // Two per row, each at least 44 px high (a tile is a button).
    expect(shape.rows).toBe(3);
    expect(shape.least).toBeGreaterThanOrEqual(43.9);
    expect(shape.widest).toBeLessThan(shape.width / 2);
    // Each count is shown whole beside its label.
    for (const tile of await tiles
      .locator('[data-slot="stat-tile"] > :nth-child(2) [data-slot="truncate"]')
      .all())
      expect(
        await tile.evaluate((el) => el.scrollWidth <= el.clientWidth + 0.5),
      ).toBe(true);
    const bottom = await toolbar.evaluate(
      (el) => el.getBoundingClientRect().bottom + window.scrollY,
    );
    expect(bottom).toBeLessThanOrEqual(600);
  });

  test("in forced colours a pressed tile is the system's highlight, its focus ring CanvasText (Windows high contrast)", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    await page.emulateMedia({ forcedColors: "active" });
    await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
    const group = page.getByTestId("gallery-filter-tiles");
    await group.scrollIntoViewIfNeeded();
    await expectForcedColourTiles(page, group);
  });

  /**
   * Every compact tile's box and its label's lines, read in the browser:
   * the label's text split into the lines it is drawn on (by each
   * character's top), and whether a line ends inside a word.
   */
  async function tileShapes(group: Locator) {
    return group.evaluate((element) =>
      [...element.querySelectorAll<HTMLElement>('[data-slot="stat-tile"]')].map(
        (tile) => {
          const box = tile.getBoundingClientRect();
          const text = tile.querySelector<HTMLElement>(
            ':scope > :first-child [data-slot="truncate"]',
          )!;
          const node = text.firstChild as Text;
          const value = node.data;
          const tops: number[] = [];
          const range = document.createRange();
          for (let i = 0; i < value.length; i++) {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const rect = [...range.getClientRects()].find((r) => r.width > 0);
            tops.push(rect ? Math.round(rect.top - box.top) : -1);
          }
          const lines: string[] = [];
          let midWord = false;
          let line = "";
          for (let i = 0; i < value.length; i++) {
            if (i > 0 && tops[i]! > tops[i - 1]! && tops[i - 1]! >= 0) {
              // A line ends here: between words only (the space stays
              // at the end of the line, unrendered).
              if (!/\s/.test(value[i - 1]!) && !/\s/.test(value[i]!))
                midWord = true;
              lines.push(line.trim());
              line = "";
            }
            line += value[i];
          }
          lines.push(line.trim());
          return {
            label: value,
            width: Math.round(box.width * 2) / 2,
            height: Math.round(box.height * 2) / 2,
            lines,
            midWord,
            cut: text.scrollWidth > text.clientWidth + 0.5,
          };
        },
      ),
    );
  }

  for (const width of [320, 375])
    for (const list of ["connected", "sync"] as const)
      test(`at ${width} px pressing a ${list === "connected" ? "Connected" : "Sync health"} tile moves nothing, and no label breaks inside a word or is cut`, async ({
        page,
      }, testInfo) => {
        const locale = testInfo.project.name as Locale;
        const t = (
          (locale === "de" ? sourcesDe : sourcesEn)
            .sources as typeof sourcesEn.sources
        )[list === "connected" ? "connectedList" : "syncHealth"];
        const seed = await seedDataWorkspace(page, {
          locale,
          ...(list === "connected" ? { runs: false, connected: true } : {}),
        });
        await page.setViewportSize({ width, height: 812 });
        await gotoReady(
          page,
          `/workspaces/${seed.workspaceId}/${list === "connected" ? "sources" : "sync"}`,
        );
        const group = page.getByRole("group", { name: t.tilesLabel });
        await clientRendered(page.getByRole("table", { name: t.tableLabel }));
        await page.evaluate(() => document.fonts.ready);
        const before = await tileShapes(group);
        expect(before.length).toBeGreaterThanOrEqual(4);
        // Two per row from 340 px of the group's width (375 px phone),
        // one per row below it (320 px phone).
        const groupWidth = await group.evaluate(
          (element) => element.getBoundingClientRect().width,
        );
        expect(groupWidth < 340).toBe(width === 320);
        for (const tile of before)
          if (width === 320)
            expect(tile.width).toBe(Math.round(groupWidth * 2) / 2);
          else expect(tile.width).toBeLessThan(groupWidth / 2);
        for (const tile of before) {
          expect(
            tile.midWord,
            `"${tile.label}": ${tile.lines.join(" | ")}`,
          ).toBe(false);
          // Whole at every width: below 340 px of the group's width the
          // tiles go one per row (fix round 2).
          expect(tile.cut, `"${tile.label}" is not cut`).toBe(false);
          expect(tile.height).toBeGreaterThanOrEqual(43.9);
        }
        // Press each filter tile in turn: every tile keeps its box and
        // its label's lines, pressed or not.
        const buttons = group.getByRole("button");
        const count = await buttons.count();
        for (let i = count - 1; i >= 0; i--) {
          const button = buttons.nth(i);
          if ((await button.getAttribute("aria-pressed")) !== "true")
            await button.click();
          await expect(button).toHaveAttribute("aria-pressed", "true");
          const after = await tileShapes(group);
          expect(
            after.map(({ label, width, height, lines }) => ({
              label,
              width,
              height,
              lines,
            })),
            `pressing "${before[i]!.label}"`,
          ).toEqual(
            before.map(({ label, width, height, lines }) => ({
              label,
              width,
              height,
              lines,
            })),
          );
        }
      });
});

/**
 * The row-action column (#1307) in the gallery: Unarchive beside a row
 * menu in a box of a phone's width (rows stacked at every size), the
 * row a link.
 */
test.describe("data table row action (#1307)", () => {
  async function openActions(page: Page, locale: Locale) {
    await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
    const table = page.getByRole("table", {
      name: text(locale).actionProjectsLabel,
      exact: true,
    });
    await table.scrollIntoViewIfNeeded();
    return table;
  }
  const unarchive = (
    table: Locator,
    locale: Locale,
    id: "spring" | "legacy",
  ) => {
    const t = text(locale);
    return table.getByRole("button", {
      name: `${t.actionUnarchive} ${t.actionProjectNames[id]}`,
      exact: true,
    });
  };

  /** A control's tap area: its box, grown around its centre to its ::after. */
  const tapArea = (control: Locator) =>
    control.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const after = getComputedStyle(element, "::after");
      const width = Math.max(box.width, parseFloat(after.width) || 0);
      const height = Math.max(box.height, parseFloat(after.height) || 0);
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      return {
        left: x - width / 2,
        right: x + width / 2,
        top: y - height / 2,
        bottom: y + height / 2,
        width,
        height,
        x,
        y,
      };
    });

  test("at 375 px the row action is hit at 44 px and does not overlap the menu's tap area", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 375, height: 812 });
    const table = await openActions(page, locale);
    for (const id of ["spring", "legacy"] as const) {
      const action = unarchive(table, locale, id);
      const menu = table.getByRole("button", {
        name: t.menuLabel.replace("{name}", t.actionProjectNames[id]),
      });
      await action.scrollIntoViewIfNeeded();
      await expect(action).toBeInViewport();
      // The button keeps its small size; its tap area is 44 px.
      const box = (await action.boundingBox())!;
      expect(box.height).toBeLessThan(44);
      const area = await tapArea(action);
      expect(area.height).toBeGreaterThanOrEqual(44);
      expect(area.width).toBeGreaterThanOrEqual(44);
      // A press 21 px above and below its centre still lands on it.
      for (const dy of [-21, 21]) {
        const hit = await page.evaluate(
          ([x, y]) => {
            const element = document.elementFromPoint(x!, y!);
            return element?.closest("button")?.getAttribute("aria-labelledby");
          },
          [area.x, area.y + dy],
        );
        expect(hit, `${id}: ${dy} px from the centre`).toBe(
          await action.getAttribute("aria-labelledby"),
        );
      }
      // Under the menu, at the end of the row's second line, and never
      // in the menu's tap area.
      const menuArea = await tapArea(menu);
      const overlaps =
        area.left < menuArea.right - 0.5 &&
        menuArea.left < area.right - 0.5 &&
        area.top < menuArea.bottom - 0.5 &&
        menuArea.top < area.bottom - 0.5;
      expect(overlaps, `${id}: tap areas overlap`).toBe(false);
      expect(area.top).toBeGreaterThanOrEqual(menuArea.bottom - 0.5);
      expect(Math.abs(area.right - menuArea.right)).toBeLessThanOrEqual(
        (area.width - menuArea.width) / 2 + 1,
      );
    }
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("at 320 px the action takes no width from the name: Spring campaign stays on one line, the action is under the row's lines", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 320, height: 800 });
    const table = await openActions(page, locale);
    const name = t.actionProjectNames.spring;
    const link = table.getByRole("link", { name, exact: true });
    await link.scrollIntoViewIfNeeded();
    // The name's text on one line: every line box of its text at one top.
    const lines = await link
      .getByText(name, { exact: true })
      .evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set(
          [...range.getClientRects()]
            .filter((rect) => rect.width > 0)
            .map((rect) => Math.round(rect.top)),
        ).size;
      });
    expect(lines, `"${name}" on one line`).toBe(1);
    // The action is under the row's lines (the phone detail), never
    // beside or over them, at the row's end.
    const row = bodyRows(table).filter({ hasText: name });
    const detail = (await row
      .getByText(t.actionContentsSpring, { exact: true })
      // The phone detail, in the primary cell; the Contents column's own
      // cell (visually hidden, 1 px) comes after it.
      .first()
      .boundingBox())!;
    const action = (await unarchive(table, locale, "spring").boundingBox())!;
    expect(action.y).toBeGreaterThanOrEqual(detail.y + detail.height - 0.5);
    const frame = (await table.boundingBox())!;
    expect(frame.x + frame.width - (action.x + action.width)).toBeLessThan(24);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("Enter on the action runs it and not the row link", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const table = await openActions(page, locale);
    const link = table.getByRole("link", { name: t.actionProjectNames.spring });
    const action = unarchive(table, locale, "spring");
    await hydrated(action);
    // Tab order: the row link, its action, then its menu.
    await link.focus();
    await page.keyboard.press("Tab");
    await expect(action).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: t.actionUnarchiveTitle.replace(
        "{name}",
        t.actionProjectNames.spring,
      ),
    });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/gallery\?/);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(action).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      table.getByRole("button", {
        name: t.menuLabel.replace("{name}", t.actionProjectNames.spring),
      }),
    ).toBeFocused();
  });

  test("a disabled action stays a tab stop and says why", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
    const table = page.getByRole("table", {
      name: t.actionInvitesLabel,
      exact: true,
    });
    const owner = table.getByRole("button", {
      name: `${t.actionRevoke} linus@example.org`,
      exact: true,
    });
    await hydrated(owner);
    await owner.focus();
    await expect(owner).toBeFocused();
    await expect(owner).toHaveAttribute("aria-disabled", "true");
    await expect(owner).toHaveAccessibleDescription(t.actionOwnerReason);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
