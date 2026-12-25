import { expect, test, type Page } from "@playwright/test";

import { dataDe } from "../../apps/web/src/messages/data/de.ts";
import { dataEn } from "../../apps/web/src/messages/data/en.ts";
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
 * A table-bound measure widget's Data tab (web UI redesign, stage 5, Task
 * 15): the Source (a manual table, its kind), the value with its field
 * and aggregation, the split, the period and the filter, on the package.
 * A region state: it snaps the inspector (the sheet at tablet, half open
 * with a widget selected, Task 8's rule).
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;
const data = (v: Variant) =>
  (v.locale === "de" ? dataDe : dataEn).data as typeof dataEn.data;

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

test.describe("studio-table-measure", () => {
  studioVariants((v) => {
    test(`studio-table-measure ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, { widget: "measure-table" });
      const inspector = page.locator(INSPECTOR);
      // The source and the value are read: the table and its field.
      await expect(
        inspector.getByRole("combobox", {
          name: studio(v).fields.measure.source,
          exact: true,
        }),
      ).toContainText("Orders");
      await expect(
        inspector.getByRole("combobox", {
          name: data(v).dashboard.table.field,
          exact: true,
        }),
      ).toHaveText("Amount");
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-table-measure", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});
