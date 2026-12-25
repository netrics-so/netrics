import { expect, test, type Page } from "@playwright/test";
import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import {
  formatTab,
  openInspectorTab,
  openStudio,
  saveButton,
  studioInspector,
} from "./support/studio.ts";

/**
 * Dashboards with a rows widget (#948) made through the API are edited and
 * saved in the Studio (review of R1), whose own editor follows in R2: the
 * Studio checks the widget's filters through its binding's source, drops
 * its exclusion of a deleted filter, and lays it out at its own minimum in
 * a custom format.
 */
const catalogs = (locale: Locale) => {
  const de = locale === "de";
  return {
    dashboard: ((de ? dataDe : dataEn).data as typeof dataEn.data).dashboard,
    formats: ((de ? studioDe : studioEn).studio as typeof studioEn.studio)
      .formats,
    settings: ((de ? studioDe : studioEn).studio as typeof studioEn.studio)
      .settings,
  };
};

/** The dashboard's name field, in the inspector's Dashboard section. */
const dashboardName = (page: Page, locale: Locale) =>
  studioInspector(page)
    .getByRole("region", { name: catalogs(locale).settings.title, exact: true })
    .getByLabel(catalogs(locale).settings.name, { exact: true });

async function setup(page: Page, locale: Locale, excluded: boolean) {
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Players",
    key: "players",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "team", name: "Team", type: "string", nullable: false },
    ],
    rows: [
      { id: "a", team: "red" },
      { id: "b", team: "blue" },
    ],
  });
  const binding = {
    source: { table: { ref: datasetId } },
    columns: [{ id: "id" }, { id: "team" }],
    sort: { columnId: "id", direction: "asc" },
    limit: 10,
    exclusions: excluded
      ? [{ filterId: "team", reason: "Every team" }]
      : ([] as { filterId: string; reason: string }[]),
  };
  const created = await page.request.post(`${ws}/dashboards`, {
    headers: { origin: ORIGIN },
    data: {
      name: "Players board",
      settings: {
        dataFilters: [
          {
            id: "team",
            name: "Team",
            type: "string",
            mode: "values",
            mappings: [{ table: datasetId, fieldId: "team" }],
            defaultValue: null,
          },
        ],
      },
      slides: [
        {
          widgets: [
            { type: "rows", x: 0, y: 0, w: 6, h: 4, title: "Players", binding },
          ],
        },
      ],
    },
  });
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  // The dashboard's name is on the inspector's Dashboard tab.
  await openInspectorTab(page, locale, "dashboard");
  await expect(dashboardName(page, locale)).toHaveValue("Players board");
  const stored = async () =>
    (
      (await (
        await page.request.get(`${ws}/dashboards/${dashboardId}`)
      ).json()) as {
        dashboard: {
          name: string;
          settings: { dataFilters?: unknown[] };
          slides: Array<{
            widgets: Array<{ id: string; type: string; binding: unknown }>;
            layouts: Array<{
              format: string;
              placements: Array<{ widgetId: string; w: number; h: number }>;
            }>;
          }>;
        };
      }
    ).dashboard;
  const save = async () => {
    const saved = page.waitForResponse(
      (response) =>
        response.url().includes(`/dashboards/${dashboardId}`) &&
        response.request().method() === "PUT",
    );
    await saveButton(page, locale).click();
    expect((await saved).status()).toBe(200);
  };
  return { binding, stored, save };
}

test("a dashboard with a rows widget is renamed and saved in the Studio", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { binding, stored, save } = await setup(page, locale, false);
  await dashboardName(page, locale).fill("Renamed players");
  await save();
  const dashboard = await stored();
  expect(dashboard.name).toBe("Renamed players");
  expect(dashboard.slides[0]!.widgets[0]).toMatchObject({
    type: "rows",
    binding: { ...binding, fieldTypes: { id: "string", team: "string" } },
  });
});

test("deleting a filter a rows widget excludes drops the exclusion on save", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { stored, save } = await setup(page, locale, true);
  await openInspectorTab(page, locale, "filters");
  await page
    .getByRole("button", {
      name: catalogs(locale).dashboard.removeFilter,
      exact: true,
    })
    .click();
  await save();
  const dashboard = await stored();
  expect(dashboard.settings.dataFilters ?? []).toEqual([]);
  expect(dashboard.slides[0]!.widgets[0]).toMatchObject({
    type: "rows",
    binding: { exclusions: [] },
  });
});

test("a portrait layout with a rows widget is customised and saved", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { stored, save } = await setup(page, locale, false);
  await formatTab(page, /\b9:16\b/).click();
  await page
    .getByRole("button", {
      name: catalogs(locale).formats.customize,
      exact: true,
    })
    .click();
  await save();
  const slide = (await stored()).slides[0]!;
  const portrait = slide.layouts.find((layout) => layout.format === "9x16");
  expect(portrait).toBeDefined();
  // The rows widget at least its own minimum, 4 × 3.
  const placement = portrait!.placements.find(
    (placement) => placement.widgetId === slide.widgets[0]!.id,
  )!;
  expect(placement.w).toBeGreaterThanOrEqual(4);
  expect(placement.h).toBeGreaterThanOrEqual(3);
});
