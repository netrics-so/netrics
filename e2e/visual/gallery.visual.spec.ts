import { expect, test } from "@playwright/test";

import { galleryDe } from "../../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../../apps/web/src/messages/gallery/en.ts";
import {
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
  "empty-state",
  "skeleton",
  "spinner",
  "avatars",
  "icons",
  "form",
] as const;

/**
 * The gallery (/gallery) in every size, language and theme: each section
 * against its baseline, axe, and no sideways scrolling at 320 px. No
 * session and no cookies: ?theme and ?locale decide the look.
 */
forEachVariant({}, (v) => {
  test(`gallery ${v.id}`, async ({ page, context }) => {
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
    await expect(
      page.getByRole("heading", { level: 1, name: text.title }),
    ).toBeVisible();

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
    await expect(page.locator('[data-slot="tooltip-content"]')).toBeVisible();
    await snap(page, "tooltip", v, page.getByTestId("gallery-tooltip"));
    await page.getByTestId("gallery-tooltip-trigger").blur();

    // The Select opens by keyboard, over the page (a portal), with its
    // options scrolling inside; Escape closes it and focus returns.
    const zone = page.getByTestId("gallery-select-open").getByRole("combobox");
    // Section at the top of the viewport, so the popup opens downwards.
    await page
      .getByTestId("gallery-select-open")
      .evaluate((section) => section.scrollIntoView({ block: "start" }));
    await zone.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
    const popup = page.locator('[data-slot="select-content"][data-open]');
    await expect(popup).toBeVisible();
    await expect(popup).not.toHaveAttribute("data-starting-style");
    await snap(page, "select-open", v, page.getByTestId("gallery-select-open"));
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(zone).toBeFocused();
    await zone.blur();
    await expectNoA11yViolations(page);

    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  });
});
