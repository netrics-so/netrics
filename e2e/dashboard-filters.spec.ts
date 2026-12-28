import { expect, test, type Locator, type Page } from "@playwright/test";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import {
  closeValues,
  filterBar,
  filterBarText,
  filterButton,
  filterPopover,
  filterTriggers,
  filterValuesField,
  typeValue,
} from "./support/filter-bar.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import {
  openInspectorTab,
  openStudio,
  studioInspector,
} from "./support/studio.ts";
import { installWithConnections } from "./support/store-template.ts";

/**
 * Shared dashboard filters (#624, #1302), in English and German: from 720 px one button per filter
 * ("App: All") opening a popover, one open at a time, never covering
 * another filter's button; Escape, a press outside and Done close it and
 * the focus returns to its button; a value chosen moves no button and
 * shows in the button's line. Below 720 px one "Filters" button opens a
 * sheet with every filter. In the Studio, adding a filter leaves the
 * page in place.
 */
async function openDashboard(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const { dashboardId } = await installWithConnections(page, workspaceId);
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  const bar = filterBar(page, locale);
  const triggers = filterTriggers(bar);
  await hydrated(triggers.first());
  return { t: filterBarText(locale), bar, triggers };
}

/**
 * A locator's box once it is laid out: the dashboard may still re-render
 * right after loading, when a box read at once can come back empty.
 */
async function boxOf(locator: Locator) {
  let box: Awaited<ReturnType<Locator["boundingBox"]>> = null;
  await expect
    .poll(async () => (box = await locator.boundingBox()))
    .not.toBeNull();
  return box!;
}

/** A box once it no longer moves (a popover's opening has run). */
async function settledBox(locator: Locator) {
  let previous = "";
  let box: Awaited<ReturnType<Locator["boundingBox"]>> = null;
  await expect
    .poll(
      async () => {
        box = await locator.boundingBox();
        const key = JSON.stringify(box);
        const settled = box !== null && key === previous;
        previous = key;
        return settled;
      },
      { intervals: [100, 100, 250] },
    )
    .toBe(true);
  return box!;
}

/** The open popover overlaps none of the filter buttons. */
async function coversNoTrigger(popover: Locator, triggers: Locator) {
  const box = await boxOf(popover);
  for (const trigger of await triggers.all()) {
    if (!(await trigger.isVisible())) continue;
    const other = await boxOf(trigger);
    const overlaps =
      box.x < other.x + other.width &&
      other.x < box.x + box.width &&
      box.y < other.y + other.height &&
      other.y < box.y + box.height;
    expect(overlaps, await trigger.innerText()).toBe(false);
  }
}

/** Whether the focus is inside `locator`. */
const holdsFocus = (locator: Locator) =>
  locator.evaluate((element) => element.contains(document.activeElement));

test("dashboard filter popovers open one at a time", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const currencyName = locale === "de" ? "Währung" : "Currency";
  const { t, bar, triggers } = await openDashboard(page, locale);
  const app = filterButton(bar, "App");
  const currency = filterButton(bar, currencyName);
  const all = (name: string) =>
    t.summary.replace("{name}", name).replace("{value}", t.all);
  await expect(app).toHaveText(all("App"));
  await expect(currency).toHaveText(all(currencyName));
  // Nothing set: no Reset.
  await expect(bar.getByRole("button", { name: t.reset })).toHaveCount(0);
  const popovers = page.getByRole("dialog");

  // 1. Opening a filter moves the focus into its popover, which holds
  //    the filter's field and covers no button.
  await currency.click();
  await expect(currency).toHaveAttribute("aria-expanded", "true");
  const currencyPopover = filterPopover(page, currencyName);
  await expect(currencyPopover).toBeVisible();
  await expect(filterValuesField(currencyPopover, currencyName)).toBeVisible();
  await expect.poll(() => holdsFocus(currencyPopover)).toBe(true);
  await coversNoTrigger(currencyPopover, triggers);

  // 2. Opening a second filter closes the first.
  await app.click();
  const appPopover = filterPopover(page, "App");
  await expect(appPopover).toBeVisible();
  await expect(currencyPopover).toHaveCount(0);
  await expect(currency).toHaveAttribute("aria-expanded", "false");
  await expect(popovers).toHaveCount(1);
  await coversNoTrigger(appPopover, triggers);

  // 3. Done closes it, returns the focus to its button and changes no
  //    filter.
  await appPopover.getByRole("button", { name: t.done, exact: true }).click();
  await expect(popovers).toHaveCount(0);
  await expect(app).toBeFocused();
  await expect(app).toHaveAttribute("aria-expanded", "false");
  await expect(app).toHaveText(all("App"));

  // 4. Keyboard: Enter opens, Escape closes and the focus returns.
  await page.keyboard.press("Enter");
  await expect(appPopover).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(appPopover).toHaveCount(0);
  await expect(app).toBeFocused();

  // 5. A press outside closes.
  await currency.click();
  await expect(currencyPopover).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(currencyPopover).toHaveCount(0);

  // 6. Choosing a value moves no button (#835) and shows in the line;
  //    Reset filters appears and brings every filter back.
  await app.click();
  const done = appPopover.getByRole("button", { name: t.done, exact: true });
  const before = await settledBox(done);
  await filterValuesField(appPopover, "App").click();
  await typeValue(page, locale, "Example app");
  await closeValues(page);
  await expect(appPopover).toBeVisible();
  expect(await settledBox(done)).toEqual(before);
  await done.click();
  await expect(popovers).toHaveCount(0);
  await expect(app).toHaveText(
    t.summary.replace("{name}", "App").replace("{value}", "Example app"),
  );
  await bar.getByRole("button", { name: t.reset, exact: true }).click();
  await expect(app).toHaveText(all("App"));
  await expect(bar.getByRole("button", { name: t.reset })).toHaveCount(0);
});

