import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { dashboardsDe } from "../../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../../apps/web/src/messages/dashboards/en.ts";
import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import {
  addSlideButton,
  moreButton,
  playButton,
  playLayer,
  showOnScreensButton,
  stateText,
} from "../support/studio.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  openStudioState,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import type { Variant } from "./variants.ts";

/*
 * The Studio's two layers of Task 19 (web UI redesign, stage 5): Play's
 * controls over the player, and "Show on screens" with the line that the
 * unsaved draft is not shown. A layer is snapped as the window shows it
 * (`checkAreaPage`'s `layer`).
 *
 * Behind a layer the Studio shows (Task 22 lifted the hiding of the rail,
 * the stage, the inspector and the bar). Play's player is a dashboard
 * surface, tv-safety's to check (and proven unchanged by a one-off
 * picture before and after Task 19): its live area stays hidden rather
 * than masked (a mask paints over the controls where they lie above it),
 * so the picture is the controls over the player's black root.
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;
const flyoutText = (v: Variant) =>
  (v.locale === "de" ? dashboardsDe : dashboardsEn)
    .showOnScreens as typeof dashboardsEn.showOnScreens;

// The live player (clock, live data), tv-safety's to check: hidden under
// Play's controls.
const PLAYER = `.play-mode .play-stage, .play-mode .play-stage * { visibility: hidden !important; }`;

const AXE_EXCLUDE = SURFACE_AXE_EXCLUDE;

/** As studio-banner's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

/**
 * Opens one of the bar's layers: from the bar from 1,020 px, from More
 * below (the tablet).
 */
async function openFromBar(
  page: Page,
  v: Variant,
  button: Locator,
  item: string,
) {
  if (v.size.name === "tablet") {
    // The menu opens on the page's timers, which the paused clock holds.
    await moreButton(page, v.locale).click();
    await page.clock.runFor(500);
    await page.getByRole("menuitem", { name: item, exact: true }).click();
    await page.clock.runFor(500);
  } else {
    await button.click();
  }
}

async function snapLayer(
  page: Page,
  v: Variant,
  name: string,
  layer: Locator,
  { hidePlayer = false } = {},
) {
  if (hidePlayer) await page.addStyleTag({ content: PLAYER });
  await resumeForChecks(page, v);
  await checkAreaPage(page, name, v, {
    layer,
    target: layer,
    // Play's root covers the Studio and its canvas clock whole, and the
    // player's own clock is hidden: no mask to paint over the controls.
    mask: hidePlayer ? [] : studioMasks(page),
    axeExclude: AXE_EXCLUDE,
  });
}

test.describe("studio-play-controls", () => {
  studioVariants((v) => {
    test(`studio-play-controls ${v.id}`, async ({ page }) => {
      // With reduced motion the controls stay (they fade after 3 s
      // otherwise), so the picture does not depend on the clock.
      await page.emulateMedia({ reducedMotion: "reduce" });
      // Two slides, the second selected: Play starts on it, and every
      // control is enabled.
      const { names } = await openStudioState(page, v, {
        slides: "empty-slide",
      });
      const t = studio(v);
      await openFromBar(page, v, playButton(page, v.locale), t.editor.play);
      const layer = playLayer(page, v.locale, names.dashboard);
      await expect(layer).toBeFocused();
      const controls = layer.getByRole("group", {
        name: t.play.controls,
        exact: true,
      });
      // "Slide 2 of 2" (the second slide selected): the position line is
      // filled in.
      await expect(controls).toContainText(/\d/);
      await snapLayer(page, v, "studio-play-controls", layer, {
        hidePlayer: true,
      });
    });
  });
});

test.describe("studio-show-on-screens", () => {
  studioVariants((v) => {
    test(`studio-show-on-screens ${v.id}`, async ({ page }) => {
      const { names } = await openStudioState(page, v, { screens: true });
      const t = studio(v);
      // Unsaved: the flyout says screens show the saved version.
      await addSlideButton(page, v.locale).click();
      await expect(stateText(page, v.locale, "unsaved")).toBeVisible();
      await openFromBar(
        page,
        v,
        showOnScreensButton(page, v.locale, 2),
        t.editor.showOnTvsCount.replace("{count}", "2"),
      );
      const flyout = page.getByRole("dialog", {
        name: flyoutText(v).title,
        exact: true,
      });
      await expect(flyout).toContainText(t.showOnScreens.unsaved);
      for (const screen of [names.screenLobby, names.screenDesk])
        await expect(
          flyout.getByRole("checkbox", { name: new RegExp(`^${screen}`) }),
        ).toBeChecked();
      await snapLayer(page, v, "studio-show-on-screens", flyout);
    });
  });
});
