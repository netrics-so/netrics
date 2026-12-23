import { expect, test, type Page } from "@playwright/test";
import { labels, type Locale } from "./support/labels.ts";
import { filterTriggers } from "./support/filter-bar.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/**
 * A shared filter mapped to a table field (#947, review of #1002): a
 * widget pins version 1 of a preparation, a newer version keeps only one
 * team, and the dashboard's filter still offers the teams of the version
 * the widget shows, read through the saved dashboard.
 */
async function post(page: Page, path: string, data: unknown) {
  const response = await page.request.fetch(path, {
    method:
      path.includes("/data/preparations/") && !path.endsWith("/publish")
        ? "PUT"
        : "POST",
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

test("a table filter offers the values of the version its widget pins", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale).dashboard;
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
      { id: "c", team: "green" },
    ],
  });
  const graph = (only?: string) => ({
    version: 1,
    nodes: [
      { id: "source", type: "source", datasetId },
      ...(only
        ? [
            {
              id: "only",
              type: "filter",
              input: "source",
              expression: {
                kind: "call",
                fn: "eq",
                args: [
                  { kind: "field", fieldId: "team" },
                  { kind: "literal", type: "string", value: only },
                ],
              },
            },
          ]
        : []),
      {
        id: "kept",
        type: "select",
        input: only ? "only" : "source",
        fields: ["id", "team"],
      },
    ],
    outputs: ["kept"],
  });
  const created = (await post(page, `${ws}/data/preparations`, {
    name: "Teams",
    graph: graph(),
  })) as { preparation: { id: string; version: number } };
  const id = created.preparation.id;
  await post(page, `${ws}/data/preparations/${id}/publish`, { version: 1 });
  const edited = (await post(page, `${ws}/data/preparations/${id}`, {
    name: "Teams",
    version: created.preparation.version,
    graph: graph("red"),
  })) as { preparation: { version: number } };
  await post(page, `${ws}/data/preparations/${id}/publish`, {
    version: edited.preparation.version,
  });
  const ref = `prepared:${id}:kept`;
  const saved = (await post(page, `${ws}/dashboards`, {
    name: "Pinned teams",
    settings: {
      dataFilters: [
        {
          id: "team",
          name: "Team",
          type: "string",
          mode: "values",
          mappings: [{ table: ref, fieldId: "team" }],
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
            title: "Players per team",
            binding: {
              table: { ref, version: 1 },
              values: [{ op: "count" }],
              groupBy: ["team"],
            },
            options: { view: "table", limit: 20 },
          },
        ],
      },
    ],
  })) as { dashboard: { id: string } };

  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${saved.dashboard.id}`,
  );
  const filters = page.getByRole("region", { name: t.sharedFilters });
  // The filter's trigger: the bar's button that says whether it is
  // expanded, not one inside an open popover.
  await filterTriggers(filters)
    .filter({ has: page.getByText("Team", { exact: true }) })
    .click();
  const popover = filters.getByRole("group", { name: "Team", exact: true });
  // The values listed to choose from (the chosen ones are buttons too).
  const options = popover.getByRole("listitem").getByRole("button");
  // Version 1's teams, as the widget shows them; version 2 has red only.
  await expect(options).toHaveText(["blue", "green", "red"]);
  // Choosing one filters the pinned widget.
  await options.filter({ hasText: "blue" }).click();
  await popover.getByRole("button", { name: t.done }).click();
  // The widget shows the blue row alone.
  const widget = page.locator("article.sw-measure").filter({
    has: page.getByRole("heading", { name: "Players per team", exact: true }),
  });
  await expect(widget).toContainText("blue");
  await expect(widget).not.toContainText("red");
  await expect(widget).not.toContainText("green");
});
