import { expect, test, type Locator } from "@playwright/test";
import postgres from "postgres";

import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { clientRendered } from "./support/client-rendered.ts";
import type { Locale } from "./support/labels.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { gotoReady } from "./support/ready.ts";
import { seedDataWorkspace } from "./visual/data-seed.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * On a phone a row's name never loses to its status chip (#1160),
 * measured in the browser on every stacked row (the chip goes under the
 * name in a frame under the table's own narrow width, #1180):
 * - the name (the first line of the name cell) is never cut: it wraps;
 * - the chip is never narrower than its longest word;
 * - when the name's first line and the whole chip fit beside each other,
 *   the chip stays on one line, however long the name's second line.
 */

type RowCheck = {
  /** The name has at least its least width (first line, capped). */
  nameRoom: boolean;
  /** The chip sits under the name. */
  chipBelow: boolean;
  /** The frame's width in rem. */
  frameRem: number;
  /** The table's narrow width (dt-n-<rem>): under it, the chip below. */
  narrowRem: number;
  name: string;
  nameCut: boolean;
  chipCut: boolean;
  /** The first line and the chip would fit side by side. */
  fits: boolean;
  chipLines: number;
};

async function stackedRows(table: Locator): Promise<RowCheck[]> {
  return table.evaluate((element) => {
    if (getComputedStyle(element).display !== "block")
      throw new Error("the table is not stacked");
    const natural = (node: Element) => {
      const clone = node.cloneNode(true) as HTMLElement;
      // On one line, nothing contained (a stacked row's cut texts take
      // no width of their own: --truncate-contain).
      clone.style.cssText =
        "position:absolute;visibility:hidden;white-space:nowrap;width:max-content;max-width:none;contain:none";
      for (const inner of clone.querySelectorAll<HTMLElement>("*")) {
        inner.style.whiteSpace = "nowrap";
        inner.style.contain = "none";
      }
      node.parentElement!.append(clone);
      const width = clone.getBoundingClientRect().width;
      clone.remove();
      return width;
    };
    const lines = (node: Element) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return new Set(
        [...range.getClientRects()]
          .filter((rect) => rect.width > 0)
          .map((rect) => Math.round(rect.top)),
      ).size;
    };
    return [
      ...element.querySelectorAll<HTMLElement>(
        'tbody [data-slot="data-table-row"]',
      ),
    ].flatMap((row) => {
      const title = row.querySelector<HTMLElement>(
        '[data-slot="data-table-name"] [data-slot="truncate"]',
      );
      const chip = row.querySelector<HTMLElement>(
        '[data-place="status"] [data-slot="status-chip"]',
      );
      const menu = row.querySelector<HTMLElement>('[data-place="menu"]');
      if (!title || !chip) return [];
      const style = getComputedStyle(row);
      const content =
        row.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const icon = row.querySelector<HTMLElement>(
        '[data-slot="data-table-name"] > span:first-child:not(:last-child)',
      );
      const iconWidth =
        icon && getComputedStyle(icon).display !== "none"
          ? icon.getBoundingClientRect().width + 12
          : 0;
      const label = chip.querySelector<HTMLElement>("span")!;
      // The name's least width (#1160): its first line, up to the cap
      // (the frame less 14.75 rem, less the icon and its gap where it
      // shows), which a narrow frame (chip under the name) does not need.
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const frame = element.closest<HTMLElement>('[data-slot="data-table"]')!;
      const chipBelow =
        getComputedStyle(chip.closest("td")!).gridRowStart === "2";
      // Chip under the name: the name's line is the row less the menu
      // and the two gaps (the chip's track is empty then).
      const line =
        content - (menu?.getBoundingClientRect().width ?? 0) - 1.5 * rem;
      const cap = chipBelow
        ? line - iconWidth
        : frame.clientWidth - 14.75 * rem - iconWidth;
      const room = Math.min(natural(title), cap);
      return [
        {
          nameRoom: title.getBoundingClientRect().width + 1 >= room,
          chipBelow,
          frameRem: frame.clientWidth / rem,
          narrowRem: Number(
            /\bdt-n-(\d+)\b/.exec(frame.style.containerName)?.[1] ?? NaN,
          ),
          name: title.textContent ?? "",
          nameCut: title.scrollWidth > title.clientWidth + 0.5,
          chipCut: label.scrollWidth > label.clientWidth + 0.5,
          // Name, 0.75 rem, chip, 0.75 rem, the menu.
          fits:
            iconWidth +
              natural(title) +
              12 +
              natural(chip) +
              12 +
              (menu?.getBoundingClientRect().width ?? 0) <=
            content,
          chipLines: lines(label),
        },
      ];
    });
  });
}

