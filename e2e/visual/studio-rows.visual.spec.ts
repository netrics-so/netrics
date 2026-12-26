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
 * A rows widget's Data tab with three columns (web UI redesign, stage 5,
 * Task 16): the Source with its mark, one section per column (its field,
 * heading, Move up, Move down, Remove), "Add column", Sort by, Order, Rows
 * and the row filter, on the package. The seed's widget has two columns;
 * the third ("Changed") is added here, as a person adds one. A region
 * state: it snaps the inspector (the sheet at tablet, half open with a
 * widget selected, Task 8's rule), and German at tablet too.
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;
const rows = (v: Variant) =>
  ((v.locale === "de" ? dataDe : dataEn).data as typeof dataEn.data).dashboard
    .rows;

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

test.describe("studio-rows", () => {
  studioVariants(
    (v) => {
      test(`studio-rows ${v.id}`, async ({ page }) => {
        await openStudioState(page, v, { widget: "rows" });
        const inspector = page.locator(INSPECTOR);
        const columns = inspector.getByRole("group", {
          name: rows(v).columns,
          exact: true,
        });
        await expect(
          inspector.getByRole("combobox", {
            name: studio(v).fields.measure.source,
            exact: true,
          }),
        ).toContainText("Services");
        // The third column, added as a person adds one. The popup's
        // transitions run on the paused clock too.
        await columns
          .getByRole("combobox", { name: rows(v).add, exact: true })
          .click();
        await page.clock.runFor(500);
        await page
          .locator('[data-slot="combobox-content"]:visible')
          .getByRole("option", { name: "Changed", exact: true })
          .click();
        await page.clock.runFor(1_500);
        await expect(
          columns.getByText(rows(v).columnNumber.replace("{number}", "3"), {
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          columns.getByRole("button", {
            name: rows(v).moveDown.replace("{number}", "3"),
            exact: true,
          }),
        ).toHaveAttribute("aria-disabled", "true");
        await resumeForChecks(page, v);
        await checkAreaPage(page, "studio-rows", v, {
          window: true,
          target: inspectorRegion(page, v),
          mask: studioMasks(page),
          axeExclude: AXE_EXCLUDE,
        });
      });
    },
    ["tablet-de-light"],
  );
});
