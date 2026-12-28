import { expect, test } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./support/labels.ts";
import {
  flyout,
  focused,
  focusIn,
  opened,
  openGallery,
  still,
  text,
} from "./support/layers.ts";

/**
 * The layers of @netrics/ui (flyout, modal, dropdown menu, popover) in the
 * gallery (ADR 0033, spec "Layers"): focus moves in and comes back, Tab
 * stays inside, Escape closes the topmost layer only, a flyout with
 * unsaved changes asks first, a modal over a flyout closes first, the menu
 * works by keyboard, and nothing hangs with reduced motion. Touch targets
 * and disabled reasons: shell-layers-targets.spec.ts; the Studio's
 * confirmation: shell-layers-studio.spec.ts.
 */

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
    await expect(items).toHaveCount(6);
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

  // Anchored to the menu's button: its end edge lines up with the
  // button's (align="end"), and it sits against the button, below it or,
  // with too little room below, above it (Floating UI's flip). Where the
  // button ends up in the window depends on how the gallery scrolled it
  // into view, so "below" alone failed now and then (#1528: the popover
  // above the button, at y 448). The two placed cases scroll the button
  // to the window's top and to its bottom edge first.
  for (const place of [null, "start", "end"] as const)
    test(`a menu item opens a popover anchored to the menu's button, and closing it focuses that button (Task 8 re-review B-M3)${place ? ` (the button at the window's ${place === "start" ? "top" : "bottom"})` : ""}`, async ({
      page,
    }, testInfo) => {
      const t = text(testInfo.project.name as Locale);
      await openGallery(page, testInfo.project.name as Locale);
      const trigger = page.getByTestId("gallery-layers-menu");
      if (place)
        await trigger.evaluate(
          (element, block) => element.scrollIntoView({ block }),
          place,
        );
      await trigger.focus();
      await page.keyboard.press("Enter");
      const menu = page.getByRole("menu");
      await still(menu);
      const popover = page.getByRole("dialog", { name: t.popoverTitle });
      await expect(popover).toHaveCount(0);
      await menu.getByRole("menuitem", { name: t.openPopover }).click();
      await expect(menu).toHaveCount(0);
      await still(popover);
      const button = (await trigger.boundingBox())!;
      const box = (await popover.boundingBox())!;
      expect(
        Math.abs(box.x + box.width - (button.x + button.width)),
      ).toBeLessThanOrEqual(1);
      const below = box.y >= button.y + button.height;
      const above = box.y + box.height <= button.y;
      expect(below || above, JSON.stringify({ box, button })).toBe(true);
      // Against the button, not somewhere in the page: within the side
      // offset of its edge.
      const gap = below
        ? box.y - (button.y + button.height)
        : button.y - (box.y + box.height);
      expect(gap).toBeLessThanOrEqual(16);
      if (place === "start") expect(below).toBe(true);
      if (place === "end") expect(above).toBe(true);
      if (place) {
        // Inside the window, which is why it flips.
        const viewport = page.viewportSize()!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      }
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
      await expect(trigger).toBeFocused();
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

  test('typing in the async combobox shows Loading, then the matches; "Show 100 more" adds rows and keeps the scroll position; a typed value can be taken; all by keyboard', async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = (locale === "de" ? galleryDe : galleryEn).gallery.form.remote;
    const plain = (words: string) => words.replace(/[{}#]/g, "");
    await openGallery(page, locale);
    const section = page.getByTestId("gallery-combobox-async-open");
    const trigger = section.getByRole("combobox", { name: t.stores });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    await page.keyboard.press("Enter");
    const popup = page.locator('[data-slot="combobox-content"][data-open]');
    await expect(popup).toBeVisible();
    const search = popup.getByRole("combobox", { name: t.search });
    await expect(search).toBeFocused();
    const status = popup.getByRole("status");
    const listbox = popup.getByRole("listbox");
    const rows = listbox.getByRole("option");
    // The first page of the 5,000.
    await expect(status).toHaveText(
      locale === "de" ? "100 von 5.000 Filialen" : "100 of 5,000 stores",
    );

    // Typing: the search runs on the "server" (400 ms): Loading first
    // (the status row; the old rows shown but not options), then the
    // matches; the focus stays in the search.
    // Recorded as it happens: on a slow runner the 400 ms can pass
    // between two polls of an assertion.
    await popup.evaluate((element, loading) => {
      (window as { busySeen?: boolean }).busySeen = false;
      const check = () => {
        const status = element.querySelector('[role="status"]');
        const list = element.querySelector('[role="listbox"]');
        if (
          status?.textContent?.replace(/\u2060/g, "") === loading &&
          list?.querySelector('[role="option"]') === null &&
          element.querySelector('[data-slot="combobox-stale"]') !== null
        )
          (window as { busySeen?: boolean }).busySeen = true;
      };
      new MutationObserver(check).observe(element, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    }, t.loading);
    await page.keyboard.type("1");
    await expect
      .poll(() =>
        page.evaluate(() => (window as { busySeen?: boolean }).busySeen),
      )
      .toBe(true);
    await expect(status).toHaveText(/^100 (of|von) /);
    await expect(search).toBeFocused();
    // A page of 100, then the typed text offered last, as an action.
    await expect(rows).toHaveCount(101);
    await expect(rows.last()).toHaveText(plain(t.use.replace("{value}", "1")));
    await expect(rows.first()).toHaveText(t.store.replace("{number}", "1"));

    // The highlighted option, then Tab to "Show 100 more" (an action
    // after the listbox, not an option).
    await page.keyboard.press("ArrowDown");
    await expect(rows.first()).toHaveAttribute("data-highlighted", "");
    const more = popup.getByRole("button", { name: t.more });
    for (let i = 0; i < 5; i++) {
      if (await more.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await expect(more).toBeFocused();
    await listbox.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const scrolled = await listbox.evaluate((el) => el.scrollTop);
    expect(scrolled).toBeGreaterThan(0);
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(201);
    await expect(status).toHaveText(/^200 (of|von) /);
    // Appended: the list stays where it was, the focus on the button,
    // the popup open.
    expect(await listbox.evaluate((el) => el.scrollTop)).toBe(scrolled);
    await expect(more).toBeFocused();
    // Back in the search, the highlighted option is still the one it was.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(search).toBeFocused();
    await expect(rows.first()).toHaveAttribute("data-highlighted", "");
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toHaveAttribute("data-highlighted", "");

    // A value that is not in the list, typed and taken as it is.
    await search.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Z-9");
    await expect(status).toHaveText(/^0 (of|von) /);
    const use = rows.filter({
      hasText: plain(t.use.replace("{value}", "Z-9")),
    });
    await expect(rows).toHaveCount(1);
    await expect(use).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(use).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveText(
      locale === "de" ? "1 Filiale gewählt" : "1 store chosen",
    );
  });

  // Measured once the popup has stopped moving: it grows from 94 % as it
  // opens, and a row measured during that motion came out below 44 px
  // on a busy machine (#1392). The third case slows the motion to 2 s.
  for (const [width, height, slow] of [
    [320, 568, false],
    [375, 760, false],
    [320, 568, true],
  ] as const)
    test(`the open async combobox fits a ${width} × ${height} phone: popup, "Show 100 more" and the retry, rows 44 px${slow ? " (its opening motion slowed)" : ""}`, async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const t = (locale === "de" ? galleryDe : galleryEn).gallery.form.remote;
      await page.setViewportSize({ width, height });
      await openGallery(page, locale);
      if (slow)
        await page.addStyleTag({
          content:
            '[data-slot="combobox-content"] { transition-duration: 2s !important; }',
        });
      const section = page.getByTestId("gallery-combobox-async-open");
      const trigger = section.getByRole("combobox", { name: t.stores });
      await trigger.scrollIntoViewIfNeeded();
      await trigger.click();
      const popup = page.locator('[data-slot="combobox-content"][data-open]');
      await still(popup);
      const status = popup.getByRole("status");
      await expect(status).toHaveText(/^100 (of|von) /);
      const inside = async (locator: typeof popup) => {
        const box = (await locator.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        // And in the window's height: "Show 100 more" never below it.
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
      };
      await inside(popup);
      const more = popup.getByRole("button", { name: t.more });
      await inside(more);
      expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const heights = await popup
        .getByRole("option")
        .evaluateAll((rows) =>
          rows.slice(0, 5).map((row) => row.getBoundingClientRect().height),
        );
      for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      // A search that fails once: the retry fits as well.
      await popup.getByRole("combobox", { name: t.search }).fill("fail");
      const retry = popup.getByRole("button", { name: t.retry });
      await expect(retry).toBeVisible();
      await inside(retry);
      expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await inside(status);
    });
});
