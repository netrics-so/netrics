import { expect, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { dashboardsDe } from "../../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../../apps/web/src/messages/dashboards/en.ts";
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
import type { StudioSeedOptions } from "./studio-seed.ts";
import {
  allFormatsToggle,
  backToAutoButton,
  deviceSelect,
  formatCards,
  formatTab,
  studioStage,
} from "../support/studio.ts";
import type { Variant } from "./variants.ts";

/*
 * The Studio's previews (web UI redesign, stage 5, Task 12): a format's
 * device preview with the head's device choice, Customize and Make
 * primary (blocked, its slides named under the head); the custom format
 * editor with its head, pages, review line and hidden list; all formats
 * as cards; the Phone scroll view. The device screens and the canvas are
 * the dashboard surface: tv-safety's to check, left out of axe here; the
 * canvas header's clock is masked.
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/** As studio-stage's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

/**
 * Opens the Studio as `seed` says, chooses a format by its tab (or all
 * formats), waits for `ready`, and snaps the stage.
 */
function previewState(
  name: string,
  seed: StudioSeedOptions,
  choose: (page: Page, v: Variant) => Promise<void>,
) {
  test.describe(name, () => {
    studioVariants((v) => {
      test(`${name} ${v.id}`, async ({ page }) => {
        await openStudioState(page, v, seed);
        await choose(page, v);
        // The page's timers (a tab's indicator, the frame's measure) run
        // on the paused clock.
        await page.clock.runFor(500);
        await resumeForChecks(page, v);
        await checkAreaPage(page, name, v, {
          // The window as it shows the Studio (the frame fills it), the
          // stage cut out of it.
          window: true,
          target: page.locator(STAGE),
          // The clocks in the device screens too (on the cards they are
          // hidden from the accessibility tree, so not found by role).
          mask: [...studioMasks(page), page.locator(".device-screen time")],
          axeExclude: SURFACE_AXE_EXCLUDE,
        });
      });
    });
  });
}

previewState("studio-device-preview", {}, async (page, v) => {
  await formatTab(page, /\b9:16\b/).click();
  await expect(deviceSelect(page, v.locale)).toHaveText(
    studio(v).formats.device["tv-portrait"],
  );
  await expect(
    studioStage(page).locator('[data-device="tv-portrait"] .device-screen'),
  ).toBeVisible();
});

previewState(
  "studio-custom-format",
  { slides: "custom-9x16" },
  async (page, v) => {
    await formatTab(page, /\b9:16\b/).click();
    await expect(backToAutoButton(page, v.locale)).toBeVisible();
    await expect(
      studioStage(page).getByText(
        studio(v).formats.customHead.replace("{ratio}", "9:16"),
        { exact: true },
      ),
    ).toBeVisible();
  },
);

previewState("studio-all-formats", {}, async (page, v) => {
  await allFormatsToggle(page, v.locale).click();
  await expect(formatCards(page, v.locale)).toHaveCount(6);
  await expect(studioStage(page).locator(".device-screen")).toHaveCount(6);
});

previewState("studio-scroll-view", {}, async (page, v) => {
  const phone = (v.locale === "de" ? dashboardsDe : dashboardsEn).formatNames
    .scroll;
  await formatTab(page, new RegExp(`^${phone}\\b`)).click();
  await expect(
    studioStage(page).locator(".device-viewport--scroll .scroll-view"),
  ).toBeVisible();
});
