import { expect, test } from "@playwright/test";

import { galleryDe } from "../../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../../apps/web/src/messages/gallery/en.ts";
import {
  expectLayerOpen,
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
  forEachVariant,
  snap,
  useSize,
} from "./variants.ts";

/** Gallery sections snapped as they render (the tooltip separately, open). */
const SECTIONS = [
  "tokens",
  "buttons",
  "icon-buttons",
  "status-chips",
  "kbd",
  "banners",
  "tabs",
  "stat-tiles",
  "cards",
  "empty-state",
  "skeleton",
  "spinner",
  "avatars",
  "icons",
  "form",
  "command",
] as const;

/**
 * The gallery (/gallery) in every size, language and theme: each section
 * against its baseline, axe, and no sideways scrolling at 320 px. No
 * session and no cookies: ?theme and ?locale decide the look.
 */
forEachVariant({}, (v) => {
  test(`gallery ${v.id}`, async ({ page, context }, testInfo) => {
    // WebKit: its whole-page axe runs take most of two minutes on a busy
    // machine, at every size since the gallery grew (Command, Drawer).
    test.slow(
      testInfo.project.name === "webkit",
      "WebKit's axe runs on the whole gallery are slow",
    );
    const text = (v.locale === "de" ? galleryDe : galleryEn).gallery;
    await useSize(page, v);
    const response = await page.goto(
      `/gallery?theme=${v.theme}&locale=${v.locale}`,
    );
    // Served as is: no sign-in redirect, no session needed.
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/gallery");
    expect(await context.cookies()).toEqual([]);
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
    // CSS locators and count or attribute waits throughout: in the
    // container's Firefox, role queries and visibility checks crashed the
    // page (expectLayerOpen).
    await expect(page.locator("h1")).toHaveText(text.title);

    // Client-side state the snapshots depend on: the sample avatar picture
    // has loaded, and the tab list's edge fade matches its scroll state.
    const pictures = page.getByTestId("gallery-avatars").locator("img");
    await expect(pictures).toHaveCount(2);
    for (const picture of await pictures.all())
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete))
        .toBe(true);
    const tabList = page.locator('[data-slot="tabs-list"]');
    await expect
      .poll(() =>
        tabList.evaluate((list) => {
          const start = list.scrollLeft > 1;
          const end = list.scrollWidth - list.clientWidth - list.scrollLeft > 1;
          return (
            start === list.hasAttribute("data-fade-start") &&
            end === list.hasAttribute("data-fade-end")
          );
        }),
      )
      .toBe(true);

    for (const section of SECTIONS)
      await snap(page, section, v, page.getByTestId(`gallery-${section}`));

    // The tooltip opens on keyboard focus (and shows its Kbd).
    await page.getByTestId("gallery-tooltip-trigger").focus();
    await expectLayerOpen(page.locator('[data-slot="tooltip-content"]'));
    await snap(page, "tooltip", v, page.getByTestId("gallery-tooltip"));
    await page.getByTestId("gallery-tooltip-trigger").blur();

    // A control disabled with a reason shows it on keyboard focus: once
    // per theme and language, laptop, Chromium (the reason's tooltip).
    if (testInfo.project.name === "chromium" && v.size.name === "laptop") {
      const reasoned = page.getByTestId("gallery-disabled-reason-button");
      await reasoned.focus();
      const reason = page.locator('[data-slot="tooltip-content"]');
      await expectLayerOpen(reason);
      await snap(page, "disabled-reason-open", v, reason);
      await reasoned.blur();
      await expect(reason).toHaveCount(0);
    }

    // The Select opens by keyboard, over the page (a portal), with its
    // options scrolling inside; Escape closes it and focus returns.
    const zone = page
      .getByTestId("gallery-select-open")
      .locator('[data-slot="select-trigger"]');
    // Section at the top of the viewport, so the popup opens downwards.
    await page
      .getByTestId("gallery-select-open")
      .evaluate((section) => section.scrollIntoView({ block: "start" }));
    await zone.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
    const popup = page.locator('[data-slot="select-content"][data-open]');
    await expectLayerOpen(popup);
    await snap(page, "select-open", v, page.getByTestId("gallery-select-open"));
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(zone).toBeFocused();
    await zone.blur();

    // Each layer open (flyout, modals, menu, popover): the layer itself
    // against its baseline, axe with it open, then Escape closes it and
    // the focus is back on its trigger. CSS and test-id locators only (see
    // the Firefox note below).
    const layers = [
      ["flyout", "gallery-layers-edit", '[data-slot="flyout"]'],
      ["modal", "gallery-layers-confirm", '[data-slot="modal"]'],
      ["modal-long", "gallery-layers-long", '[data-slot="modal"]'],
      ["menu", "gallery-layers-menu", '[data-slot="dropdown-menu-content"]'],
      ["popover", "gallery-layers-popover", '[data-slot="popover-content"]'],
      ["drawer", "gallery-drawer-open", '[data-slot="drawer"]'],
    ] as const;
    for (const [name, trigger, selector] of layers) {
      const opener = page.getByTestId(trigger);
      await opener.click();
      const layer = page.locator(selector);
      await expectLayerOpen(layer);
      await snap(page, name, v, layer);
      // Not with the drawer open: axe hung in WebKit there (the shell's
      // phone drawer is checked by axe in shell.visual.spec.ts).
      if (name !== "drawer") await expectNoA11yViolations(page);
      await page.keyboard.press("Escape");
      await expect(layer).toHaveCount(0);
      await expect(opener).toBeFocused();
      await opener.blur();
    }

    // Behaviour of the choice controls, once (after the snapshots, which
    // they change): a click on the control or on its text toggles exactly
    // once (the row is a <label> around Base UI's span and hidden input),
    // and the arrow keys move a segmented control's choice. CSS locators,
    // not getByRole: in this page Firefox's content process crashed after
    // Playwright's role queries (reproducible, only in the container).
    if (v.id === "wide-en-light") {
      const form = page.getByTestId("gallery-form");
      const row = (slot: string, label: string) =>
        form
          .locator(`[data-slot="${slot}-field"]`, {
            has: page.getByText(label, { exact: true }),
          })
          .first();

      const pause = row("switch", text.form.pause);
      const toggle = pause.locator('[role="switch"]');
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await pause.getByText(text.form.pause, { exact: true }).click();
      await expect(toggle).toHaveAttribute("aria-checked", "false");

      const weekly = row("checkbox", text.form.weekly);
      const box = weekly.locator('[role="checkbox"]');
      await expect(box).toHaveAttribute("aria-checked", "false");
      await box.click();
      await expect(box).toHaveAttribute("aria-checked", "true");
      await weekly.getByText(text.form.weekly, { exact: true }).click();
      await expect(box).toHaveAttribute("aria-checked", "false");

      const checked = form
        .locator('[data-slot="segmented-control"]')
        .first()
        .locator('[role="radio"][aria-checked="true"]');
      await expect(checked).toHaveText(text.form.every15);
      await checked.focus();
      await page.keyboard.press("ArrowRight");
      await expect(checked).toHaveText(text.form.hourly);
      await expect(checked).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(checked).toHaveText(text.form.every15);
    }

    await expectNoA11yViolations(page);

    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  });
});

