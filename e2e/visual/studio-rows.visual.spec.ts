import { expect, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";
import type { SemanticModelDefinition } from "@netrics/domain";

import { dataDe } from "../../apps/web/src/messages/data/de.ts";
import { dataEn } from "../../apps/web/src/messages/data/en.ts";
import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { createModel } from "../support/api.ts";
import { ORIGIN } from "../support/origin.ts";
import { seedReferenceTable } from "../support/session.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  INSPECTOR,
  openStudioState,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import { replaceDashboard, type StudioSeed } from "./studio-seed.ts";
import { pageVariants, type Variant } from "./variants.ts";

/*
 * A rows widget's Data tab (web UI redesign, stage 5, Task 16, fix round
 * 1), on a table of its own: "studio-rows" is the top of the tab (Type,
 * the Source with its mark, the source's lines, down to the Columns
 * legend; at tablet the half-open sheet shows the Source's top edge only);
 * "studio-rows-columns" a column with its number format (Move up, Move
 * down, Remove, Field, Heading, Format); "studio-rows-sort" the tab's
 * foot (Add column, Sort by, Order, Rows). And "studio-items-style" a
 * latest-items widget's Style tab in German, where "Show"'s two segments
 * must fit the 304 px inspector. Each state turns the seed's rows widget
 * ("Services", selected by the seed's `widget: "rows"`) into its own, in
 * this test's own seed only: the shared seed is not changed (each draws
 * "Checkout", as the replaced widget did, which the open waits for). Region
 * states: they snap the inspector (the sheet at tablet, half open with a
 * widget selected, Task 8's rule).
 */

type Json = Record<string, unknown>;

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;
const rows = (v: Variant) =>
  ((v.locale === "de" ? dataDe : dataEn).data as typeof dataEn.data).dashboard
    .rows;

/** axe leaves out the dashboard surfaces. */
const AXE_EXCLUDE = SURFACE_AXE_EXCLUDE;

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

/** The seed's rows widget replaced by `widget` (its place and title kept). */
async function replaceRowsWidget(
  page: Page,
  seeded: StudioSeed,
  widget: (rows: Json) => Json,
) {
  const response = await page.request.get(
    `/v1/workspaces/${seeded.workspaceId}/dashboards/${seeded.dashboardId}`,
  );
  const { dashboard } = (await response.json()) as { dashboard: Json };
  const slides = dashboard.slides as { widgets: Json[] }[];
  for (const slide of slides)
    slide.widgets = slide.widgets.map((entry) =>
      entry.type === "rows" ? widget(entry) : entry,
    );
  await replaceDashboard(page, seeded.workspaceId, dashboard);
}

/** The rows widget on a sales table: a store and an amount in euros. */
async function salesRows(page: Page, seeded: StudioSeed) {
  const table = await seedReferenceTable(page, seeded.workspaceId, {
    name: "Sales",
    key: "sales",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "store", name: "Store", type: "string", nullable: false },
      { id: "amount", name: "Amount", type: "decimal", nullable: false },
    ],
    rows: [
      // "Checkout" is what the seed's open waits to see drawn (the rows
      // widget this one replaces showed it).
      { id: "s1", store: "Checkout", amount: "42.00" },
      { id: "s2", store: "Google Play", amount: "18.50" },
    ],
  });
  await replaceRowsWidget(page, seeded, (entry) => ({
    ...entry,
    binding: {
      source: { table: { ref: table } },
      columns: [
        { id: "store" },
        {
          id: "amount",
          format: { kind: "currency", currency: "EUR", decimals: 2 },
        },
      ],
      sort: { columnId: "store", direction: "asc" },
      limit: 10,
      exclusions: [],
    },
  }));
}

/** The rows widget's Data tab open on the sales table. */
async function openSalesRows(page: Page, v: Variant) {
  await openStudioState(page, v, { widget: "rows" }, (seeded) =>
    salesRows(page, seeded),
  );
  const inspector = page.locator(INSPECTOR);
  await expect(
    inspector.getByRole("combobox", {
      name: studio(v).fields.measure.source,
      exact: true,
    }),
  ).toContainText("Sales");
  await expect(
    inspector.getByRole("group", {
      name: studio(v).fields.rows.formatOf.replace("{name}", "Amount"),
      exact: true,
    }),
  ).toBeVisible();
}

