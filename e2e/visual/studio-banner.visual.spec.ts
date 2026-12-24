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
import { stateText, studioBanner, studioRail } from "../support/studio.ts";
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

/** What the frame's picture hides: the regions other tasks rebuild. */
const masks = (page: Page) => [
  page.locator(RAIL),
  page.locator(STAGE),
  page.locator(INSPECTOR),
  ...studioMasks(page),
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
      await checkAreaPage(page, "studio-conflict", v, {
        window: true,
        mask: masks(page),
        axeExclude: SURFACE_AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-save-refused", () => {
  studioVariants((v) => {
    test(`studio-save-refused ${v.id}`, async ({ page }) => {
      const t = studio(v);
      // The first slide's duration under the least: a problem Save shows.
      await openStudioState(page, v, { problems: true });
      await expect(stateText(page, v.locale, "unsaved")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");
      const banner = studioBanner(page, t.banner.refusedTitle);
      await expect(banner).toBeVisible();
      await expect(banner).toBeFocused();
      await expect(
        banner.getByRole("group", { name: t.banner.refusedText }),
      ).toBeVisible();
      await checkAreaPage(page, "studio-save-refused", v, {
        window: true,
        mask: masks(page),
        axeExclude: SURFACE_AXE_EXCLUDE,
      });
    });
  });
});
