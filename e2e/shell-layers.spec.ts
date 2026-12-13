import { expect, test, type Locator, type Page } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { gotoReady } from "./support/ready.ts";

/**
 * The layers of @netrics/ui (flyout, modal, dropdown menu, popover) in the
 * gallery (ADR 0033, spec "Layers"): focus moves in and comes back, Tab
 * stays inside, Escape closes the topmost layer only, a flyout with
 * unsaved changes asks first, a modal over a flyout closes first, the menu
 * works by keyboard, and nothing hangs with reduced motion. In the Studio,
 * the confirmation keeps Ctrl/Cmd+S from saving behind it.
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .layers as typeof galleryEn.gallery.layers;
}

async function openGallery(page: Page, locale: Locale) {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  await expect(page.getByTestId("gallery-layers")).toBeVisible();
}

/**
 * Whether the focused element is inside `layer`. Base UI's focus guards
 * (hidden spans at the layer's edges) take the focus for a moment when Tab
 * wraps and hand it on in the next frame: wait for that.
 */
const focusIn = (layer: Locator) =>
  layer.evaluate(
    (element) =>
      new Promise<boolean>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve(element.contains(document.activeElement)),
          ),
        ),
      ),
  );

/** The focused element, for failure messages. */
const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160));

const flyout = (page: Page) => page.locator('[data-slot="flyout"]');

/** Opened, its enter transition done. */
async function opened(layer: Locator) {
  await expect(layer).toBeVisible();
  await expect(layer).not.toHaveAttribute("data-starting-style");
}

