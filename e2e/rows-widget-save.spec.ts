import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/**
 * A dashboard with a rows widget (#948) made through the API, its shared
 * filter mapped to the widget's table, is renamed and saved in the Studio
 * (review of R1): the Studio checks the widget's filters through its
 * binding's source, so it does not block the save, and the widget comes
 * back unchanged.
 */
test("a dashboard with a rows widget is renamed and saved in the Studio", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const common = (locale === "de" ? commonDe : commonEn)
    .common as typeof commonEn.common;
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
    exclusions: [],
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

  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  const name = page.locator("#dashboard-name");
  await expect(name).toHaveValue("Players board");
  await name.fill("Renamed players");
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: common.save, exact: true }).click();
  expect((await saved).status()).toBe(200);

  const stored = (await (
    await page.request.get(`${ws}/dashboards/${dashboardId}`)
  ).json()) as {
    dashboard: {
      name: string;
      slides: Array<{ widgets: Array<{ type: string; binding: unknown }> }>;
    };
  };
  expect(stored.dashboard.name).toBe("Renamed players");
  expect(stored.dashboard.slides[0]!.widgets[0]).toMatchObject({
    type: "rows",
    binding: { ...binding, fieldTypes: { id: "string", team: "string" } },
  });
});
