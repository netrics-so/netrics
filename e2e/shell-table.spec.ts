import { expect, test, type Page } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";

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

  test("at 1000 px the low priority columns are not visible, at 375 px a row shows name, status and menu", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 1000, height: 900 });
    let table = await openTables(page, locale);
    await expect(
      table.getByRole("columnheader", { name: t.rows }),
    ).toBeVisible();
    for (const low of [t.lastSync, t.project])
      await expect(table.getByRole("columnheader", { name: low })).toBeHidden();
    await expect(
      table.getByRole("cell", { name: t.projects.revenue, exact: true }),
    ).toBeHidden();

    await page.setViewportSize({ width: 375, height: 812 });
    table = await openTables(page, locale);
    const row = bodyRows(table).first();
    await expect(row.getByText(t.sources.billing)).toBeVisible();
    await expect(row.getByText(t.healthy)).toBeVisible();
    await expect(
      row.getByRole("button", {
        name: t.menuLabel.replace("{name}", t.sources.billing),
      }),
    ).toBeInViewport();
    await expect(
      table.getByRole("columnheader", { name: t.lastSync }),
    ).toBeHidden();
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
