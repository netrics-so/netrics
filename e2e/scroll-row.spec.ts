import { expect, test, type Locator, type Page } from "@playwright/test";

import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";

/**
 * The package's ScrollRow in a browser (web UI redesign, stage 5, Task
 * 18, fix round 2), on the gallery's "A row that scrolls" (a Toolbar's
 * filter buttons in a narrow box): Tab and Shift+Tab along the row leave
 * each focused button whole and clear of both fades (24 px), and a
 * pointer press on a partly faded button does not move the row under it.
 */

const FADE = 24;

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery.tabs;
}

async function openRow(page: Page, locale: Locale) {
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const toolbar = page.getByRole("search", {
    name: t.scrollRowLabel,
    exact: true,
  });
  await toolbar.scrollIntoViewIfNeeded();
  const buttons = toolbar.getByRole("button");
  await expect(buttons).toHaveCount(4);
  const row = toolbar.locator('[data-slot="scroll-row"]');
  // It overflows: there is more at the end.
  await expect(row).toHaveAttribute("data-fade-end", "");
  return { buttons, row };
}

/** The focused button lies inside the row, clear of each fade it has. */
async function clearOfFades(row: Locator, button: Locator) {
  await expect
    .poll(async () => {
      const box = (await button.boundingBox())!;
      const edges = await row.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          left: rect.left + parseFloat(style.paddingLeft),
          right: rect.right - parseFloat(style.paddingRight),
          start: element.hasAttribute("data-fade-start"),
          end: element.hasAttribute("data-fade-end"),
        };
      });
      const left = edges.left + (edges.start ? FADE : 0);
      const right = edges.right - (edges.end ? FADE : 0);
      return box.x >= left - 0.5 && box.x + box.width <= right + 0.5;
    })
    .toBe(true);
}

test("Tab and Shift+Tab along a row that scrolls leave each button clear of the fades", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { buttons, row } = await openRow(page, locale);
  const count = await buttons.count();
  await buttons.first().focus();
  await clearOfFades(row, buttons.first());
  for (let at = 1; at < count; at += 1) {
    await page.keyboard.press("Tab");
    await expect(buttons.nth(at)).toBeFocused();
    await clearOfFades(row, buttons.nth(at));
  }
  for (let at = count - 2; at >= 0; at -= 1) {
    await page.keyboard.press("Shift+Tab");
    await expect(buttons.nth(at)).toBeFocused();
    await clearOfFades(row, buttons.nth(at));
  }
});

test("a pointer press on a partly faded button does not move the row", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { buttons, row } = await openRow(page, locale);
  const last = buttons.last();
  const before = await row.evaluate((element) => element.scrollLeft);
  // The last button reaches under the end fade: press its visible start.
  const box = (await last.boundingBox())!;
  const rowBox = (await row.boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(rowBox.x + rowBox.width - FADE);
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.down();
  await expect(last).toBeFocused();
  expect(await row.evaluate((element) => element.scrollLeft)).toBe(before);
  await page.mouse.up();
  expect(await row.evaluate((element) => element.scrollLeft)).toBe(before);
});
