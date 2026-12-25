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
  chooseImageFlyout,
  imageField,
  openInspectorTab,
} from "../support/studio.ts";
import type { Variant } from "./variants.ts";

/*
 * The rebuilt inspector (web UI redesign, stage 5, Task 13): nothing
 * selected (the slide inspector on its Slide tab), a metric widget's
 * Layout tab, and the Choose image flyout over the Studio. A region state
 * snaps the inspector (the sheet at tablet, on Task 8's rule: peek with
 * nothing selected, half with a widget); the layer snaps the window with
 * everything behind it that other tasks rebuild hidden (the rail, the
 * stage, the inspector and the bar; Task 22 shows them again).
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/** axe leaves out the surfaces and the old fields Tasks 14 to 18 rebuild. */
const AXE_EXCLUDE = [...SURFACE_AXE_EXCLUDE, `${INSPECTOR} .studio-page`];

/**
 * The inspector as its region shows it: the docked pane, or at tablet the
 * sheet with its handle and title.
 */
const inspectorRegion = (page: Page, v: Variant) =>
  page.getByRole("complementary", {
    name: studio(v).editor.inspector,
    exact: true,
  });

/**
 * Behind the layer, what other tasks rebuild is hidden rather than
 * masked: a mask paints over the flyout where it lies above them.
 */
const BEHIND_LAYER = `${RAIL}, ${STAGE}, aside:has(${INSPECTOR}), [data-testid="studio-bar"] { visibility: hidden !important; }`;

/** As studio-banner's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

test.describe("studio-slide-tab", () => {
  studioVariants((v) => {
    test(`studio-slide-tab ${v.id}`, async ({ page }) => {
      await openStudioState(page, v);
      await expect(
        page
          .locator(INSPECTOR)
          .getByRole("tab", { name: studio(v).inspector.slide, exact: true }),
      ).toHaveAttribute("aria-selected", "true");
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-slide-tab", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-layout-tab", () => {
  studioVariants((v) => {
    test(`studio-layout-tab ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, { widget: "metric" });
      await openInspectorTab(page, v.locale, "layout");
      // The tab it left hides once its exit has run (Base UI's panels
      // wait for the end of their transition), on the paused clock too.
      await page.clock.runFor(500);
      await expect(
        page.locator(INSPECTOR).getByRole("combobox", {
          name: studio(v).widgetPanel.type,
          exact: true,
        }),
      ).toBeHidden();
      await expect(
        page.locator(INSPECTOR).getByRole("spinbutton", {
          name: studio(v).inspector.column,
          exact: true,
        }),
      ).toBeVisible();
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-layout-tab", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-choose-image", () => {
  studioVariants((v) => {
    test(`studio-choose-image ${v.id}`, async ({ page }) => {
      const t = studio(v);
      await openStudioState(page, v);
      // On a tablet the sheet peeks (its fields inert) until opened.
      if (v.size.name === "tablet")
        await page
          .getByRole("button", { name: t.bar.sheetHandle, exact: true })
          .click();
      await imageField(page, t.slideTab.background)
        .getByRole("button", { name: t.images.change, exact: true })
        .click();
      const flyout = chooseImageFlyout(page, v.locale);
      await expect(flyout).toBeVisible();
      await page.addStyleTag({ content: BEHIND_LAYER });
      // At tablet the sheet handle's click can leave the shell's frame
      // scrolled sideways by the menu's width (a frame wider than the
      // window; listed in Task 13's report): the picture is of the layer,
      // so the page behind it is put back first.
      await page.evaluate(() => {
        for (const element of document.querySelectorAll("*"))
          if (element.scrollLeft !== 0) element.scrollLeft = 0;
      });
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-choose-image", v, {
        layer: flyout,
        target: flyout,
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});