test.describe("layers in the gallery", () => {
  test("a flyout takes the focus, keeps Tab inside and gives the focus back", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await openGallery(page, testInfo.project.name as Locale);
    const trigger = page.getByTestId("gallery-layers-edit");
    await trigger.click();
    const sheet = flyout(page);
    await opened(sheet);
    await expect(sheet).toHaveAttribute("role", "dialog");
    await expect(page.getByRole("dialog", { name: t.editTitle })).toBeVisible();
    // Focus starts in the body: on its first control, not on close.
    await expect.poll(() => focusIn(sheet)).toBe(true);
    await expect(sheet.locator('[data-slot="flyout-close"]')).not.toBeFocused();

    // Forwards and backwards, the focus never leaves the flyout.
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      expect(await focusIn(sheet), `Tab ${i + 1}: ${await focused(page)}`).toBe(
        true,
      );
    }
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(
        await focusIn(sheet),
        `Shift+Tab ${i + 1}: ${await focused(page)}`,
      ).toBe(true);
    }

    // The page behind does not scroll while it is open.
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.move(100, 300);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();

    // The close button closes it as well.
    await trigger.click();
    await opened(sheet);
    await page.getByRole("button", { name: t.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("Escape closes a menu or a select inside a flyout first, then the flyout", async ({
    page,
  }, testInfo) => {
    await openGallery(page, testInfo.project.name as Locale);
    await page.getByTestId("gallery-layers-edit").click();
    const sheet = flyout(page);
    await opened(sheet);

    // A dropdown menu inside the flyout.
    const more = page.getByTestId("gallery-layers-flyout-menu");
    await more.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(more).toBeFocused();

    // A Select inside the flyout: its popup sits above the flyout, is not
    // clipped by it, and closes alone.
    const select = sheet.locator('[data-slot="select-trigger"]').first();
    await select.focus();
    await page.keyboard.press("Enter");
    const list = page.locator('[data-slot="select-content"][data-open]');
    await expect(list).toBeVisible();
    const sheetBox = (await sheet.boundingBox())!;
    const listBox = (await list.boundingBox())!;
    expect(listBox.height).toBeGreaterThan(40);
    const onTop = await list.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return element.contains(hit);
    });
    expect(onTop, "the select popup is the topmost element").toBe(true);
    expect(listBox.y + listBox.height).toBeLessThanOrEqual(
      sheetBox.y + sheetBox.height + 400,
    );
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(select).toBeFocused();

    // The close button's tooltip, shown on keyboard focus, closes alone.
    const close = sheet.locator('[data-slot="flyout-close"]');
    await select.focus();
    while (!(await close.evaluate((el) => el === document.activeElement)))
      await page.keyboard.press("Shift+Tab");
    const tip = page.locator('[data-slot="tooltip-content"]');
    await expect(tip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(close).toBeFocused();

    // Now the flyout itself.
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("a flyout with unsaved changes asks before it closes", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await openGallery(page, testInfo.project.name as Locale);
    const trigger = page.getByTestId("gallery-layers-create");
    await trigger.click();
    const sheet = flyout(page);
    await opened(sheet);
    const name = sheet.locator('input[data-slot="input"]').first();
    await name.fill("Stripe EU");

    const question = page.getByRole("alertdialog", { name: t.discardTitle });
    const keep = question.getByRole("button", {
      name: t.keepEditing,
      exact: true,
    });

    // Escape asks, the flyout stays; Escape again answers "keep editing".
    await page.keyboard.press("Escape");
    await expect(question).toBeVisible();
    await expect(sheet).toBeVisible();
    await expect(keep).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(name).toHaveValue("Stripe EU");
    await expect.poll(() => focusIn(sheet)).toBe(true);

    // The close button and the backdrop ask as well.
    await page.getByRole("button", { name: t.close, exact: true }).click();
    await expect(question).toBeVisible();
    await keep.click();
    await expect(question).toHaveCount(0);
    await page.mouse.click(10, 10);
    await expect(question).toBeVisible();

    // Discard closes both, and the focus goes back to the page.
    await question
      .getByRole("button", { name: t.discard, exact: true })
      .click();
    await expect(question).toHaveCount(0);
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("a press on the backdrop closes a popup inside a dirty flyout, not the flyout", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await openGallery(page, testInfo.project.name as Locale);
    await page.getByTestId("gallery-layers-edit").click();
    const sheet = flyout(page);
    await opened(sheet);
    // Unsaved changes: closing the flyout would ask.
    await sheet.locator('input[data-slot="input"]').first().fill("Stripe EU");
    const question = page.locator('[data-slot="modal"]');
    const backdrop = { x: 10, y: 10 };

    // A Select open inside it.
    await sheet.locator('[data-slot="select-trigger"]').first().click();
    const list = page.locator('[data-slot="select-content"][data-open]');
    await expect(list).toBeVisible();
    await page.mouse.click(backdrop.x, backdrop.y);
    await expect(list).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(sheet).toBeVisible();
    await expect(question).toHaveCount(0);

    // A dropdown menu open inside it.
    await page.getByTestId("gallery-layers-flyout-menu").click();
    const menu = page.locator('[data-slot="dropdown-menu-content"]');
    await expect(menu).toBeVisible();
    await page.mouse.click(backdrop.x, backdrop.y);
    await expect(menu).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(sheet).toBeVisible();
    await expect(question).toHaveCount(0);

    // With nothing open over it, the backdrop asks (the flyout is dirty).
    await page.mouse.click(backdrop.x, backdrop.y);
    await expect(
      page.locator('[data-slot="modal"][role="alertdialog"]'),
    ).toContainText(t.discardTitle);
    await expect(sheet).toBeVisible();
  });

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

  test("a modal opened over a flyout closes first", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await openGallery(page, testInfo.project.name as Locale);
    const trigger = page.getByTestId("gallery-layers-edit");
    await trigger.click();
    const sheet = flyout(page);
    await opened(sheet);
    const remove = sheet
      .locator('[data-slot="flyout-footer"]')
      .getByRole("button", { name: t.delete, exact: true });
    await remove.click();

    const question = page.getByRole("alertdialog", { name: t.deleteTitle });
    await expect(question).toBeVisible();
    await expect(
      question.getByRole("button", { name: t.cancel, exact: true }),
    ).toBeFocused();
    // Tab stays in the modal, not in the flyout under it.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      expect(await focusIn(question), await focused(page)).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(sheet).toBeVisible();
    // The focus is back in the layer below, on what opened the modal.
    await expect(remove).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("the dropdown menu works by keyboard and stays on a phone screen", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await page.setViewportSize({ width: 375, height: 812 });
    await openGallery(page, testInfo.project.name as Locale);
    const trigger = page.getByTestId("gallery-layers-menu");
    await trigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const items = menu.getByRole("menuitem");
    const highlighted = menu.locator('[role="menuitem"][data-highlighted]');
    await expect(items).toHaveCount(5);
    await expect(highlighted).toHaveText(t.edit);
    await page.keyboard.press("ArrowDown");
    await expect(highlighted).toHaveText(t.sync);
    await page.keyboard.press("End");
    await expect(highlighted).toHaveText(t.delete);
    await page.keyboard.press("Home");
    await expect(highlighted).toHaveText(t.edit);
    // Type-ahead: the first letters of an item jump to it.
    await page.keyboard.type(t.dashboards.slice(0, 3));
    await expect(highlighted).toHaveText(t.dashboards);
    await expect(menu.locator('[data-tone="danger"]')).toHaveText(t.delete);

    // Inside the viewport, with no sideways scrolling.
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);

    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();

    // An item opens what it names: Edit opens the edit flyout.
    await page.keyboard.press("Enter");
    await expect(highlighted).toHaveText(t.edit);
    await opened(menu);
    await page.keyboard.press("Enter");
    await opened(flyout(page));
  });

  test("row menu → modal → cancel returns focus to the row's more button", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await openGallery(page, testInfo.project.name as Locale);
    const more = page.getByTestId("gallery-layers-row-menu");
    // Pointer clicks throughout: in Safari and Firefox on macOS a click
    // does not focus the button, so nothing but the menu knows the way back.
    await more.click();
    const menu = page.getByRole("menu");
    await opened(menu);
    await menu.getByRole("menuitem", { name: t.delete, exact: true }).click();
    const question = page.getByRole("alertdialog", { name: t.deleteTitle });
    await opened(question);
    await expect(menu).toHaveCount(0);
    await question.getByRole("button", { name: t.cancel, exact: true }).click();
    await expect(question).toHaveCount(0);
    await expect(more).toBeFocused();

    // By keyboard as well: Enter on the item, Escape in the modal.
    await page.keyboard.press("Enter");
    await opened(menu);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await opened(question);
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("row menu → flyout → close returns focus to the more button", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await openGallery(page, testInfo.project.name as Locale);
    const more = page.getByTestId("gallery-layers-row-menu");
    await more.click();
    const menu = page.getByRole("menu");
    await opened(menu);
    await menu.getByRole("menuitem", { name: t.edit, exact: true }).click();
    const sheet = flyout(page);
    await opened(sheet);
    await expect.poll(() => focusIn(sheet)).toBe(true);
    await sheet.getByRole("button", { name: t.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(more).toBeFocused();

    // Escape closes it the same way.
    await more.click();
    await opened(menu);
    await menu.getByRole("menuitem", { name: t.edit, exact: true }).click();
    await opened(sheet);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(more).toBeFocused();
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

  test("layers open and close without motion when motion is reduced", async ({
    page,
  }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openGallery(page, testInfo.project.name as Locale);
    const quick = { timeout: 1500 };

    await page.getByTestId("gallery-layers-edit").click();
    const sheet = flyout(page);
    await expect(sheet).toBeVisible(quick);
    expect(
      await sheet.evaluate(
        (element) => getComputedStyle(element).transitionDuration,
      ),
    ).toBe("0s");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0, quick);

    await page.getByTestId("gallery-layers-confirm").click();
    const question = page.getByRole("alertdialog", { name: t.deleteTitle });
    await expect(question).toBeVisible(quick);
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0, quick);

    await page.getByTestId("gallery-layers-menu").click();
    await expect(page.getByRole("menu")).toBeVisible(quick);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0, quick);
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

test("Studio shortcuts do not save behind an open confirmation", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const common = (de ? commonDe : commonEn).common as typeof commonEn.common;
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Layers board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );

  // Every write the page sends while the question is open.
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/dashboards/"))
      writes.push(`${request.method()} ${request.url()}`);
  });

  await page
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(
    page.getByText(studio.editor.unsaved, { exact: true }),
  ).toBeVisible();
  writes.length = 0;
  await page
    .getByRole("button", { name: studio.editor.discard, exact: true })
    .and(page.locator(':not([data-slot="modal"] *)'))
    .click();
  const question = page.getByRole("alertdialog", {
    name: studio.editor.discardConfirm,
  });
  const cancel = question.getByRole("button", {
    name: common.cancel,
    exact: true,
  });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForTimeout(500);
  expect(writes).toEqual([]);
  await expect(question).toBeVisible();
  await expect(
    page.getByText(studio.editor.unsaved, { exact: true }),
  ).toBeVisible();

  // Escape cancels; the shortcut works again (it saves now).
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => writes.length).toBeGreaterThan(0);
});
