import { expect, test, type Page } from "@playwright/test";
import type { SemanticModelDefinition } from "@netrics/domain";
import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { createModel } from "./support/api.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import {
  canvasWidgets,
  chooseMeasureView,
  inspectorFields,
  measureGrouping,
  measureViewControl,
  openInspectorTab,
  openStudio,
  studioBar,
} from "./support/studio.ts";

/** A published model of installs, uninstalls and revenue by app, store and region. */
async function storesModel(page: Page, workspaceId: string): Promise<string> {
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Stores",
    key: "stores",
    keyFields: ["app", "store", "region"],
    fields: [
      { id: "app", name: "App", type: "string", nullable: false },
      { id: "store", name: "Store", type: "string", nullable: false },
      { id: "region", name: "Region", type: "string", nullable: false },
      { id: "installs", name: "Installs", type: "integer", nullable: false },
      {
        id: "uninstalls",
        name: "Uninstalls",
        type: "integer",
        nullable: false,
      },
      { id: "revenue", name: "Revenue", type: "integer", nullable: false },
    ],
    rows: [
      {
        app: "Wurfel",
        store: "App Store",
        region: "EU",
        installs: 120,
        uninstalls: 4,
        revenue: 900,
      },
      {
        app: "Wurfel",
        store: "Google Play",
        region: "US",
        installs: 80,
        uninstalls: 6,
        revenue: 400,
      },
    ],
  });
  const sum = (id: string, name: string) => ({
    id,
    name,
    kind: "aggregate" as const,
    datasetId,
    aggregate: { id, name, op: "sum" as const, fieldId: id },
  });
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [
      { id: "app", name: "App", datasetId, fieldId: "app" },
      { id: "store", name: "Store", datasetId, fieldId: "store" },
      { id: "region", name: "Region", datasetId, fieldId: "region" },
    ],
    measures: [
      sum("installs", "Installs"),
      sum("uninstalls", "Uninstalls"),
      sum("revenue", "Revenue"),
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Stores",
    definition,
  });
  const published = await page.request.post(
    `/v1/workspaces/${workspaceId}/data/models/${modelId}/publish`,
    { headers: { origin: ORIGIN }, data: { version: 1 } },
  );
  expect(published.status(), await published.text()).toBe(200);
  return modelId;
}

/**
 * One Undo per action (#1466): on a measure table, three measures, two
 * groupings and the View switch are six actions; one Cmd/Ctrl+Z takes
 * back the View switch only, the measures and the groupings stay.
 */
test("one Cmd/Ctrl+Z takes back the View switch only", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
  const words = studio.fields.measure;
  const groupBy = (
    (locale === "de" ? dataDe : dataEn).data as typeof dataEn.data
  ).dashboard.groupBy;
  const exact = { exact: true } as const;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await storesModel(page, workspaceId);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Stores",
        slides: [
          {
            widgets: [
              {
                type: "measure",
                x: 0,
                y: 0,
                w: 8,
                h: 4,
                title: "Stores",
                binding: {
                  modelId,
                  measureIds: ["installs"],
                  groupBy: ["app"],
                  exclusions: [],
                },
                options: { view: "table", limit: 20 },
              },
            ],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;

  await openStudio(page, workspaceId, dashboardId);
  await canvasWidgets(page, locale).first().click();
  await openInspectorTab(page, locale, "data");
  const fields = inspectorFields(page);
  const measures = fields.getByRole("combobox", {
    name: words.measures,
    ...exact,
  });
  // "1 measure", "3 Kennzahlen": the count the summary starts with.
  const chosen = (count: number) => new RegExp(`^\\s*${count}\\b`);
  await expect(measures).toHaveText(chosen(1));

  // Three measures: the one there and two picked.
  await measures.click();
  for (const name of ["Uninstalls", "Revenue"])
    await page.getByRole("option", { name, ...exact }).click();
  await page.keyboard.press("Escape");
  await expect(measures).toHaveText(chosen(3));
  // Two groupings ticked.
  const grouping = measureGrouping(page, groupBy);
  for (const name of ["Store", "Region"]) {
    const box = grouping.getByRole("checkbox", { name, ...exact });
    await box.click();
    await expect(box).toBeChecked();
  }
  // The View switch.
  await chooseMeasureView(page, locale, "bar");
  const view = measureViewControl(page, locale);
  const bars = view.getByRole("radio", { name: words.views.bar, ...exact });
  const table = view.getByRole("radio", { name: words.views.table, ...exact });
  await expect(bars).toBeChecked();

  // One Undo: the View switch only.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(table).toBeChecked();
  await expect(bars).not.toBeChecked();
  await openInspectorTab(page, locale, "data");
  await expect(measures).toHaveText(chosen(3));
  for (const name of ["App", "Store", "Region"])
    await expect(
      measureGrouping(page, groupBy).getByRole("checkbox", {
        name,
        ...exact,
      }),
    ).toBeChecked();
  // A second Undo takes back the last grouping only: Region.
  const box = (name: string) =>
    measureGrouping(page, groupBy).getByRole("checkbox", { name, ...exact });
  await box("Store").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(box("Region")).not.toBeChecked();
  await expect(box("Store")).toBeChecked();
  await expect(measures).toHaveText(chosen(3));
  // Three steps are left: each measure picked and Store.
  await expect(
    studioBar(page).getByRole("button", { name: studio.editor.undo, ...exact }),
  ).toBeEnabled();
});
