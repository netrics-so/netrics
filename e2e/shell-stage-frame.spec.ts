import { expect, test, type Page } from "@playwright/test";

import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * StageFrame in the gallery (/gallery/stage-frame): the regions' widths
 * at each layout in a real browser (the owner's call 2: the 208 px rail
 * and the 352 px inspector from 1,440 px, the compact 88 px rail and the
 * 304 px inspector below, the sheet below 1,020 px), the stage's 360 px
 * in a frame too narrow for the wide panels, no sideways scroll, and the
 * sheet at half ending the stage at its top edge. The divider moves by
 * keyboard.
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .stageFrame as typeof galleryEn.gallery.stageFrame;
}

async function openFrame(
  page: Page,
  locale: Locale,
  size: { width: number; height: number },
  query = "",
) {
  await page.setViewportSize(size);
  const t = text(locale);
  const divider = page.getByRole("separator", {
    name: t.divider,
    includeHidden: true,
  });
  await gotoReady(
    page,
    `/gallery/stage-frame?theme=light&locale=${locale}${query}`,
    divider,
  );
  await hydrated(divider);
  return {
    rail: page.getByRole("navigation", { name: t.rail }),
    stage: page.getByRole("region", { name: t.stage }),
    inspector: page.getByRole("complementary", { name: t.inspector }),
    divider,
  };
}

async function box(locator: ReturnType<Page["locator"]>) {
  const found = await locator.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

/** The stage's content box: its width less its padding. */
async function stageContentWidth(stage: ReturnType<Page["locator"]>) {
  return stage.evaluate((element) => {
    const style = getComputedStyle(element);
    return (
      element.clientWidth -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight)
    );
  });
}

test.describe("stage frame", () => {
  test("at 1,920 px the rail is 208 and the inspector 352 px wide", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { rail, stage, inspector, divider } = await openFrame(page, locale, {
      width: 1920,
      height: 1080,
    });
    expect((await box(rail)).width).toBe(208);
    // The divider lies over the inspector's edge: the stage keeps the
    // spec's worked width (1,920 less the menu's 68, 208 and 352: a
    // 1,292 px stage, 1,244 px inside its padding).
    expect((await box(stage)).width).toBe(1292);
    expect(await stageContentWidth(stage)).toBe(1244);
    expect((await box(inspector)).width).toBe(352);
    await expect(rail).not.toHaveAttribute("data-compact");
    await expect(divider).toBeVisible();
    await expect(divider).toHaveAttribute("aria-valuenow", "352");

    // By keyboard: a step of 16 px wider, then the narrowest.
    await divider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(divider).toHaveAttribute("aria-valuenow", "368");
    expect((await box(inspector)).width).toBe(368);
    await page.keyboard.press("Home");
    await expect(divider).toHaveAttribute("aria-valuenow", "304");
    expect((await box(inspector)).width).toBe(304);
  });

  test("at 1,440 px the stage's content is 764 px wide, the divider over the inspector's edge", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { stage, inspector, divider } = await openFrame(page, locale, {
      width: 1440,
      height: 900,
    });
    expect(await stageContentWidth(stage)).toBe(764);
    const edge = (await box(inspector)).x;
    const grip = await box(divider);
    expect(grip.x + grip.width / 2).toBe(edge);
  });

  test("at 1,280 px the rail is 88 and the inspector 304", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { rail, inspector, divider } = await openFrame(page, locale, {
      width: 1280,
      height: 800,
    });
    expect((await box(rail)).width).toBe(88);
    expect((await box(inspector)).width).toBe(304);
    await expect(rail).toHaveAttribute("data-compact", "true");
    // No divider below 1,440 px.
    await expect(divider).toBeHidden();
  });

  test("in a 900 px wide container at a 1,920 px window the stage keeps 360 px: the inspector is at its minimum and the rail compact", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { rail, stage, inspector } = await openFrame(
      page,
      locale,
      { width: 1920, height: 1080 },
      "&container=900",
    );
    await expect(page.getByTestId("stage-frame-demo")).toHaveCSS(
      "width",
      "900px",
    );
    await expect(rail).toHaveAttribute("data-compact", "true");
    expect((await box(rail)).width).toBe(88);
    expect((await box(inspector)).width).toBe(304);
    expect(await stageContentWidth(stage)).toBeGreaterThanOrEqual(360);
    await expectNoHorizontalOverflow(page);
  });

  test("at 1,020 px nothing scrolls sideways", async ({ page }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { stage, inspector } = await openFrame(page, locale, {
      width: 1020,
      height: 800,
    });
    expect((await box(inspector)).width).toBe(304);
    expect(await stageContentWidth(stage)).toBeGreaterThanOrEqual(360);
    await expectNoHorizontalOverflow(page);
    for (const region of [stage, inspector]) {
      const [scrollWidth, clientWidth] = await region.evaluate((element) => [
        element.scrollWidth,
        element.clientWidth,
      ]);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    }
  });

  test("at 768 px the sheet at half ends the stage at its top edge", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const { stage, inspector } = await openFrame(page, locale, {
      width: 768,
      height: 1024,
    });
    const handle = page.getByRole("button", { name: t.sheetHandle });
    // The bar's long title is cut, its buttons stay in the window.
    const title = page.getByTestId("stage-frame").getByRole("heading", {
      level: 1,
    });
    const cut = title.locator('[data-slot="truncate"]');
    expect(
      await cut.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      ),
    ).toBe(true);
    for (const name of [t.preview, t.save])
      await expect(page.getByRole("button", { name })).toBeInViewport({
        ratio: 1,
      });
    await expect(handle).toHaveAttribute("aria-expanded", "true");
    const sheet = await box(inspector);
    const frame = await box(page.getByTestId("stage-frame"));
    // Half the frame's height, over the stage's lower part.
    expect(Math.abs(sheet.height - frame.height / 2)).toBeLessThanOrEqual(1);
    const area = await box(stage);
    expect(Math.abs(area.y + area.height - sheet.y)).toBeLessThanOrEqual(1);
    // The stage stays usable: nothing behind the sheet is inert.
    await expect(stage).not.toHaveAttribute("inert");

    // Escape inside the sheet: to peek, the focus on the handle.
    await inspector.getByRole("textbox").first().focus();
    await page.keyboard.press("Escape");
    await expect(handle).toBeFocused();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await expect.poll(async () => (await box(inspector)).height).toBe(72);
  });
});
