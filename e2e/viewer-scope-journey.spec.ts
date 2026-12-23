import { expect, test, type Page } from "@playwright/test";
import { labels, type Locale } from "./support/labels.ts";
import { filterTriggers } from "./support/filter-bar.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";

/**
 * A viewer on a dashboard fixed to one region (#1007): the page, its
 * filter picker and the browser TV view read the saved dashboard only
 * (its data route and its filter's values), never an unsaved preview or
 * any dimension's values, and offer nothing outside the fixed region.
 */
async function post(page: Page, path: string, data: unknown) {
  const response = await page.request.post(path, {
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

test("a viewer sees only the fixed region, on the page and on TV", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale).dashboard;
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Customers",
    key: "customers",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "region", name: "Region", type: "string", nullable: false },
      { id: "customer", name: "Customer", type: "string", nullable: false },
    ],
    rows: [
      { id: "1", region: "EU", customer: "Alpine GmbH" },
      { id: "2", region: "EU", customer: "Baltic Oy" },
      { id: "3", region: "US", customer: "Cascade Inc" },
      { id: "4", region: "US", customer: "Delta LLC" },
    ],
  });
  const model = (await post(page, `${ws}/data/models`, {
    name: "Customers",
    definition: {
      version: 1,
      datasets: [datasetId],
      relationships: [],
      dimensions: ["region", "customer"].map((id) => ({
        id,
        name: id === "region" ? "Region" : "Customer",
        datasetId,
        fieldId: id,
      })),
      measures: [
        {
          id: "customers",
          name: "Customers",
          kind: "aggregate",
          datasetId,
          aggregate: { id: "customers", name: "Customers", op: "count" },
        },
      ],
    },
  })) as { model: { id: string; version: number } };
  const modelId = model.model.id;
  await post(page, `${ws}/data/models/${modelId}/publish`, {
    version: model.model.version,
  });
  const saved = (await post(page, `${ws}/dashboards`, {
    name: "EU customers",
    settings: {
      dataFilters: [
        {
          id: "region",
          name: "Region",
          type: "string",
          mode: "values",
          mappings: [{ modelId, dimensionId: "region" }],
          defaultValue: null,
          fixedValue: { kind: "values", values: ["EU"] },
        },
        {
          id: "customer",
          name: "Customer",
          type: "string",
          mode: "values",
          mappings: [{ modelId, dimensionId: "customer" }],
          defaultValue: null,
        },
      ],
    },
    slides: [
      {
        widgets: [
          {
            type: "measure",
            x: 0,
            y: 0,
            w: 6,
            h: 4,
            title: "Customers by name",
            binding: {
              modelId,
              measureIds: ["customers"],
              groupBy: ["customer"],
              exclusions: [],
            },
            options: { view: "table", limit: 20 },
          },
        ],
      },
    ],
  })) as { dashboard: { id: string } };
  const dashboardId = saved.dashboard.id;

  await becomeViewer(workspaceId);
  // What the viewer's pages ask the API, and what it refuses.
  const asked: string[] = [];
  const refused: string[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (!url.pathname.startsWith("/v1/")) return;
    asked.push(url.pathname);
    if (response.status() === 403) refused.push(url.pathname);
  });

  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  const widget = page.locator("article.sw-measure").filter({
    has: page.getByRole("heading", { name: "Customers by name", exact: true }),
  });
  await expect(widget).toContainText("Alpine GmbH");
  await expect(widget).toContainText("Baltic Oy");
  await expect(widget).not.toContainText("Cascade Inc");

  const filters = page.getByRole("region", { name: t.sharedFilters });
  // The filter's trigger: the bar's button that says whether it is
  // expanded, not one inside an open popover.
  await filterTriggers(filters)
    .filter({ has: page.getByText("Customer", { exact: true }) })
    .click();
  const popover = filters.getByRole("group", { name: "Customer", exact: true });
  // The values listed to choose from (the chosen ones are buttons too).
  const options = popover.getByRole("listitem").getByRole("button");
  // The fixed region's customers only.
  await expect(options).toHaveText(["Alpine GmbH", "Baltic Oy"]);
  await options.filter({ hasText: "Baltic Oy" }).click();
  await popover.getByRole("button", { name: t.done }).click();
  await expect(widget).toContainText("Baltic Oy");
  await expect(widget).not.toContainText("Alpine GmbH");

  // The browser TV view reads the saved dashboard too.
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
  await expect(page.getByText("Alpine GmbH").first()).toBeVisible();
  await expect(page.getByText("Cascade Inc")).toHaveCount(0);

  expect(refused).toEqual([]);
  expect(asked).toContain(
    `${ws}/dashboards/${dashboardId}/filters/customer/values`,
  );
  expect(asked).toContain(`${ws}/dashboards/${dashboardId}/data`);
  expect(
    asked.filter(
      (path) => path.endsWith("/data/preview") || path.includes("/dimensions/"),
    ),
  ).toEqual([]);
});
