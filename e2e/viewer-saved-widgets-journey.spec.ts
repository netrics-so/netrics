import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";

/**
 * A viewer reads only what saved dashboards show (#1015): a slide fixed to
 * one site shows a connection widget with that site's numbers and a compare
 * widget bound to published measures. The dashboard page and the browser
 * TV view read both through the saved dashboard and the widgets' ids, and
 * never call the routes that take a query of the browser's own (any metric,
 * any binding, any model), which refuse viewers.
 */

const ownerUrl = () =>
  process.env.DATABASE_MIGRATION_URL ??
  "postgres://netrics:netrics@localhost:5433/netrics";

async function post(page: Page, path: string, data: unknown) {
  const response = await page.request.post(path, {
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

/**
 * A demo connection with two sites: site one 7 signups a day, site two
 * 900, on each of the last three days.
 */
async function seedConnection(workspaceId: string): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'demo', 'Demo sites', false)
      returning id`;
    const id = row!.id;
    await sql`
      insert into connection_state (connection_id, workspace_id,
        last_success_at, backfilled_datasets)
      values (${id}, ${workspaceId}, now(), '{}'::jsonb)`;
    for (const [resource, name] of [
      ["demo-site-1", "Site one"],
      ["demo-site-2", "Site two"],
    ] as const)
      await sql`
        insert into connection_resources (connection_id, workspace_id,
          resource_id, name, kind)
        values (${id}, ${workspaceId}, ${resource}, ${name}, 'site')`;
    for (let day = 1; day <= 3; day += 1)
      for (const [resource, value] of [
        ["demo-site-1", 7],
        ["demo-site-2", 900],
      ] as const)
        await sql`
          insert into observations
            (workspace_id, connection_id, metric_definition_id, dimensions,
             source_timestamp, value)
          select ${workspaceId}, ${id}, m.id, ${sql.json({ resource })},
            date_trunc('day', now() - make_interval(days => ${day})), ${value}
          from metric_definitions m
          where m.connector_id = 'demo' and m.key = 'demo.signups'`;
    return id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** The routes that read a query of the browser's own. */
const RAW = [
  /\/metrics\/(query|breakdown|currencies|resources)$/,
  /\/dashboards\/data\/(compare|preview)$/,
  /\/dashboards\/published-models$/,
  /\/data\/models\/[^/]+\/query$/,
  /\/reviews\/latest$/,
];

test("a viewer reads a scoped slide's connection and compare widgets as saved", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const connectionId = await seedConnection(workspaceId);
  const siteOne = `${connectionId}:demo-site-1`;
  const siteTwo = `${connectionId}:demo-site-2`;

  // A model whose rows name the sites, so a slide can be fixed to one.
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Sites",
    key: "sites",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "site", name: "Site", type: "string", nullable: false },
    ],
    rows: [
      { id: "1", site: siteOne },
      { id: "2", site: siteTwo },
    ],
  });
  const model = (await post(page, `${ws}/data/models`, {
    name: "Sites",
    definition: {
      version: 1,
      datasets: [datasetId],
      relationships: [],
      dimensions: [{ id: "site", name: "Site", datasetId, fieldId: "site" }],
      measures: [
        {
          id: "sites",
          name: "Sites",
          kind: "aggregate",
          datasetId,
          aggregate: { id: "sites", name: "Sites", op: "count" },
        },
      ],
    },
  })) as { model: { id: string; version: number } };
  await post(page, `${ws}/data/models/${model.model.id}/publish`, {
    version: model.model.version,
  });

  // Site one's share of all signups, compiled into published measures.
  const compare = (await post(page, `${ws}/data/compare-measures`, {
    name: "Site one share",
    connectionId,
    metricKey: "demo.signups",
    period: "last_7_days",
    dimensions: { resource: "demo-site-1" },
    denominator: { connectionId, metricKey: "demo.signups" },
    format: "percent",
  })) as {
    modelId: string;
    modelVersion: number;
    dateDimensionId: string;
    measures: { numerator: string; denominator: string; ratio: string };
  };
  await post(page, `${ws}/data/models/${compare.modelId}/publish`, {
    version: compare.modelVersion,
  });

  const saved = (await post(page, `${ws}/dashboards`, {
    name: "Site one",
    settings: {
      dataFilters: [
        {
          id: "site",
          name: "Site",
          type: "string",
          mode: "values",
          mappings: [{ modelId: model.model.id, dimensionId: "site" }],
          defaultValue: null,
        },
      ],
    },
    slides: [
      {
        name: "Site one",
        scope: { site: { kind: "values", values: [siteOne] } },
        widgets: [
          {
            type: "metric",
            x: 0,
            y: 0,
            w: 4,
            h: 3,
            title: "Site signups",
            connectionId,
            metricKey: "demo.signups",
            period: "last_7_days",
          },
          {
            type: "compare",
            x: 4,
            y: 0,
            w: 4,
            h: 3,
            title: "Share of all sites",
            connectionId,
            metricKey: "demo.signups",
            dimensions: { resource: "demo-site-1" },
            period: "last_7_days",
            denominator: { connectionId, metricKey: "demo.signups" },
            options: { format: "percent" },
            filterExclusions: [
              { filterId: "site", reason: "A share of all sites" },
            ],
            measure: {
              modelId: compare.modelId,
              dateDimensionId: compare.dateDimensionId,
              measureIds: {
                numerator: compare.measures.numerator,
                denominator: compare.measures.denominator,
                ratio: compare.measures.ratio,
              },
            },
          },
        ],
      },
    ],
  })) as {
    dashboard: {
      id: string;
      slides: Array<{ widgets: Array<{ id: string }> }>;
    };
  };
  const dashboardId = saved.dashboard.id;
  const [metricId, compareId] = saved.dashboard.slides[0]!.widgets.map(
    (widget) => widget.id,
  );

  await becomeViewer(workspaceId);
  // The routes that take the browser's own query refuse the viewer.
  const raw = await page.request.post(`${ws}/metrics/query`, {
    headers: { origin: ORIGIN },
    data: { connectionId, metricKey: "demo.signups", period: "last_7_days" },
  });
  expect(raw.status()).toBe(403);

  const asked: string[] = [];
  const refused: string[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (!url.pathname.startsWith("/v1/")) return;
    asked.push(url.pathname);
    if (response.status() >= 400) refused.push(url.pathname);
  });

  const widget = (title: string) =>
    page.locator("article").filter({
      has: page.getByRole("heading", { name: title, exact: true }),
    });
  const expectScoped = async () => {
    // Site one's 3 × 7 signups, not all sites' 2,721.
    await expect(widget("Site signups").locator(".sw-value")).toHaveText(
      /^\s*21\s*$/,
    );
    // 21 of 2,721 signups: 0.77 %.
    const share = widget("Share of all sites");
    await expect(share).toContainText(/0[.,]8\s?%|0[.,]77\s?%/);
    await expect(share.locator(".sw-notice")).toHaveCount(0);
  };

  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  await expectScoped();
  await testInfo.attach(`viewer-dashboard-${locale}`, {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });

  // The browser TV view reads the same saved widgets.
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
  await expectScoped();

  expect(refused).toEqual([]);
  const base = `${ws}/dashboards/${dashboardId}/widgets`;
  expect(asked).toContain(`${base}/${metricId}/metric`);
  expect(asked).toContain(`${base}/${compareId}/compare`);
  expect(asked.filter((path) => RAW.some((route) => route.test(path)))).toEqual(
    [],
  );
});
