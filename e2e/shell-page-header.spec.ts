import { expect, test, type Locator, type Page } from "@playwright/test";

import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { gotoReady } from "./support/ready.ts";
import { fill, type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The page frame (spec "Page frame" and "Layers": long pages): on the
 * gallery's long page, inside a stand-in for the shell's
 * content container, scrolling the container past the title pins a
 * compact bar with the title and the primary action to its top, and
 * scrolling back hides it; the window itself never scrolls. One <h1>, one
 * reachable primary action at a time; on phones the secondary actions
 * are in an overflow menu and still run; a 200-character title wraps in
 * the header and is cut in the bar without sideways scrolling at 320 px.
 * The same bar on the real Overview, in the shell.
 */

const text = (locale: Locale) =>
  (locale === "de" ? galleryDe : galleryEn).gallery
    .pageFrame as typeof galleryEn.gallery.pageFrame;

let pageErrors: Error[] = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
});
test.afterEach(() => {
  expect(pageErrors, "errors in the page").toEqual([]);
});

const bar = (page: Page) => page.getByTestId("page-bar");

async function openDemo(page: Page, locale: Locale, query = "") {
  const container = page.getByTestId("page-frame-demo");
  const heading = container.getByRole("heading", { level: 1 });
  // The header is hydrated (its observer and handlers are attached)
  // before any click, key or scroll that relies on them.
  await gotoReady(
    page,
    `/gallery/page-frame?locale=${locale}${query}`,
    heading,
  );
  return container;
}

/** Scrolls the container to its end or its top, without the window. */
async function scrollContainer(container: Locator, to: "end" | "top") {
  await container.evaluate((element, where) => {
    element.scrollTo({ top: where === "end" ? element.scrollHeight : 0 });
  }, to);
}

async function expectPinned(page: Page, title: string) {
  await expect(bar(page)).toHaveAttribute("data-pinned", "true");
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toContainText(title);
  // Its enter transition is over: at the container's top, fully shown.
  await expect
    .poll(() => bar(page).evaluate((el) => getComputedStyle(el).opacity))
    .toBe("1");
}

async function expectHidden(page: Page) {
  await expect(bar(page)).not.toHaveAttribute("data-pinned");
  await expect(bar(page)).toBeHidden();
}

/** The window has not scrolled and has nothing to scroll. */
async function expectWindowStill(page: Page) {
  const state = await page.evaluate(() => ({
    y: window.scrollY,
    height: document.documentElement.scrollHeight,
    viewport: window.innerHeight,
  }));
  expect(state.y).toBe(0);
  expect(state.height).toBeLessThanOrEqual(state.viewport);
}

/** Buttons with this name that the keyboard and assistive tech can reach. */
async function reachable(page: Page, name: string) {
  return page.evaluate(
    (label) =>
      [...document.querySelectorAll("button")].filter(
        (button) =>
          button.textContent?.trim() === label &&
          !button.closest("[inert]") &&
          getComputedStyle(button).visibility === "visible" &&
          button.getClientRects().length > 0,
      ).length,
    name,
  );
}