function expectNamesWin(rows: RowCheck[]) {
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.nameCut, `"${row.name}" is not cut`).toBe(false);
    expect(row.nameRoom, `"${row.name}" keeps its least width`).toBe(true);
    // Under the table's narrow width the chip goes under the name,
    // which has the line.
    expect(row.narrowRem, "the table names its narrow width").toBeGreaterThan(
      0,
    );
    expect(
      row.chipBelow,
      `the chip of "${row.name}" under its name (frame ${row.frameRem.toFixed(2)} rem, narrow ${row.narrowRem} rem)`,
    ).toBe(row.frameRem < row.narrowRem);
    expect(row.chipCut, `the chip of "${row.name}" is not cut`).toBe(false);
    if (row.fits)
      expect(row.chipLines, `the chip of "${row.name}" stays on one line`).toBe(
        1,
      );
  }
}

test("the gallery's names beside long chips, at 375 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 375, height: 900 });
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const table = page.getByTestId("gallery-table-chips");
  await table.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const rows = await stackedRows(table);
  expectNamesWin(rows);
  // "Shop US" fits on its first line, whole.
  expect(rows[0]!.name).toBe("Shop US");
});

test("the Connected list's names and chips, at 375 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const table = page.getByRole("table", {
    name: (
      (locale === "de" ? sourcesDe : sourcesEn)
        .sources as typeof sourcesEn.sources
    ).connectedList.tableLabel,
  });
  await clientRendered(table);
  await page.evaluate(() => document.fonts.ready);
  const rows = await stackedRows(table);
  expectNamesWin(rows);
  // A paused source's long second line ("Paused until the credentials
  // work") does not make its chip ("Auth failed") wrap.
  if (locale === "en") {
    const paused = rows.find((row) => row.name === seed.names.failing);
    expect(paused?.fits).toBe(true);
    expect(paused?.chipLines).toBe(1);
  }
});

test("the Connected list's names and chips, at 320 px (the chip under the name)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const table = page.getByRole("table", {
    name: (
      (locale === "de" ? sourcesDe : sourcesEn)
        .sources as typeof sourcesEn.sources
    ).connectedList.tableLabel,
  });
  await clientRendered(table);
  await page.evaluate(() => document.fonts.ready);
  const rows = await stackedRows(table);
  expectNamesWin(rows);
  expect(rows.every((row) => row.chipBelow)).toBe(true);
});

/**
 * A stacked row at a tablet width, where the name's icon shows (#1160,
 * re-review N1): a long German name beside the longest German chip
 * ("Anmeldung fehlgeschlagen", whose longest word is the widest a
 * source's chip has) neither widens its row nor the page.
 */
test("a long name beside the longest German chip, stacked with its icon at 768 px, overflows nothing", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "de", "the longest chip is German");
  const seed = await seedDataWorkspace(page, {
    locale: "de",
    runs: false,
    connected: true,
  });
  const long =
    "Quartalsbestellungen und Rückerstattungen aller europäischen Onlineshops";
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update connections set name = ${long}
      where id = ${seed.connectionIds!.failing}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  await page.setViewportSize({ width: 768, height: 1000 });
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const table = page.getByRole("table", {
    name: (sourcesDe.sources as typeof sourcesEn.sources).connectedList
      .tableLabel,
  });
  await clientRendered(table);
  await page.evaluate(() => document.fonts.ready);
  const row = table.getByRole("row").filter({ hasText: long });
  await expect(row.locator('[data-slot="status-chip"]')).toHaveText(
    "Anmeldung fehlgeschlagen",
  );
  const shape = await table.evaluate((element, name) => {
    const target = [
      ...element.querySelectorAll<HTMLElement>(
        'tbody [data-slot="data-table-row"]',
      ),
    ].find((tr) => tr.textContent?.includes(name))!;
    const icon = target.querySelector<HTMLElement>(
      '[data-slot="data-table-name"] > span:first-child',
    );
    const menu = target.querySelector<HTMLElement>('[data-place="menu"]');
    const style = getComputedStyle(target);
    return {
      stacked: getComputedStyle(element).display === "block",
      iconShown: !!icon && getComputedStyle(icon).display !== "none",
      overflow: target.scrollWidth - target.clientWidth,
      menuInside:
        !menu ||
        menu.getBoundingClientRect().right <=
          target.getBoundingClientRect().right -
            parseFloat(style.paddingRight) +
            0.5,
      rows: [
        ...element.querySelectorAll<HTMLElement>(
          'tbody [data-slot="data-table-row"]',
        ),
      ].map((tr) => tr.scrollWidth - tr.clientWidth),
    };
  }, long);
  expect(shape.stacked, "the rows are stacked at 768 px").toBe(true);
  expect(shape.iconShown, "the name's icon shows above 720 px").toBe(true);
  expect(
    shape.overflow,
    "the row is not wider than its box",
  ).toBeLessThanOrEqual(0);
  expect(shape.menuInside, "the menu stays inside the row").toBe(true);
  expect(
    Math.max(...shape.rows),
    "no row is wider than its box",
  ).toBeLessThanOrEqual(0);
  // And every row's name keeps its least width beside its chip.
  expectNamesWin(await stackedRows(table));
  await expectNoHorizontalOverflow(page);
});

/**
 * Where a stacked table puts its chips (#1180), for any primary column
 * (a name or a time): each chip with its text and whether it sits under
 * the primary cell, and whether the Status header is above every chip
 * (above it, and overlapping it across); and the header row: its height
 * and whether the Status header shares the primary header's line.
 */
