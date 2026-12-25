import { expect, test, type Page } from "@playwright/test";

import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  INSPECTOR,
  openStudioState,
  RAIL,
  STAGE,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import {
  stateText,
  studioBanner,
  studioInspector,
  studioRail,
} from "../support/studio.ts";
import type { Variant } from "./variants.ts";

/*
 * The Studio's frame with its one banner (web UI redesign, stage 5, Task
 * 8): the version conflict and a refused save with what to fix first.
 * What these pictures are for is the frame (the bar, the banner, the
 * regions' edges, both themes, German): the rail, the stage and the
 * inspector are masked, since Tasks 10 to 13 rebuild them (plan "Visual
 * checks"; Task 22 lifts the masks). The window is snapped as it shows the
 * Studio.
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/**
 * What the frame's picture hides: the regions other tasks rebuild. The
 * stage by its landmark (with its padding): today's format chips reach
 * past their wrapper's edge.
 */
const masks = (page: Page, v: Variant) => [
  page.locator(RAIL),
  page.locator(STAGE),
  page.getByRole("region", { name: studio(v).editor.stage, exact: true }),
  page.locator(INSPECTOR),
  ...studioMasks(page),
];

/**
 * The paused clock of openStudioState stops the page's timers, and axe
 * waits on them: where axe runs it runs again, for the picture and the
 * checks. What moves with time (the canvas's clock and data) is masked.
 */
async function resumeForChecks(page: Page, v: Variant) {
  // Only where axe runs (Chromium at laptop size): elsewhere the picture
  // stays on the paused clock.
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

/**
 * What axe leaves out: the surfaces, and the masked regions, whose old
 * components Tasks 10 to 13 rebuild and check (the frame, the bar and the
 * banner are checked here).
 */
const AXE_EXCLUDE = [
  ...SURFACE_AXE_EXCLUDE,
  RAIL,
  STAGE,
  `${INSPECTOR} .studio-page`,
];

/** Saves by its key (no pointer resting on the bar), answered. */
async function saveAnswered(page: Page, dashboardId: string, status: number) {
  const answered = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.keyboard.press("ControlOrMeta+s");
  expect((await answered).status()).toBe(status);
}

test.describe("studio-conflict", () => {
  studioVariants((v) => {
    test(`studio-conflict ${v.id}`, async ({ page }) => {
      const t = studio(v);
      // Someone else saves after the Studio opened: the next Save is 409.
      const { dashboardId } = await openStudioState(page, v, {
        conflict: true,
      });
      await studioRail(page)
        .getByRole("button", { name: t.rail.add, exact: true })
        .click();
      await expect(stateText(page, v.locale, "unsaved")).toBeVisible();
      await saveAnswered(page, dashboardId, 409);
      const banner = studioBanner(page, t.editor.conflict);
      await expect(banner).toBeVisible();
      await expect(banner).toBeFocused();
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-conflict", v, {
        window: true,
        mask: masks(page, v),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-save-refused", () => {
  studioVariants((v) => {
    test(`studio-save-refused ${v.id}`, async ({ page }) => {
      const t = studio(v);
      // The first slide's duration under the least: a problem Save shows.
      // Typed here, not by the seed's `problems`: on a tablet the
      // inspector is a sheet that peeks (its fields inert) until opened.
      await openStudioState(page, v);
      const sheet = page.getByRole("button", {
        name: t.bar.sheetHandle,
        exact: true,
      });
      const tablet = v.size.name === "tablet";
      if (tablet) await sheet.click();
      await studioInspector(page)
        .getByRole("spinbutton", { name: t.slideTab.duration, exact: true })
        .first()
        .fill("1");
      // Escape in the sheet puts it back to peek (the tablet's start).
      if (tablet) {
        await page.keyboard.press("Escape");
        await expect(sheet).toHaveAttribute("aria-expanded", "false");
      }
      await expect(stateText(page, v.locale, "unsaved")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");
      const banner = studioBanner(page, t.banner.refusedTitle);
      await expect(banner).toBeVisible();
      await expect(banner).toBeFocused();
      await expect(
        banner.getByRole("group", { name: t.banner.refusedText }),
      ).toBeVisible();
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-save-refused", v, {
        window: true,
        mask: masks(page, v),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});