test("scrolling past the title pins the bar with the primary action; back up hides it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const container = await openDemo(page, locale);

  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(
    page.getByRole("heading", { level: 1, name: t.title }),
  ).toBeVisible();
  await expectHidden(page);
  expect(await reachable(page, t.addSource)).toBe(1);

  // A real wheel over the container scrolls it, not the window.
  const box = (await container.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 900);
  await expectPinned(page, t.title);
  await expectWindowStill(page);
  // Still one h1 and one reachable primary action: the bar's.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  expect(await reachable(page, t.addSource)).toBe(1);
  const pinned = (await bar(page).boundingBox())!;
  expect(Math.round(pinned.y)).toBe(Math.round(box.y));
  expect(Math.round(pinned.width)).toBe(Math.round(box.width));

  await bar(page).getByRole("button", { name: t.addSource }).click();
  await expect(page.getByTestId("page-frame-log")).toHaveText(
    fill(t.lastAction, { action: t.addSource }),
  );

  await scrollContainer(container, "end");
  await expectPinned(page, t.title);
  await expectWindowStill(page);

  await scrollContainer(container, "top");
  await expectHidden(page);
  expect(await reachable(page, t.addSource)).toBe(1);

  // The focus follows the primary action to the copy that is shown: from
  // the header's into the bar when it pins, and back when it hides.
  const header = container.locator('[data-slot="page-header"]');
  await header.getByRole("button", { name: t.addSource }).focus();
  await scrollContainer(container, "end");
  await expectPinned(page, t.title);
  await expect(
    bar(page).getByRole("button", { name: t.addSource }),
  ).toBeFocused();
  await scrollContainer(container, "top");
  await expectHidden(page);
  await expect(header.getByRole("button", { name: t.addSource })).toBeFocused();
  await expect(
    page
      .getByTestId("page-frame-demo")
      .locator('[data-slot="page-header"]')
      .getByRole("button", { name: t.addSource }),
  ).toBeVisible();
});

test("with the actions wrapped under the title, the header's primary action stays live until it leaves", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  // Wide enough for the actions row (not the phone menu), too narrow for
  // the title and the actions side by side.
  await page.setViewportSize({ width: 760, height: 700 });
  const container = await openDemo(page, locale);
  const header = container.locator('[data-slot="page-header"]');
  const title = header.getByRole("heading", { level: 1 });
  const primary = header.getByRole("button", { name: t.addSource });
  const titleBox = (await title.boundingBox())!;
  const primaryBox = (await primary.boundingBox())!;
  expect(
    primaryBox.y,
    "the actions wrap under the title at this width",
  ).toBeGreaterThan(titleBox.y + titleBox.height);

  // The title just above the container's top, the action still in view.
  const top = (await container.boundingBox())!.y;
  await container.evaluate(
    (element, by) => {
      element.scrollTop += by;
    },
    titleBox.y + titleBox.height - top + 2,
  );
  await expect
    .poll(async () => (await title.boundingBox())!.y + titleBox.height)
    .toBeLessThan(top);
  expect((await primary.boundingBox())!.y).toBeGreaterThan(top);
  await expectHidden(page);
  expect(await reachable(page, t.addSource)).toBe(1);
  await primary.click();
  await expect(page.getByTestId("page-frame-log")).toHaveText(
    fill(t.lastAction, { action: t.addSource }),
  );

  // Once it has left too, the bar takes over.
  await scrollContainer(container, "end");
  await expectPinned(page, t.title);
  expect(await reachable(page, t.addSource)).toBe(1);
});

test("anchor targets and focused elements land below the pinned bar, not under it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const container = await openDemo(page, locale);
  // Room for the bar is kept while a page header is in the container.
  await expect
    .poll(() =>
      container.evaluate((el) => getComputedStyle(el).scrollPaddingTop),
    )
    .toBe("64px");
  const top = (await container.boundingBox())!.y;
  const row = (n: number) => container.locator(`#page-frame-row-${n}`);

  // An anchor link: the container scrolls the target in below the bar.
  await row(14).click();
  await expect(page).toHaveURL(/#page-frame-row-14$/);
  await expectPinned(page, t.title);
  await expect
    .poll(async () => (await row(14).boundingBox())!.y)
    .toBeGreaterThanOrEqual(top + 56);
  await expectWindowStill(page);

  // Shift+Tab to the row above, which sat under the bar: it is scrolled
  // into view below the bar.
  await expect(row(14)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(row(13)).toBeFocused();
  await expectPinned(page, t.title);
  expect((await row(13).boundingBox())!.y).toBeGreaterThanOrEqual(top + 56);

  // Tab from the bar's action goes on to the breadcrumb, up in the
  // header: the header's copy of the action is out of reach meanwhile.
  await bar(page).getByRole("button", { name: t.addSource }).focus();
  await page.keyboard.press("Tab");
  await expect(
    container
      .getByRole("navigation", { name: t.breadcrumbLabel })
      .getByRole("link", { name: t.crumbGallery }),
  ).toBeFocused();
  await expectHidden(page);
});

test("with reduced motion the bar shows and hides without a transition", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  const container = await openDemo(page, locale);
  const duration = () =>
    bar(page).evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(await duration()).toBe("0s");
  await scrollContainer(container, "end");
  await expectPinned(page, t.title);
  expect(await duration()).toBe("0s");
});

