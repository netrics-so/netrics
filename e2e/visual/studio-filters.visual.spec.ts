import { expect, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { filterBar, filterBarText } from "../support/filter-bar.ts";
import { ORIGIN } from "../support/origin.ts";
import { openInspectorTab } from "../support/studio.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  INSPECTOR,
  openStudioState,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import { seedStudio } from "./studio-seed.ts";
import { settle, stopClock } from "./surface-clock.ts";
import { pageVariants, useSize, type Variant } from "./variants.ts";

/*
 * The slide inspector's Filters and Dashboard tabs and the filter bar's
 * phone sheet (web UI redesign, stage 5, Task 18). The tabs snap the
 * inspector (the sheet at tablet, opened, as a person opens it to reach
 * the tabs); the Filters tab on the seed's shared filter "Store", the
 * Dashboard tab with nothing of the seed's changed, plus German at
 * tablet. The sheet is the dashboard page's below 720 px (it does not
 * exist from 720 px), open over the page with the seed's filter, the
 * page behind it hidden (the surface is tv-safety's).
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/** The inspector as its region shows it: the pane, or the tablet's sheet. */
const inspectorRegion = (page: Page, v: Variant) =>
  page.getByRole("complementary", {
    name: studio(v).editor.inspector,
    exact: true,
  });

/** As studio-inspector's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

/** At tablet the sheet opens first (the tabs are in it), then the tab. */
async function showTab(page: Page, v: Variant, tab: "filters" | "dashboard") {
  if (v.size.name === "tablet") {
    const handle = page.getByRole("button", {
      name: studio(v).bar.sheetHandle,
      exact: true,
    });
    if ((await handle.getAttribute("aria-expanded")) !== "true")
      await handle.click();
  }
  await openInspectorTab(page, v.locale, tab);
  // The tab it left hides once its exit has run, on the paused clock too.
  await page.clock.runFor(500);
}

test.describe("studio-filters-tab", () => {
  studioVariants((v) => {
    test(`studio-filters-tab ${v.id}`, async ({ page }) => {
      const { names } = await openStudioState(page, v, { filters: true });
      await showTab(page, v, "filters");
      const t = studio(v).filtersTab;
      await expect(
        page
          .locator(INSPECTOR)
          .getByRole("button", { name: t.removeFilter, exact: true }),
      ).toBeVisible();
      await expect(
        page
          .locator(INSPECTOR)
          .getByRole("textbox", { name: t.label, exact: true }),
      ).toHaveValue(names.filter);
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-filters-tab", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: SURFACE_AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-dashboard-tab", () => {
  studioVariants(
    (v) => {
      test(`studio-dashboard-tab ${v.id}`, async ({ page }) => {
        const { names } = await openStudioState(page, v);
        await showTab(page, v, "dashboard");
        await expect(
          page.locator(INSPECTOR).getByRole("textbox", {
            name: studio(v).dashboardTab.name,
            exact: true,
          }),
        ).toHaveValue(names.dashboard);
        await resumeForChecks(page, v);
        await checkAreaPage(page, "studio-dashboard-tab", v, {
          window: true,
          target: inspectorRegion(page, v),
          mask: studioMasks(page),
          axeExclude: SURFACE_AXE_EXCLUDE,
        });
      });
    },
    ["tablet-de-light"],
  );
});

test.describe("dashboard-filter-sheet", () => {
  // Below 720 px only: from 720 px the bar is a row of buttons.
  pageVariants(
    ["phone-en-light", "phone-en-dark"],
    (v) => {
      test(`dashboard-filter-sheet ${v.id}`, async ({ page }) => {
        await useSize(page, v);
        const seeded = await seedStudio(page, {
          locale: v.locale,
          filters: true,
        });
        await page
          .context()
          .addCookies([{ name: THEME_COOKIE, value: v.theme, url: ORIGIN }]);
        const tick = await stopClock(page);
        await page.goto(
          `/workspaces/${seeded.workspaceId}/dashboards/${seeded.dashboardId}`,
        );
        await expect(page.locator("html")).toHaveAttribute(
          "data-theme",
          v.theme,
        );
        const t = filterBarText(v.locale);
        const open = filterBar(page, v.locale).getByRole("button", {
          name: t.filters,
          exact: true,
        });
        await settle(tick, open, [page.getByTestId("dashboard-surface")]);
        await open.click();
        const sheet = page.getByRole("dialog", {
          name: t.filters,
          exact: true,
        });
        await expect(sheet).toBeVisible();
        await expect(
          sheet.getByRole("combobox", { name: seeded.names.filter }),
        ).toBeVisible();
        // The sheet's rise has run.
        await tick(1_000);
        // Behind the sheet the page is hidden, not masked (a mask paints
        // over the sheet): the surface is tv-safety's, and the header's
        // "Changed …" counts from the real day.
        await page.addStyleTag({
          content: '[data-testid="content"] { visibility: hidden !important; }',
        });
        // axe waits on timers the paused clock stops (its check variant).
        if (
          test.info().project.name === "chromium" &&
          v.id === "phone-en-light"
        )
          await page.clock.resume();
        await checkAreaPage(page, "dashboard-filter-sheet", v, {
          layer: sheet,
          target: sheet,
          mask: [page.getByRole("time")],
          axeExclude: ['[data-testid="dashboard-surface"]'],
        });
      });
    },
    { checks: ["phone-en-light"] },
  );
});