/**
 * The page frame (/gallery/page-frame): the long demo page in the shell's
 * stand-in, at the top (breadcrumb, title, meta, actions or the phone's
 * overflow button, sections) and scrolled past the title (the pinned bar
 * with title and primary action over the list), each against its
 * baseline with axe. Its own test, so the wide gallery's axe runs stay as
 * they were. CSS and test-id locators only (Firefox, see above).
 */
forEachVariant({}, (v) => {
  test(`page frame ${v.id}`, async ({ page }, testInfo) => {
    // Two whole-page axe runs on a long page: slow in WebKit on a busy
    // machine, as the gallery's are.
    test.slow(
      testInfo.project.name === "webkit",
      "WebKit's axe runs on the long page are slow",
    );
    await useSize(page, v);
    const response = await page.goto(
      `/gallery/page-frame?theme=${v.theme}&locale=${v.locale}`,
    );
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    const container = page.getByTestId("page-frame-demo");
    await expect(container.locator("h1")).toHaveCount(1);
    const bar = page.getByTestId("page-bar");
    await expect(bar).not.toHaveAttribute("data-pinned");
    // The pointer on the strip at the top, off anything with a hover look.
    await page.mouse.move(2, 2);

    await snap(page, "page-frame-top", v);
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);

    // The same offset every run: the title is gone, the list under the bar.
    await container.evaluate((element) => element.scrollTo({ top: 640 }));
    await expect(bar).toHaveAttribute("data-pinned", "true");
    await expect
      .poll(() => bar.evaluate((element) => getComputedStyle(element).opacity))
      .toBe("1");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await snap(page, "page-frame-scrolled", v);
    await expectNoA11yViolations(page);
  });
});
