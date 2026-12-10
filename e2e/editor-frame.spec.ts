import { expect, test, type Locator, type Page } from "@playwright/test";

import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { SPLIT_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import { gotoReady } from "./support/ready.ts";
import { ORIGIN } from "./support/origin.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The Data editors' frame (EditorFrame, /gallery/editor-frame), long
 * content in both panes: the header's actions stay reachable after each
 * pane is scrolled, on a short phone and on a laptop; the frame fills the
 * content container without a second scrollbar; on phones both panes are
 * reached through their tabs; the split remembered in the cookie is there
 * on the first paint; targets are 44 px on phones; the preview scrolls
 * sideways by keyboard.
 */

const text = (locale: Locale) =>
  (locale === "de" ? galleryDe : galleryEn).gallery
    .editorFrame as typeof galleryEn.gallery.editorFrame;

let pageErrors: Error[] = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
});
test.afterEach(() => {
  expect(pageErrors, "errors in the page").toEqual([]);
});

const PHONE = { width: 375, height: 600 };
const LAPTOP = { width: 1280, height: 800 };

async function openFrame(page: Page, locale: Locale) {
  const container = page.getByTestId("editor-frame-demo");
  await gotoReady(
    page,
    `/gallery/editor-frame?locale=${locale}`,
    container.getByRole("heading", { level: 1 }),
  );
  return container;
}

/** Scrolls a pane to its end, as far as it goes both ways. */
async function scrollToEnd(scroller: Locator) {
  await scroller.evaluate((element) =>
    element.scrollTo({ top: element.scrollHeight, left: element.scrollWidth }),
  );
}

/** Publish is visible inside the window and runs. */
async function expectPublishReachable(page: Page, locale: Locale) {
  const t = text(locale);
  const publish = page
    .getByTestId("editor-frame-publish")
    .filter({ visible: true });
  await expect(publish).toHaveCount(1);
  await expect(publish).toBeInViewport();
  await publish.click();
  await expect(page.getByTestId("editor-frame-last")).toHaveText(
    fill(t.lastAction, { action: t.publish }),
  );
}

/** The scrolling box of the pane whose tab is named `name`. */
async function paneScroller(page: Page, name: string) {
  const id = await page
    // The tabs are hidden while the panes are side by side.
    .getByRole("tab", { name, exact: true, includeHidden: true })
    .getAttribute("id");
  return page.locator(
    `[data-slot="split-pane-scroll"][aria-labelledby="${id}"]`,
  );
}

test("actions stay reachable after each pane scrolls, on a laptop", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize(LAPTOP);
  const container = await openFrame(page, locale);
  // One page, no second scrollbar: the frame fills the container exactly.
  const overflow = await container.evaluate(
    (element) => element.scrollHeight - element.clientHeight,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // The edit pane scrolls itself; in the preview pane the table's region
  // takes the pane's height and scrolls (both ways).
  const scrollers = [
    await paneScroller(page, t.edit),
    page.getByRole("region", { name: labels(locale).previewRows }),
  ];
  for (const scroller of scrollers) {
    // Each has more than it shows.
    expect(
      await scroller.evaluate((e) => e.scrollHeight > e.clientHeight),
    ).toBe(true);
    await scrollToEnd(scroller);
    await expectPublishReachable(page, locale);
  }
  // The preview's table scrolls in a region of its own, sideways and
  // down, with the header held at its top.
  const region = page.getByRole("region", {
    name: labels(locale).previewRows,
  });
  await region.evaluate((e) => e.scrollTo({ top: 400, left: 0 }));
  const header = region.getByRole("columnheader").first();
  const [regionBox, headerBox] = await Promise.all([
    region.boundingBox(),
    header.boundingBox(),
  ]);
  expect(Math.abs(headerBox!.y - regionBox!.y)).toBeLessThanOrEqual(2);
  // By keyboard: a tab stop, the arrow keys scroll it.
  await region.focus();
  await expect(region).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => region.evaluate((e) => e.scrollLeft))
    .toBeGreaterThan(0);
  await expectNoHorizontalOverflow(page);
});

test("actions stay reachable on a short phone, and both panes by their tabs", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize(PHONE);
  const container = await openFrame(page, locale);
  const tabs = page.getByRole("tablist", { name: t.panes });
  await expect(tabs).toBeVisible();
  // Edit: scroll its pane (and the page as far as it goes).
  await page.getByRole("tab", { name: t.edit, exact: true }).click();
  const edit = await paneScroller(page, t.edit);
  await expect(
    edit.getByRole("group", { name: t.keepRows }).first(),
  ).toBeVisible();
  await container.evaluate((e) => e.scrollTo({ top: e.scrollHeight }));
  await scrollToEnd(edit);
  await expectPublishReachable(page, locale);
  // Preview: its tab shows the table; scroll it to the end.
  await page.getByRole("tab", { name: t.preview, exact: true }).click();
  const preview = await paneScroller(page, t.preview);
  await expect(
    preview.getByRole("table", { name: labels(locale).previewRows }),
  ).toBeVisible();
  await scrollToEnd(preview);
  await preview
    .getByRole("region", { name: labels(locale).previewRows })
    .evaluate((e) => e.scrollTo({ top: e.scrollHeight, left: e.scrollWidth }));
  await expectPublishReachable(page, locale);
  await expectNoHorizontalOverflow(page);
});

test("targets are 44 px on a phone", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const d = labels(locale);
  await page.setViewportSize(PHONE);
  await openFrame(page, locale);
  const targets = [
    page.getByRole("link", { name: t.backLabel }),
    page.getByRole("button", { name: d.builder.addValue, exact: true }),
    page.getByRole("button", {
      name: fill(d.builder.removeValue, { number: 1 }),
    }),
    page.getByRole("button", { name: d.builder.addCondition, exact: true }),
  ];
  for (const target of targets) {
    await target.first().scrollIntoViewIfNeeded();
    const box = await target.first().boundingBox();
    expect(box, String(target)).not.toBeNull();
    expect(box!.height, String(target)).toBeGreaterThanOrEqual(44);
  }
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("the remembered split is on the first paint", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    await page.context().addCookies([
      {
        name: SPLIT_COOKIE,
        value: "preparation:0.3|model:0.5|reference:0.5",
        url: ORIGIN,
      },
    ]);
    await page.setViewportSize(LAPTOP);
    await page.goto(`/gallery/editor-frame?locale=${locale}`);
    const separator = page.getByRole("separator");
    await expect(separator).toHaveAttribute("aria-valuenow", "30");
    const panes = page.locator('[data-slot="split-pane-pane"]');
    const [start, end] = await Promise.all([
      panes.nth(0).boundingBox(),
      panes.nth(1).boundingBox(),
    ]);
    const share = start!.width / (start!.width + end!.width);
    expect(share).toBeGreaterThan(0.28);
    expect(share).toBeLessThan(0.32);
  });
});
