import { expect, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { ORIGIN } from "../support/origin.ts";
import {
  editSlideButton,
  inspectorRegion,
  moreButton,
  reviewNote,
  sheetHandle,
  slideSheet,
} from "../support/studio.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  INSPECTOR,
  openStudioState,
  studioMasks,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import { seedStudio } from "./studio-seed.ts";
import { settle, stopClock } from "./surface-clock.ts";
import { pageVariants, useSize, type Variant } from "./variants.ts";

/*
 * The Studio on a tablet and a phone (web UI redesign, stage 5, Task 20).
 * `studio-tablet-sheet-full`: at tablet the inspector's sheet at full
 * (the slide inspector, nothing selected), the sheet snapped as its
 * region. `studio-review-slide-sheet`: on a phone, review mode's slide
 * sheet for the first slide, a layer over review mode (Task 20's own,
 * nothing of another task behind it but the preview's surface, whose
 * clock is masked). axe and the 320 px check run on the light English
 * variant of each.
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/**
 * axe waits on timers the paused clock stops: the clock runs again where
 * checkAreaPage runs axe (the state's check variant, and every light
 * phone).
 */
async function resumeForChecks(page: Page, v: Variant, check: string) {
  if (
    test.info().project.name === "chromium" &&
    (v.id === check || (v.size.name === "phone" && v.theme === "light"))
  )
    await page.clock.resume();
}

test.describe("studio-tablet-sheet-full", () => {
  pageVariants(
    ["tablet-en-light", "tablet-en-dark"],
    (v) => {
      test(`studio-tablet-sheet-full ${v.id}`, async ({ page }) => {
        await openStudioState(page, v);
        const handle = sheetHandle(page, v.locale);
        // Peek → half → full, by the handle's key.
        await handle.focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
        await page.clock.runFor(1_000);
        await expect(handle).toHaveAttribute("aria-expanded", "true");
        await expect(
          page.locator(INSPECTOR).getByRole("tab", {
            name: studio(v).inspector.slide,
            exact: true,
          }),
        ).toBeVisible();
        // The handle keeps the focus ring out of the picture.
        await handle.blur();
        await resumeForChecks(page, v, "tablet-en-light");
        // No mask: the canvas's clock is behind the sheet, out of sight
        // (a mask would paint over the sheet).
        await checkAreaPage(page, "studio-tablet-sheet-full", v, {
          window: true,
          target: inspectorRegion(page, v.locale),
          axeExclude: SURFACE_AXE_EXCLUDE,
        });
      });
    },
    { checks: ["tablet-en-light"] },
  );
});

test.describe("studio-review-slide-sheet", () => {
  pageVariants(
    ["phone-en-light", "phone-en-dark", "phone-de-light"],
    (v) => {
      test(`studio-review-slide-sheet ${v.id}`, async ({ page }) => {
        await useSize(page, v);
        const seeded = await seedStudio(page, { locale: v.locale });
        await page
          .context()
          .addCookies([{ name: THEME_COOKIE, value: v.theme, url: ORIGIN }]);
        const tick = await stopClock(page);
        await page.goto(
          `/workspaces/${seeded.workspaceId}/dashboards/${seeded.dashboardId}/studio`,
        );
        await expect(page.locator("html")).toHaveAttribute(
          "data-theme",
          v.theme,
        );
        await settle(tick, moreButton(page, v.locale), []);
        await expect(reviewNote(page, v.locale)).toBeVisible();
        await editSlideButton(page, v.locale, 1).click();
        const sheet = slideSheet(page, v.locale, 1);
        await expect(sheet).toBeVisible();
        await expect(
          sheet.getByRole("group", {
            name: studio(v).review.widgetTitles,
            exact: true,
          }),
        ).toBeVisible();
        // The sheet's rise has run.
        await tick(1_000);
        await resumeForChecks(page, v, "phone-en-light");
        await checkAreaPage(page, "studio-review-slide-sheet", v, {
          layer: sheet,
          target: sheet,
          mask: studioMasks(page),
          axeExclude: SURFACE_AXE_EXCLUDE,
        });
      });
    },
    { checks: ["phone-en-light"] },
  );
});