test("on a phone a breadcrumb link takes a 44 × 44 px tap area", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 375, height: 812 });
  const container = await openDemo(page, locale);
  const link = container
    .getByRole("navigation", { name: t.breadcrumbLabel })
    .getByRole("link", { name: t.crumbGallery });
  const area = await link.evaluate((element) => {
    const after = getComputedStyle(element, "::after");
    return {
      position: after.position,
      width: parseFloat(after.width),
      height: parseFloat(after.height),
      text: element.getBoundingClientRect().height,
    };
  });
  // The text stays its 13 px line; its tap area is a finger's.
  expect(area.text).toBeLessThan(44);
  expect(area.position).toBe("absolute");
  expect(area.width).toBeGreaterThanOrEqual(44);
  expect(area.height).toBeGreaterThanOrEqual(44);
  // A tap at the area's edge, outside the text, follows the link.
  const box = (await link.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 18);
  await expect(page).toHaveURL(/\/gallery(\?|$)/);
});

test("on a phone the secondary actions are in the overflow menu and run", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 375, height: 812 });
  const container = await openDemo(page, locale);

  const header = container.locator('[data-slot="page-header"]');
  for (const id of ["page-frame-sync", "page-frame-export"])
    await expect(header.getByTestId(id)).toBeHidden();
  await expect(header.getByRole("button", { name: t.addSource })).toBeVisible();
  const more = header.getByRole("button", { name: t.moreActions });
  await expect(more).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await more.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText([
    t.syncAll,
    t.export,
    t.history,
  ]);
  await menu.getByRole("menuitem", { name: t.export }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByTestId("page-frame-log")).toHaveText(
    fill(t.lastAction, { action: t.export }),
  );

  // The bar pins on phones too, with the primary action only.
  await scrollContainer(container, "end");
  await expectPinned(page, t.title);
  await expect(bar(page).getByRole("button")).toHaveCount(1);
  await expectWindowStill(page);
  await expectNoHorizontalOverflow(page);
});

test("menu actions are in the overflow menu at 1280 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const container = await openDemo(page, locale, "&header=detail");
  const header = container.locator('[data-slot="page-header"]');

  // A detail page's head: icon, the one h1, its status after it.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(header.locator('[data-slot="page-header-icon"]')).toBeVisible();
  await expect(header.locator('[data-slot="page-header-status"]')).toHaveText(
    t.healthy,
  );
  // The actions are buttons in the row; the menu actions are not.
  for (const id of ["page-frame-sync", "page-frame-export"])
    await expect(header.getByTestId(id)).toBeVisible();
  await expect(header.getByRole("link", { name: t.openGallery })).toHaveCount(
    0,
  );
  const more = header.getByRole("button", { name: t.moreActions });
  await expect(more).toHaveCount(1);
  await expect(more).toBeVisible();

  await more.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText([
    t.openGallery,
    t.remove,
  ]);
  // The disabled one says why and does not run.
  const remove = menu.getByRole("menuitem", { name: t.remove });
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await expect(remove).toHaveAccessibleDescription(t.removeReason);
  await remove.hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText(
    t.removeReason,
  );
  // A click shows the reason again and runs nothing.
  await remove.click({ force: true });
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText(
    t.removeReason,
  );
  await expect(page.getByTestId("page-frame-log")).toHaveText(t.noAction);
  // Escape closes the reason, then the menu.
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();

  // On a phone the actions join them, first, in the one menu.
  await page.setViewportSize({ width: 375, height: 812 });
  const phoneMore = header.getByRole("button", { name: t.moreActions });
  await expect(phoneMore).toHaveCount(1);
  await phoneMore.click();
  await expect(menu.getByRole("menuitem")).toHaveText([
    t.syncAll,
    t.export,
    t.history,
    t.openGallery,
    t.remove,
  ]);
  await expectNoHorizontalOverflow(page);
});