test.describe("studio-rows", () => {
  studioVariants(
    (v) => {
      test(`studio-rows ${v.id}`, async ({ page }) => {
        await openSalesRows(page, v);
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

test.describe("studio-rows-columns", () => {
  studioVariants((v) => {
    test(`studio-rows-columns ${v.id}`, async ({ page }) => {
      await openSalesRows(page, v);
      // The second column at the body's top: its head with Move up, Move
      // down and Remove, its Field, Heading and number format.
      await page
        .locator(INSPECTOR)
        .getByRole("group", { name: "Amount", exact: true })
        .evaluate((element) => element.scrollIntoView({ block: "start" }));
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-rows-columns", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-rows-sort", () => {
  // The tab's foot: Add column, Sort by, Order, Rows. Standard package
  // controls, so two variants (English and German, both themes' ends).
  pageVariants(
    ["laptop-en-light", "laptop-de-dark"],
    (v) => {
      test(`studio-rows-sort ${v.id}`, async ({ page }) => {
        await openSalesRows(page, v);
        await page
          .locator(INSPECTOR)
          .getByRole("spinbutton", { name: rows(v).limit, exact: true })
          .evaluate((element) => element.scrollIntoView({ block: "end" }));
        await resumeForChecks(page, v);
        await checkAreaPage(page, "studio-rows-sort", v, {
          window: true,
          target: inspectorRegion(page, v),
          mask: studioMasks(page),
          axeExclude: AXE_EXCLUDE,
        });
      });
    },
    { checks: ["laptop-en-light"] },
  );
});

/** The rows widget turned into a latest-items widget on a photos model. */
async function photoItems(page: Page, seeded: StudioSeed) {
  const datasetId = await seedReferenceTable(page, seeded.workspaceId, {
    name: "Photos",
    key: "photos",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "taken_at", name: "Taken", type: "timestamp", nullable: false },
      { id: "title", name: "Title", type: "string", nullable: false },
      {
        id: "photo",
        name: "Photo",
        type: "string",
        nullable: true,
        role: "image",
      },
    ],
    rows: [
      {
        id: "p1",
        taken_at: "2026-11-01T08:00:00.000Z",
        // What the seed's open waits to see drawn (see salesRows).
        title: "Checkout",
        photo: null,
      },
    ],
  });
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [
      {
        id: "taken_at",
        name: "Taken",
        datasetId,
        fieldId: "taken_at",
        timeAlignment: "instant",
      },
      { id: "title", name: "Title", datasetId, fieldId: "title" },
      { id: "photo", name: "Photo", datasetId, fieldId: "photo" },
    ],
    measures: [
      {
        id: "photos",
        name: "Photos",
        kind: "aggregate",
        datasetId,
        aggregate: { id: "photos", name: "Photos", op: "count" },
      },
    ],
  };
  const modelId = await createModel(page, seeded.workspaceId, {
    name: "Photos",
    definition,
  });
  const published = await page.request.post(
    `/v1/workspaces/${seeded.workspaceId}/data/models/${modelId}/publish`,
    { headers: { origin: ORIGIN }, data: { version: 1 } },
  );
  expect(published.status(), await published.text()).toBe(200);
  await replaceRowsWidget(page, seeded, (entry) => {
    const { binding: _binding, options: _options, ...place } = entry;
    return {
      ...place,
      type: "items",
      binding: {
        modelId,
        imageDimensionId: "photo",
        titleDimensionId: "title",
        timeDimensionId: "taken_at",
        exclusions: [],
      },
      options: {
        layout: "rotate",
        count: 6,
        rotateSeconds: 8,
        imageFit: "cover",
        showTime: true,
      },
    };
  });
}

test.describe("studio-items-style", () => {
  // German only, at the 304 px inspector: "Show"'s segments must fit.
  pageVariants(
    ["laptop-de-light"],
    (v) => {
      test(`studio-items-style ${v.id}`, async ({ page }) => {
        await openStudioState(page, v, { widget: "rows" }, (seeded) =>
          photoItems(page, seeded),
        );
        const inspector = page.locator(INSPECTOR);
        const style = inspector.getByRole("tab", {
          name: new RegExp(`^${studio(v).inspector.style}`),
        });
        await style.click();
        await page.clock.runFor(500);
        const show = inspector.getByRole("radiogroup", {
          name: studio(v).items.layout,
          exact: true,
        });
        await expect(show).toBeVisible();
        // Both segments whole: no label is cut.
        for (const radio of await show.getByRole("radio").all())
          expect(
            await radio.evaluate((element) =>
              [element, ...element.querySelectorAll("*")]
                .filter((part) => part.clientWidth > 0)
                .every((part) => part.scrollWidth <= part.clientWidth + 1),
            ),
          ).toBe(true);
        await resumeForChecks(page, v);
        await checkAreaPage(page, "studio-items-style", v, {
          window: true,
          target: inspectorRegion(page, v),
          mask: studioMasks(page),
          axeExclude: AXE_EXCLUDE,
        });
      });
    },
    { checks: ["laptop-de-light"] },
  );
});
