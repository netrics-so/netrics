import { expect, type Locator, type Page } from "@playwright/test";

import { galleryDe } from "../../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./labels.ts";
import { gotoReady } from "./ready.ts";

// What the layer journeys share (shell-layers*.spec.ts).
export function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .layers as typeof galleryEn.gallery.layers;
}

export async function openGallery(page: Page, locale: Locale) {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  await expect(page.getByTestId("gallery-layers")).toBeVisible();
}

/**
 * Whether the focused element is inside `layer`. Base UI's focus guards
 * (hidden spans at the layer's edges) take the focus for a moment when Tab
 * wraps and hand it on in the next frame: wait for that.
 */
export const focusIn = (layer: Locator) =>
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
export const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160));

export const flyout = (page: Page) => page.locator('[data-slot="flyout"]');

/** Opened, its enter transition done. */
export async function opened(layer: Locator) {
  await expect(layer).toBeVisible();
  await expect(layer).not.toHaveAttribute("data-starting-style");
}

/**
 * Opened and still: its opening motion over. A menu grows from its
 * trigger's corner and moves a few pixels as it opens (DropdownMenu),
 * items far from that corner by more than half their height. Playwright
 * finds an item still before that motion starts; when the motion runs
 * between the press and the release of its click, the two land on
 * different items and the click reaches neither (#1324). Wait for this
 * before clicking inside a layer that has just opened.
 */
export async function still(layer: Locator) {
  await opened(layer);
  await expect
    .poll(() => layer.evaluate((element) => element.getAnimations().length))
    .toBe(0);
}
