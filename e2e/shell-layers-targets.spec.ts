import { expect, test, type Locator } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { flyout, opened, openGallery, text } from "./support/layers.ts";

/**
 * The layers' touch targets on a phone and the reasons of disabled
 * controls, in the gallery (moved from shell-layers.spec.ts).
 */

test.describe("layers in the gallery", () => {
  test("close button and modal buttons are 44 px touch targets on a phone", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openGallery(page, testInfo.project.name as Locale);
    // The layout size (border box), which no transform changes: a layer
    // is measured while it may still slide or scale in, and a box read
    // through a running translate comes out a hair short (43.99999 px,
    // #1142). The control itself must not be made smaller than its
    // layout (its own scale, transform or zoom); its layer's entrance
    // moves it only while it runs.
    const size = async (target: Locator) => {
      const measured = await target.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          width: parseFloat(style.width),
          height: parseFloat(style.height),
          scale: style.scale,
          transform: style.transform,
          zoom: style.zoom,
        };
      });
      expect(
        {
          scale: measured.scale,
          transform: measured.transform,
          zoom: measured.zoom,
        },
        "not shrunk by its own styles",
      ).toEqual({ scale: "none", transform: "none", zoom: "1" });
      return measured;
    };
    const atLeast44 = async (target: Locator) => {
      const box = await size(target);
      expect(box.width, "width").toBeGreaterThanOrEqual(44);
      expect(box.height, "height").toBeGreaterThanOrEqual(44);
    };

    await page.getByTestId("gallery-layers-edit").click();
    const sheet = flyout(page);
    await opened(sheet);
    await atLeast44(sheet.locator('[data-slot="flyout-close"]'));
    // Footer buttons, footerStart's Delete included.
    const footerButtons = sheet.locator('[data-slot="flyout-footer"] button');
    expect(await footerButtons.count()).toBe(3);
    for (const button of await footerButtons.all())
      expect(
        (await size(button)).height,
        "footer button height",
      ).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);

    for (const trigger of ["gallery-layers-confirm", "gallery-layers-long"]) {
      await page.getByTestId(trigger).click();
      const modal = page.locator('[data-slot="modal"]');
      await opened(modal);
      const buttons = modal.locator('[data-slot="modal-footer"] > button');
      expect(await buttons.count()).toBeGreaterThanOrEqual(2);
      for (const button of await buttons.all()) await atLeast44(button);
      await page.keyboard.press("Escape");
      await expect(modal).toHaveCount(0);
    }
  });

  test("segments and code blocks' Copy are 44 px touch targets on a phone", async ({
    page,
  }, testInfo) => {
    // The layout size (border box), as above: no transform counts.
    const heights = (selector: string) =>
      page.locator(selector).evaluateAll((elements) =>
        elements
          .filter((element) => element.getBoundingClientRect().width > 0)
          .map((element) => ({
            name: element.getAttribute("title") ?? element.textContent?.trim(),
            height: parseFloat(getComputedStyle(element).height),
            transform: getComputedStyle(element).transform,
          })),
      );
    await page.setViewportSize({ width: 375, height: 812 });
    await openGallery(page, testInfo.project.name as Locale);
    // Every SegmentedControl of the gallery (#1178) and every CodeBlock's
    // Copy (#1179).
    for (const [selector, least] of [
      ['[data-slot="segment"]', 10],
      ['[data-slot="code-block"] button', 2],
    ] as const) {
      const targets = await heights(selector);
      expect(targets.length, selector).toBeGreaterThanOrEqual(least);
      for (const target of targets) {
        expect(target.transform, target.name).toBe("none");
        expect(target.height, target.name).toBeGreaterThanOrEqual(44);
      }
    }
    // The taller segments keep their track inside its container.
    const overflow = await page
      .locator('[data-slot="segmented-control"]')
      .evaluateAll((tracks) =>
        tracks
          .filter((track) => track.getBoundingClientRect().width > 0)
          .filter(
            (track) =>
              track.getBoundingClientRect().right >
              track.parentElement!.getBoundingClientRect().right + 0.5,
          )
          .map((track) => track.textContent),
      );
    expect(overflow).toEqual([]);
    // From the phone breakpoint up they keep their compact size.
    await page.setViewportSize({ width: 1280, height: 812 });
    for (const target of await heights('[data-slot="segment"]'))
      expect(target.height, target.name).toBe(34);
    for (const target of await heights('[data-slot="code-block"] button'))
      expect(target.height, target.name).toBe(32);
  });

  test("a control with a disabled reason shows it on keyboard focus", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const g = (locale === "de" ? galleryDe : galleryEn)
      .gallery as typeof galleryEn.gallery;
    await openGallery(page, locale);
    const tip = page.locator('[data-slot="tooltip-content"]');

    // The log does update: the enabled Save writes into it.
    const log = page.getByTestId("gallery-disabled-reason-log");
    await expect(log).toHaveText(g.buttons.noAction);
    await page.getByTestId("gallery-states-save").focus();
    await page.keyboard.press("Enter");
    const saved = fill(g.buttons.lastAction, { action: g.buttons.save });
    await expect(log).toHaveText(saved);

    // A button: Shift+Tab onto it from the icon button after it.
    const group = page.getByTestId("gallery-disabled-reason");
    const button = page.getByTestId("gallery-disabled-reason-button");
    await group.locator('[data-slot="icon-button"]').focus();
    await page.keyboard.press("Shift+Tab");
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).not.toHaveAttribute("disabled");
    await expect(button).toHaveAccessibleDescription(g.buttons.ownersOnly);
    await expect(tip).toHaveText(g.buttons.ownersOnly);
    // Activating it runs nothing: the log keeps Save, the focus stays.
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    await expect(log).toHaveText(saved);
    await expect(button).toBeFocused();

    // The row's log updates too: Edit writes into it (and opens the
    // flyout, which Escape closes again).
    const rowLog = page.getByTestId("gallery-layers-log");
    const edited = fill(t.lastAction, { action: t.edit });
    const more = page.getByTestId("gallery-layers-row-menu");
    await more.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await opened(menu);
    await expect(
      menu.locator('[role="menuitem"][data-highlighted]'),
    ).toHaveText(t.edit);
    await page.keyboard.press("Enter");
    await opened(flyout(page));
    await expect(rowLog).toHaveText(edited);
    await page.keyboard.press("Escape");
    await expect(flyout(page)).toHaveCount(0);
    await expect(more).toBeFocused();

    // A menu item: reached with the arrow keys, its reason shows.
    await page.keyboard.press("Enter");
    await opened(menu);
    const move = menu.getByRole("menuitem", { name: t.move, exact: true });
    await expect(move).toHaveAttribute("aria-disabled", "true");
    while (!(await move.evaluate((el) => el === document.activeElement)))
      await page.keyboard.press("ArrowDown");
    await expect(move).toHaveAccessibleDescription(t.rowMoveReason);
    await expect(tip).toHaveText(t.rowMoveReason);
    // Enter shows the reason and leaves the menu open.
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await expect(tip).toHaveText(t.rowMoveReason);
    await expect(rowLog).toHaveText(edited);
    // Escape closes the topmost first: the reason, then the menu.
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
  });
});

