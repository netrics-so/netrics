import { expect, test, type Locator, type Page } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * MediaCard and CardGrid of @netrics/ui in the gallery (spec "Card grid
 * page"): a card's title is its one link, stretched over the card, its
 * menu a separate tab stop; the grid's columns come from the minimum
 * column width alone.
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .mediaCards as typeof galleryEn.gallery.mediaCards;
}

async function openCards(page: Page, locale: Locale): Promise<Locator> {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const grid = page.getByRole("list", {
    name: text(locale).cardsLabel,
    exact: true,
  });
  await grid.scrollIntoViewIfNeeded();
  return grid;
}

const menuName = (locale: Locale, name: string) =>
  text(locale).menuLabel.replace("{name}", name);

/** How many columns a grid shows: the distinct left edges of its items. */
async function columns(grid: Locator): Promise<number> {
  return grid
    .locator(":scope > li")
    .evaluateAll(
      (items) =>
        new Set(
          items.map((item) => Math.round(item.getBoundingClientRect().left)),
        ).size,
    );
}

test.describe("media cards", () => {
  test("Tab reaches a card's link, then its menu, then the next card", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const grid = await openCards(page, locale);
    const first = grid.getByRole("link", { name: t.revenue, exact: true });
    await first.focus();
    await expect(first).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      grid.getByRole("button", {
        name: menuName(locale, t.revenue),
        exact: true,
      }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      grid.getByRole("link", { name: t.longTitle, exact: true }),
    ).toBeFocused();
  });

  test("clicking anywhere on a card follows its link, clicking the menu does not", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    let grid = await openCards(page, locale);
    const card = grid.getByRole("article").filter({
      has: page.getByRole("heading", { name: t.revenue, exact: true }),
    });

    // The menu button: the menu opens, the page stays.
    await card
      .getByRole("button", { name: menuName(locale, t.revenue), exact: true })
      .click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page).toHaveURL(/\/gallery\?/);

    // A badge, under the stretched link: the card's link takes it.
    const badge = await card.getByText(t.onScreens).boundingBox();
    if (!badge) throw new Error("the badge has no box");
    await page.mouse.click(
      badge.x + badge.width / 2,
      badge.y + badge.height / 2,
    );
    await expect(page).toHaveURL(/\/gallery\/page-frame\?dashboard=revenue$/);

    // The picture at the top, too.
    grid = await openCards(page, locale);
    const picture = await grid
      .getByRole("article")
      .filter({
        has: page.getByRole("heading", { name: t.noMenu, exact: true }),
      })
      .locator('[data-slot="media-card-media"]')
      .boundingBox();
    if (!picture) throw new Error("the picture has no box");
    await page.mouse.click(
      picture.x + picture.width / 2,
      picture.y + picture.height / 2,
    );
    await expect(page).toHaveURL(/\/gallery\/page-frame\?dashboard=support$/);
  });

  test("Escape in the menu returns focus to its button", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const grid = await openCards(page, locale);
    await grid.getByRole("link", { name: t.revenue, exact: true }).focus();
    await page.keyboard.press("Tab");
    const button = grid.getByRole("button", {
      name: menuName(locale, t.revenue),
      exact: true,
    });
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: t.openStudio }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("a card that cannot be opened stays a tab stop and says why", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const grid = await openCards(page, locale);
    const locked = grid.getByRole("link", { name: t.locked, exact: true });
    await expect(locked).toHaveAttribute("aria-disabled", "true");
    await expect(locked).not.toHaveAttribute("href");
    await expect(locked).toHaveAccessibleDescription(t.lockedReason);
    // A click (Playwright's own refuses an aria-disabled element) goes
    // nowhere.
    const box = await locked.boundingBox();
    if (!box) throw new Error("the locked card has no box");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(/\/gallery\?/);
  });

  test("at 320 px the grid is one column and nothing overflows sideways", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    await page.setViewportSize({ width: 320, height: 800 });
    const grid = await openCards(page, locale);
    expect(await columns(grid)).toBe(1);
    expect(await columns(page.getByTestId("gallery-card-grid-twelve"))).toBe(1);
    await expectNoHorizontalOverflow(page);
  });

  test("at 1920 px the grid has more columns than at 1280 px", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const grid = page.getByTestId("gallery-card-grid-twelve");
    await page.setViewportSize({ width: 1280, height: 900 });
    await openCards(page, locale);
    // The gallery's column stops at 72 rem; a page's content (Page
    // width="full") follows the window. Lift the cap, so the grid's
    // container grows with the window as on a page.
    await page.addStyleTag({ content: "main { max-width: none !important; }" });
    const laptop = await columns(grid);
    await page.setViewportSize({ width: 1920, height: 900 });
    await expect.poll(() => columns(grid)).toBeGreaterThan(laptop);
    expect(laptop).toBeGreaterThan(1);
  });

  test("the menu is hidden at rest and shown on hover and on keyboard focus", async ({
    page,
  }, testInfo) => {
    // Playwright treats opacity 0 as visible: the computed opacity says.
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const grid = await openCards(page, locale);
    const card = grid.getByRole("article").filter({
      has: page.getByRole("heading", { name: t.revenue, exact: true }),
    });
    const menu = card.locator('[data-slot="media-card-menu"]');
    // The pointer off every card: quiet where a pointer can hover.
    await page.mouse.move(0, 0);
    await expect(menu).toHaveCSS("opacity", "0");
    // The pointer over the picture (under the stretched link, which
    // Playwright's hover() would refuse as covered).
    const picture = await card
      .locator('[data-slot="media-card-media"]')
      .boundingBox();
    if (!picture) throw new Error("the picture has no box");
    await page.mouse.move(
      picture.x + picture.width / 2,
      picture.y + picture.height / 2,
    );
    await expect(menu).toHaveCSS("opacity", "1");
    await page.mouse.move(0, 0);
    await expect(menu).toHaveCSS("opacity", "0");
    // Keyboard focus on the card's link shows it, and on the button too.
    await grid.getByRole("link", { name: t.revenue, exact: true }).focus();
    await expect(menu).toHaveCSS("opacity", "1");
    await page.keyboard.press("Tab");
    await expect(
      card.getByRole("button", {
        name: menuName(locale, t.revenue),
        exact: true,
      }),
    ).toBeFocused();
    await expect(menu).toHaveCSS("opacity", "1");
  });

  test("on a phone the footer's action is a 44 px touch target", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 375, height: 812 });
    const grid = await openCards(page, locale);
    const button = grid.getByRole("button", { name: t.customize, exact: true });
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test("on a phone a card's menu keeps its 40 px box and is hit on 44 px (#1185)", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 375, height: 812 });
    const grid = await openCards(page, locale);
    const menu = grid.getByRole("button", {
      name: menuName(locale, t.revenue),
      exact: true,
    });
    // A tap at each corner of the 44 px box centred on the button reaches
    // it: RowMenu's tap area (phoneTarget "area"), as a table row's menu.
    const measured = await menu.evaluate((control) => {
      control.scrollIntoView({ block: "center" });
      const box = control.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const reach = 21.5;
      return {
        width: box.width,
        height: box.height,
        missed: [
          [x - reach, y - reach],
          [x + reach, y - reach],
          [x - reach, y + reach],
          [x + reach, y + reach],
        ].filter(
          ([px, py]) => !control.contains(document.elementFromPoint(px!, py!)),
        ).length,
      };
    });
    expect(measured).toEqual({ width: 40, height: 40, missed: 0 });
  });

  test("a long title wraps to two lines and stays whole in the link's name", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 375, height: 812 });
    const grid = await openCards(page, locale);
    const link = grid.getByRole("link", { name: t.longTitle, exact: true });
    const title = link.locator('[data-slot="media-card-title"]');
    const lines = await title.evaluate((element) => {
      const height = element.getBoundingClientRect().height;
      const line = parseFloat(getComputedStyle(element).lineHeight);
      return Math.round(height / line);
    });
    expect(lines).toBe(2);
  });
});
