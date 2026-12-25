import { expect, test, type Page } from "@playwright/test";

import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  INSPECTOR,
  openStudioState,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import type { Variant } from "./variants.ts";

/*
 * A compare widget's "Save as measure" at its preview step (web UI
 * redesign, stage 5, Task 14): what creating would make (the
 * preparation, the draft model, the measures), with "Create the draft"
 * and "Back", in the Data tab on the package. A region state: it snaps
 * the inspector (the sheet at tablet, half open with a widget selected,
 * Task 8's rule).
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/** axe leaves out the surfaces and the old fields of other families. */
const AXE_EXCLUDE = [...SURFACE_AXE_EXCLUDE, `${INSPECTOR} .studio-page`];

/** The inspector as its region shows it: the docked pane or the sheet. */
const inspectorRegion = (page: Page, v: Variant) =>
  page.getByRole("complementary", {
    name: studio(v).editor.inspector,
    exact: true,
  });

/** As studio-banner's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

test.describe("studio-compare", () => {
  studioVariants((v) => {
    test(`studio-compare-save-measure ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, { widget: "compare" });
      const t = studio(v);
      const inspector = page.locator(INSPECTOR);
      // The seed's visitors are a gauge, read as the latest value, which
      // a measure cannot be: the average is.
      const bottom = inspector.getByRole("group", {
        name: t.fields.compare.bottom,
        exact: true,
      });
      await bottom
        .getByRole("combobox", {
          name: t.fields.metric.aggregation,
          exact: true,
        })
        .click();
      // The list opens and closes on the page's timers, which the paused
      // clock holds.
      await page.clock.runFor(500);
      await page
        .getByRole("option", {
          name: v.locale === "de" ? "Mittelwert" : "Average",
          exact: true,
        })
        .click();
      await page.clock.runFor(500);
      const section = inspector.getByRole("group", {
        name: t.fields.compare.saveTitle,
        exact: true,
      });
      await section
        .getByRole("button", { name: t.compareMeasure.preview, exact: true })
        .click();
      const create = section.getByRole("button", {
        name: t.compareMeasure.create,
        exact: true,
      });
      await expect(create).toBeVisible();
      await expect(section.getByRole("listitem")).toHaveCount(3);
      // The preview in sight: the section's head at the body's top.
      await section.evaluate((element) =>
        element.scrollIntoView({ block: "start" }),
      );
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-compare-save-measure", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});