async function chipPlacement(table: Locator) {
  return table.evaluate((element) => {
    if (getComputedStyle(element).display !== "block")
      throw new Error("the table is not stacked");
    const header = element.querySelector<HTMLElement>(
      'thead [data-place="status"]',
    )!;
    const head = header.getBoundingClientRect();
    const primaryHead = element
      .querySelector<HTMLElement>('thead [data-place="primary"]')!
      .getBoundingClientRect();
    const headerRow = element
      .querySelector<HTMLElement>("thead tr")!
      .getBoundingClientRect();
    const chips = [
      ...element.querySelectorAll<HTMLElement>(
        'tbody [data-slot="data-table-row"]',
      ),
    ].flatMap((row) => {
      const chip = row.querySelector<HTMLElement>(
        '[data-place="status"] [data-slot="status-chip"]',
      );
      const primary = row.querySelector<HTMLElement>('[data-place="primary"]');
      if (!chip || !primary) return [];
      const box = chip.getBoundingClientRect();
      const first = primary.getBoundingClientRect();
      return [
        {
          text: chip.textContent ?? "",
          below:
            getComputedStyle(chip.closest("td")!).gridRowStart === "2" &&
            box.top >= first.top + 8,
          headerAbove:
            head.bottom <= box.top + 0.5 &&
            head.left < box.right &&
            head.right > box.left,
        },
      ];
    });
    return {
      chips,
      headerHeight: headerRow.height,
      statusOnNameLine:
        Math.abs(
          head.top +
            head.height / 2 -
            (primaryHead.top + primaryHead.height / 2),
        ) < 4,
      // In the row's end half (before the menu's column).
      statusAtEnd: head.left > headerRow.left + headerRow.width / 2,
    };
  });
}

async function openStacked(
  page: import("@playwright/test").Page,
  url: string,
  tableName: string,
) {
  await page.setViewportSize({ width: 375, height: 900 });
  await gotoReady(page, url);
  const table = page.getByRole("table", { name: tableName, exact: true });
  await clientRendered(table);
  await page.evaluate(() => document.fonts.ready);
  return table;
}

function sources(locale: Locale) {
  return (locale === "de" ? sourcesDe : sourcesEn)
    .sources as typeof sourcesEn.sources;
}

for (const tab of ["overview", "sync"] as const)
  test(`"Failed" sits beside the name in a source's ${tab === "overview" ? "recent runs" : "Sync tab's runs"} (a table in a card), at 375 px`, async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = sources(locale);
    const seed = await seedDataWorkspace(page, { locale });
    const table = await openStacked(
      page,
      `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}${tab === "sync" ? "?tab=sync" : ""}`,
      tab === "overview"
        ? t.connectionPage.runs.tableLabel
        : t.connectionPage.sync.runsTableLabel,
    );
    const { chips } = await chipPlacement(table);
    const failed = chips.filter(
      (chip) => chip.text === t.syncHealth.results.failed,
    );
    expect(failed.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip.below, `"${chip.text}" beside the time`).toBe(false);
      expect(chip.headerAbove, `the Status header above "${chip.text}"`).toBe(
        true,
      );
    }
    await expectNoHorizontalOverflow(page);
  });

test("Sync health's runs: short chips beside the names, the Status header above them, at 375 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = sources(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const table = await openStacked(
    page,
    `/workspaces/${seed.workspaceId}/sync`,
    t.syncHealth.tableLabel,
  );
  expectNamesWin(await stackedRows(table));
  const { chips } = await chipPlacement(table);
  expect(chips.length).toBeGreaterThan(0);
  for (const chip of chips) {
    expect(chip.below, `"${chip.text}" beside the name`).toBe(false);
    expect(chip.headerAbove, `the Status header above "${chip.text}"`).toBe(
      true,
    );
  }
});

test('the German "Anmeldung fehlgeschlagen" sits below the name on Connected, the header stays one row with Status at its end, at 375 px', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  test.skip(locale !== "de", "the longest chip is German");
  const seed = await seedDataWorkspace(page, {
    locale,
    runs: false,
    connected: true,
  });
  const table = await openStacked(
    page,
    `/workspaces/${seed.workspaceId}/sources`,
    sources(locale).connectedList.tableLabel,
  );
  const placement = await chipPlacement(table);
  const long = placement.chips.find(
    (chip) => chip.text === "Anmeldung fehlgeschlagen",
  );
  expect(long, "a source whose sign-in failed").toBeDefined();
  for (const chip of placement.chips)
    expect(chip.below, `"${chip.text}" under its name`).toBe(true);
  // The header row stays one compact row (fix round 1, #1180): Status
  // (its sort button) at the end of the Name header's line, not a
  // second line under it.
  expect(placement.statusOnNameLine).toBe(true);
  expect(placement.statusAtEnd).toBe(true);
  expect(placement.headerHeight).toBeLessThanOrEqual(64);
  expectNamesWin(await stackedRows(table));
});