test.describe("on a phone, by touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("tapping a control with a disabled reason shows it", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const g = (locale === "de" ? galleryDe : galleryEn)
      .gallery as typeof galleryEn.gallery;
    await openGallery(page, locale);
    const tip = page.locator('[data-slot="tooltip-content"]');

    // The log does update: a tap on the enabled Save writes into it.
    const log = page.getByTestId("gallery-disabled-reason-log");
    const save = page.getByTestId("gallery-states-save");
    await save.scrollIntoViewIfNeeded();
    await save.tap();
    const saved = fill(g.buttons.lastAction, { action: g.buttons.save });
    await expect(log).toHaveText(saved);

    // A button: the tap shows the reason and runs nothing.
    const button = page.getByTestId("gallery-disabled-reason-button");
    await button.scrollIntoViewIfNeeded();
    // force: Playwright waits for an aria-disabled control to be enabled;
    // a person can tap it all the same.
    await button.tap({ force: true });
    await expect(tip).toHaveText(g.buttons.ownersOnly);
    // Its action did not run: the log still says Save.
    await expect(log).toHaveText(saved);
    // A tap elsewhere closes it.
    await page.getByRole("heading", { level: 1, name: g.title }).tap();
    await expect(tip).toHaveCount(0);

    // The row's log updates: a tap on Edit writes into it.
    const rowLog = page.getByTestId("gallery-layers-log");
    const edited = fill(t.lastAction, { action: t.edit });
    const more = page.getByTestId("gallery-layers-row-menu");
    await more.scrollIntoViewIfNeeded();
    await more.tap();
    const menu = page.getByRole("menu");
    await opened(menu);
    await menu.getByRole("menuitem", { name: t.edit, exact: true }).tap();
    const sheet = flyout(page);
    await opened(sheet);
    await expect(rowLog).toHaveText(edited);
    await sheet.getByRole("button", { name: t.close, exact: true }).tap();
    await expect(sheet).toHaveCount(0);

    // A menu item: the menu stays open and the reason shows.
    await more.tap();
    await opened(menu);
    await menu
      .getByRole("menuitem", { name: t.move, exact: true })
      .tap({ force: true });
    await expect(tip).toHaveText(t.rowMoveReason);
    await expect(menu).toBeVisible();
    // Its action did not run: the log still says Edit.
    await expect(rowLog).toHaveText(edited);
  });
});
