import { expect, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  openStudioState,
  STAGE,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import { canvasGroup, studioStage } from "../support/studio.ts";
import type { Variant } from "./variants.ts";

/*
 * The Studio's stage (web UI redesign, stage 5, Task 11): the stage head
 * with the format tabs and "All formats", the line above the canvas, the
 * canvas box fitted to the stage, the status line with the clipboard
 * group, and the overlay on the canvas. Two states: a widget selected
 * (its ring and eight handles) and an empty slide (the empty state over
 * the canvas). The canvas itself is the dashboard surface: tv-safety's
 * to check, left out of axe here; its clock is masked.
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/**
 * The paused clock of openStudioState stops the page's timers, and axe
 * waits on them: where axe runs (Chromium at laptop size) it runs again.
 */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

test.describe("studio-widget-selected", () => {
  studioVariants((v) => {
    test(`studio-widget-selected ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, { widget: "metric" });
      const selected = canvasGroup(page, v.locale).locator(
        "button[aria-pressed=true]",
      );
      await expect(selected).toHaveCount(1);
      await expect(selected.locator("[data-handle]")).toHaveCount(8);
      await expect(
        studioStage(page).getByRole("group", {
          name: studio(v).stage.clipboard,
          exact: true,
        }),
      ).toBeVisible();
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-widget-selected", v, {
        // The window as it shows the Studio (the frame fills it), the
        // stage cut out of it.
        window: true,
        target: page.locator(STAGE),
        mask: studioMasks(page),
        axeExclude: SURFACE_AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-empty-slide", () => {
  studioVariants((v) => {
    test(`studio-empty-slide ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, { slides: "empty-slide" });
      const t = studio(v).stage;
      // The empty state's whole form or its short form (Task 20: both in
      // the page, a container query on the canvas's height shows one).
      await expect(
        canvasGroup(page, v.locale)
          .getByText(t.emptyTitle, { exact: true })
          .filter({ visible: true }),
      ).toBeVisible();
      await expect(
        canvasGroup(page, v.locale).getByRole("button", {
          name: t.addWidget,
          exact: true,
        }),
      ).toBeVisible();
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-empty-slide", v, {
        // The window as it shows the Studio (the frame fills it), the
        // stage cut out of it.
        window: true,
        target: page.locator(STAGE),
        mask: studioMasks(page),
        axeExclude: SURFACE_AXE_EXCLUDE,
      });
    });
  });
});