test("an overflow link item navigates", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const container = await openDemo(page, locale, "&header=detail");
  await container
    .locator('[data-slot="page-header"]')
    .getByRole("button", { name: t.moreActions })
    .click();
  const link = page
    .getByRole("menu")
    .getByRole("menuitem", { name: t.openGallery });
  await expect(link).toHaveAttribute("href", "/gallery");
  // By keyboard: the arrow keys reach it, Enter follows it. Base UI
  // moves the focus into the menu a frame after it opens: wait for it,
  // or the key goes to the page.
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.closest('[role="menu"]') !== null,
      ),
    )
    .toBe(true);
  await page.keyboard.press("Home");
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/gallery(\?|$)/);
  await expect(page.getByRole("menu")).toHaveCount(0);
});

// The case above failed once in CI (run 50919464717, before the wait
// for the focus was added): Home was pressed before Base UI had moved
// the focus into the menu, which it does a frame after the menu opens,
// so the key went to the page. Forced here: every animation frame comes
// late, so the focus arrives well after the menu shows.
test("an overflow link item is reached by Home also when the menu takes the focus late", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const container = await openDemo(page, locale, "&header=detail");
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      frame((time) => setTimeout(() => callback(time), 200));
  });
  await container
    .locator('[data-slot="page-header"]')
    .getByRole("button", { name: t.moreActions })
    .click();
  const link = page
    .getByRole("menu")
    .getByRole("menuitem", { name: t.openGallery });
  await expect(link).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.closest('[role="menu"]') !== null,
      ),
    )
    .toBe(true);
  await page.keyboard.press("Home");
  await expect(link).toBeFocused();
});

test("a 200-character title wraps in the header and is cut in the bar at 320 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  expect(t.longTitle.length).toBeGreaterThanOrEqual(200);
  await page.setViewportSize({ width: 320, height: 640 });
  const container = await openDemo(page, locale, "&title=long");

  const heading = page.getByRole("heading", { level: 1, name: t.longTitle });
  await expect(heading).toBeVisible();
  const lines = await heading.evaluate(
    (el) =>
      el.getBoundingClientRect().height /
      parseFloat(getComputedStyle(el).lineHeight),
  );
  expect(lines).toBeGreaterThan(3);
  await expectNoHorizontalOverflow(page);
  expect(
    await container.evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);

  await scrollContainer(container, "end");
  await expectPinned(page, t.longTitle.slice(0, 20));
  const title = bar(page).locator("p");
  const cut = await title.evaluate((el) => ({
    lines: Math.round(
      el.getBoundingClientRect().height /
        parseFloat(getComputedStyle(el).lineHeight),
    ),
    clipped: el.scrollWidth > el.clientWidth,
  }));
  expect(cut).toEqual({ lines: 1, clipped: true });
  const barBox = (await bar(page).boundingBox())!;
  expect(barBox.x + barBox.width).toBeLessThanOrEqual(320);
  await expect(
    bar(page).getByRole("button", { name: t.addSource }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("the Overview pins its title in the shell's content container", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 375, height: 560 });
  const { workspaceId } = await startWorkspace(page, locale);
  const content = page.getByTestId("content");
  const name = `Journey ${locale}`;
  const heading = content.getByRole("heading", { level: 1, name });
  await gotoReady(page, `/workspaces/${workspaceId}`, heading);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expectHidden(page);

  await scrollContainer(content, "end");
  await expectPinned(page, name);
  await expectWindowStill(page);
  const pinned = (await bar(page).boundingBox())!;
  const frame = (await content.boundingBox())!;
  expect(Math.round(pinned.y)).toBe(Math.round(frame.y));
  expect(Math.round(pinned.width)).toBe(Math.round(frame.width));

  await scrollContainer(content, "top");
  await expectHidden(page);
  await expectNoHorizontalOverflow(page);
});