test.describe("at the narrowest width with one button per filter", () => {
  test.use({ viewport: { width: 721, height: 800 } });

  test("the row of filter buttons is bound by the bar: Reset stays in sight, the page never scrolls sideways", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { t, bar } = await openDashboard(page, locale);
    // A value set, so Reset filters is there beside the row.
    const app = filterButton(bar, "App");
    await app.click();
    const popover = filterPopover(page, "App");
    await filterValuesField(popover, "App").click();
    await typeValue(page, locale, "Example app");
    await closeValues(page);
    await popover.getByRole("button", { name: t.done, exact: true }).click();
    const reset = bar.getByRole("button", { name: t.reset, exact: true });
    await expect(reset).toBeVisible();
    const row = bar.locator('[data-slot="scroll-row"]');
    const rowBox = await boxOf(row);
    const barBox = await boxOf(bar);
    const resetBox = await boxOf(reset);
    // The row stays inside the bar and scrolls what does not fit, rather
    // than growing past it; Reset (beside it or below) inside the bar too.
    // The row reaches 4 px past its items on each side for their focus
    // rings, and pulls itself back by as much (ScrollRow's -m-1 p-1).
    const RING = 4;
    expect(rowBox.x).toBeGreaterThanOrEqual(barBox.x - RING - 0.5);
    expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(
      barBox.x + barBox.width + RING + 0.5,
    );
    expect(
      await row.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      ),
    ).toBe(true);
    expect(resetBox.x).toBeGreaterThanOrEqual(barBox.x - 0.5);
    expect(resetBox.x + resetBox.width).toBeLessThanOrEqual(
      barBox.x + barBox.width + 0.5,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("one Filters button opens a sheet with every filter (#1302)", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const currencyName = locale === "de" ? "Währung" : "Currency";
    const { workspaceId } = await startWorkspace(page, locale);
    const { dashboardId } = await installWithConnections(page, workspaceId);
    await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
    const t = filterBarText(locale);
    const bar = filterBar(page, locale);
    const open = bar.getByRole("button", { name: t.filters, exact: true });
    await hydrated(open);
    // One button: no line per filter.
    await expect(bar.getByRole("button")).toHaveCount(1);
    // Flush with the content: it starts where the page's heading does.
    const heading = await boxOf(
      page
        .getByTestId("content")
        .locator("header")
        .first()
        .getByRole("heading", { level: 1 }),
    );
    expect(Math.round((await boxOf(open)).x)).toBe(Math.round(heading.x));

    await open.click();
    const sheet = page.getByRole("dialog", { name: t.filters, exact: true });
    await expect(sheet).toBeVisible();
    // On a touch screen the focus goes to the sheet, not into a field, so
    // no on-screen keyboard covers the values (#624).
    await expect.poll(() => holdsFocus(sheet)).toBe(true);
    expect(
      await page.evaluate(() =>
        ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName ?? ""),
      ),
    ).toBe(false);
    await expect(filterValuesField(sheet, "App")).toBeVisible();
    await expect(filterValuesField(sheet, currencyName)).toBeVisible();
    // A value chosen counts on the button once the sheet closes.
    await filterValuesField(sheet, "App").click();
    await typeValue(page, locale, "Example app");
    await closeValues(page);
    await sheet.getByRole("button", { name: t.done, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    const counted = bar.getByRole("button", {
      name: t.filtersSet.replace("{count}", "1"),
      exact: true,
    });
    await expect(counted).toBeFocused();
    // Reset in the sheet brings every filter back.
    await counted.click();
    await sheet.getByRole("button", { name: t.reset, exact: true }).click();
    await sheet.getByRole("button", { name: t.done, exact: true }).click();
    await expect(open).toBeVisible();
  });
});

test("adding a shared filter in the Studio leaves the page in place", async ({
  page,
}, testInfo) => {
  // The exit gate's window (#835): the Studio's columns each scroll; the
  // page itself must not.
  const locale = testInfo.project.name as Locale;
  const t = (locale === "de" ? studioDe : studioEn).studio
    .filtersTab as typeof studioEn.studio.filtersTab;
  const { workspaceId } = await startWorkspace(page, locale);
  const { dashboardId } = await installWithConnections(page, workspaceId);
  await page.setViewportSize({ width: 1372, height: 900 });
  await openStudio(page, workspaceId, dashboardId);
  // The shared filters are on the inspector's Filters tab.
  await openInspectorTab(page, locale, "filters");
  const add = studioInspector(page).getByRole("button", {
    name: t.addFilter,
    exact: true,
  });
  await expect(add).toBeVisible();
  // Each shared filter is a group of its own in the inspector, the one
  // with a Type field.
  const filters = studioInspector(page)
    .getByRole("group")
    .filter({ has: page.getByRole("combobox", { name: t.type, exact: true }) });
  const before = await filters.count();
  await add.click();
  await expect(filters).toHaveCount(before + 1);
  const page_ = () =>
    page.evaluate(() => ({
      scrollY: window.scrollY,
      overflow: document.documentElement.scrollHeight - window.innerHeight,
    }));
  await expect.poll(page_).toEqual({ scrollY: 0, overflow: 0 });
  // The newest filter's label field scrolls into the inspector, not the
  // page.
  await filters
    .last()
    .getByRole("textbox", { name: t.label, exact: true })
    .focus();
  await expect.poll(page_).toEqual({ scrollY: 0, overflow: 0 });
});
