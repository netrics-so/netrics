/**
 * Viewers read saved dashboards only (#1015, ADR 0022 "Authorization and
 * visibility"): a dashboard's fixed values and slide scopes are an access
 * boundary. A viewer reads connection widgets through the saved dashboard
 * and the widget's id, which the server evaluates as stored and on its
 * slide's scope; the routes that take a caller's own query (any published
 * measure, any connection metric) and the published-model catalogue need
 * an editor's permissions.
 */
import type { FastifyInstance, InjectOptions } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createPairingResponseSchema,
  deviceDashboardV3ResponseSchema,
  errorResponseSchema,
  metricBreakdownResponseSchema,
  metricQueryResponseSchema,
  pollPairingResponseSchema,
  publishedModelCatalogSchema,
  workspaceResponseSchema,
} from "@netrics/contracts";
import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Sql,
} from "@netrics/database";
import { connectionResourceKey } from "@netrics/domain";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import { createTestDatabase } from "./test-db.js";
import { addMemberViaInvitation } from "./test-helpers.js";

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

let app: FastifyInstance, db: Database, admin: Sql, adminUrl: string;
let owner: string, editor: string, viewer: string, stranger: string;
let workspaceId: string, otherWorkspaceId: string;
let modelId: string, connectionId: string;
let ip = 0;

function call(
  method: "GET" | "POST",
  url: string,
  cookie: string,
  payload?: unknown,
): Promise<InjectResponse> {
  return app.inject({
    method,
    url: url.startsWith("/v1/") ? url : `/v1/workspaces/${workspaceId}${url}`,
    headers: { cookie },
    remoteAddress: `198.51.100.${(ip = (ip % 250) + 1)}`,
    ...(payload !== undefined
      ? { payload: payload as InjectOptions["payload"] }
      : {}),
  });
}

function expectError(response: InjectResponse, status: number, error: string) {
  expect(response.statusCode, response.body).toBe(status);
  expect(errorResponseSchema.parse(response.json()).error).toBe(error);
}

async function signUp(email: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { name: email, email, password: "password-12345" },
    remoteAddress: `198.51.100.${(ip = (ip % 250) + 1)}`,
  });
  expect(response.statusCode).toBe(200);
  const header = response.headers["set-cookie"];
  return (Array.isArray(header) ? header : [header])
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
}

async function member(role: "viewer" | "editor"): Promise<string> {
  const email = `saved-1015-${role}@example.com`;
  const cookie = await signUp(email);
  const added = await addMemberViaInvitation(
    app,
    db,
    owner,
    workspaceId,
    email,
    role,
  );
  expect(added.statusCode, added.body).toBe(200);
  return cookie;
}

const APP_A = () => connectionResourceKey(connectionId, "app-a");
const APP_B = () => connectionResourceKey(connectionId, "app-b");
const only = (value: string) => ({
  app: { kind: "values", values: [value] },
});
const appFilter = (fixed?: string) => ({
  id: "app",
  name: "App",
  type: "string",
  mode: "values",
  mappings: [{ modelId, dimensionId: "app" }],
  defaultValue: null,
  ...(fixed ? { fixedValue: { kind: "values", values: [fixed] } } : {}),
});
const allApps = { filterExclusions: [{ filterId: "app", reason: "All apps" }] };
const downloads = (fields: Record<string, unknown> = {}) => ({
  type: "metric",
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  connectionId,
  metricKey: "snap.downloads",
  period: "last_7_days",
  ...fields,
});
const byApp = (fields: Record<string, unknown> = {}) => ({
  type: "bar",
  x: 4,
  y: 0,
  w: 4,
  h: 3,
  connectionId,
  metricKey: "snap.downloads",
  period: "last_7_days",
  options: { groupBy: "resource", limit: 5 },
  ...fields,
});
/** App A's downloads over all apps' (two connection metrics). */
const share = (fields: Record<string, unknown> = {}) => ({
  type: "compare",
  x: 8,
  y: 0,
  w: 4,
  h: 3,
  connectionId,
  metricKey: "snap.downloads",
  dimensions: { resource: "app-a" },
  period: "last_7_days",
  denominator: { connectionId, metricKey: "snap.downloads" },
  options: { format: "percent" },
  ...fields,
});

/** Saves a dashboard as its owner; returns its id and widget ids by slide. */
async function save(slides: unknown[], dataFilters: unknown[] = [appFilter()]) {
  const saved = await call("POST", "/dashboards", owner, {
    name: "Apps",
    settings: { dataFilters },
    slides,
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const dashboard = saved.json().dashboard as {
    id: string;
    slides: Array<{ id: string; widgets: Array<{ id: string }> }>;
  };
  return {
    id: dashboard.id,
    slides: dashboard.slides.map((slide) => ({
      id: slide.id,
      widgets: slide.widgets.map((widget) => widget.id),
    })),
  };
}

const saved = (
  dashboardId: string,
  widgetId: string,
  read: "metric" | "breakdown" | "compare" | "review",
  cookie = viewer,
  query = "",
) =>
  call(
    "GET",
    `/dashboards/${dashboardId}/widgets/${widgetId}/${read}${query}`,
    cookie,
  );

async function screenValues(dashboardId: string) {
  const started = createPairingResponseSchema.parse(
    (
      await app.inject({
        method: "POST",
        url: "/v1/device/pairings",
        remoteAddress: `203.0.113.${(ip = (ip % 250) + 1)}`,
      })
    ).json(),
  );
  const approved = await call("POST", "/devices/approve", owner, {
    code: started.code,
    name: "Lobby TV",
    dashboardId,
  });
  expect(approved.statusCode, approved.body).toBe(200);
  const polled = pollPairingResponseSchema.parse(
    (
      await app.inject({
        method: "POST",
        url: "/v1/device/pairings/poll",
        remoteAddress: `203.0.113.${(ip = (ip % 250) + 1)}`,
        payload: {
          pairingId: started.pairingId,
          pollSecret: started.pollSecret,
        },
      })
    ).json(),
  );
  if (polled.status !== "approved") throw new Error("not approved");
  const payload = await app.inject({
    method: "GET",
    url: "/v1/device/dashboard?schema=3",
    headers: { authorization: `Bearer ${polled.credentials.accessToken}` },
    remoteAddress: `203.0.113.${(ip = (ip % 250) + 1)}`,
  });
  expect(payload.statusCode, payload.body).toBe(200);
  return deviceDashboardV3ResponseSchema.parse(payload.json());
}

beforeAll(async () => {
  const test = await createTestDatabase();
  adminUrl = test.adminUrl;
  const config = loadConfig({
    DATABASE_URL: test.appUrl,
    LOG_LEVEL: "silent",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
  });
  db = createDatabase(test.appUrl);
  admin = createRawSqlClient(test.adminUrl, {
    max: 1,
    onnotice: () => undefined,
  });
  app = await buildApp(config, {
    db,
    authService: createAuthService(config, db, {
      logger: pino({ level: "silent" }),
    }),
    checkDb: async () => true,
  });
  owner = await signUp("saved-1015-owner@example.com");
  stranger = await signUp("saved-1015-stranger@example.com");
  const workspace = async (cookie: string) =>
    workspaceResponseSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/v1/workspaces",
          headers: { cookie },
          payload: { name: "Apps" },
        })
      ).json(),
    ).workspace.id;
  workspaceId = await workspace(owner);
  otherWorkspaceId = await workspace(stranger);
  viewer = await member("viewer");
  editor = await member("editor");

  // A connection with two apps: app A 10 a day, app B 1,000 a day.
  await admin`insert into connectors (id, version, manifest) values
    ('snap', '1.0.0', ${admin.json({ id: "snap" })})
    on conflict do nothing`;
  await admin`
    insert into metric_definitions (connector_id, key, name, description,
      kind, unit, granularity, dimensions, aggregations)
    values ('snap', 'snap.downloads', 'Downloads', '', 'delta', 'count',
      'day', '["resource"]', '["sum"]'),
      ('snap', 'snap.visits', 'Visits', '', 'delta', 'count',
      'day', '["resource"]', '["sum"]')
    on conflict do nothing`;
  const [connection] = await admin`
    insert into connections (workspace_id, connector_id, name, config)
    values (${workspaceId}, 'snap', 'Store',
      ${admin.json({ resourceSelection: ["app-a", "app-b"] })})
    returning id`;
  connectionId = connection!.id as string;
  const today = new Date();
  for (let day = 1; day <= 3; day += 1) {
    const date = new Date(today.getTime() - day * 86_400_000)
      .toISOString()
      .slice(0, 10);
    // Visits: app A 1 a day, app B 100 a day.
    for (const [metric, resource, value] of [
      ["snap.downloads", "app-a", 10],
      ["snap.downloads", "app-b", 1000],
      ["snap.visits", "app-a", 1],
      ["snap.visits", "app-b", 100],
    ] as const)
      await admin`
        insert into observations (workspace_id, connection_id,
          metric_definition_id, dimensions, source_timestamp, value)
        select ${workspaceId}, ${connectionId}, m.id,
               ${admin.json({ resource })}, ${`${date}T00:00:00Z`}::timestamptz,
               ${value}
        from metric_definitions m where m.key = ${metric}`;
  }

  // A model whose rows name the apps, as the App Portfolio's does.
  const source = await call("POST", "/data/manual", owner, {
    definition: {
      key: "sales",
      name: "Sales",
      version: 1,
      mode: "snapshot",
      grain: "one sale",
      keyFields: ["id"],
      retentionDays: null,
      fields: [
        ["id", "string"],
        ["app", "string"],
        ["amount", "decimal"],
      ].map(([id, type]) => ({
        id,
        name: id,
        type,
        nullable: false,
        classification: "internal",
      })),
    },
    records: [
      { values: { id: "1", app: APP_A(), amount: "100" } },
      { values: { id: "2", app: APP_B(), amount: "25" } },
    ],
  });
  expect(source.statusCode, source.body).toBe(200);
  const datasetId = source.json().datasetId as string;
  const model = await call("POST", "/data/models", owner, {
    name: "Sales",
    definition: {
      version: 1,
      datasets: [datasetId],
      relationships: [],
      dimensions: [{ id: "app", name: "App", datasetId, fieldId: "app" }],
      measures: [
        {
          id: "income",
          name: "Income",
          kind: "aggregate",
          datasetId,
          aggregate: {
            id: "income",
            name: "income",
            op: "sum",
            fieldId: "amount",
          },
        },
      ],
    },
  });
  expect(model.statusCode, model.body).toBe(200);
  modelId = model.json().model.id as string;
  const published = await call(
    "POST",
    `/data/models/${modelId}/publish`,
    owner,
    { version: 1 },
  );
  expect(published.statusCode, published.body).toBe(200);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await db?.$client.end({ timeout: 5 });
  await admin?.end({ timeout: 5 });
});

describe("routes that take the caller's own query", () => {
  const metric = () => ({
    connectionId,
    metricKey: "snap.downloads",
    period: "last_7_days",
  });
  const routes = () =>
    [
      [
        "/data/models/" + modelId + "/query",
        { measureIds: ["income"], groupBy: [] },
      ],
      ["/metrics/query", metric()],
      ["/metrics/breakdown", { ...metric(), groupBy: "resource" }],
      ["/metrics/currencies", metric()],
      ["/metrics/resources", { connectionId, metricKey: "snap.downloads" }],
    ] as const;

  it("refuse viewers", async () => {
    for (const [path, body] of routes())
      expectError(await call("POST", path, viewer, body), 403, "forbidden");
  });

  it("still answer editors", async () => {
    for (const [path, body] of routes()) {
      const response = await call("POST", path, editor, body);
      expect(response.statusCode, `${path}: ${response.body}`).not.toBe(403);
      expect(response.statusCode, `${path}: ${response.body}`).toBeLessThan(
        500,
      );
    }
    // The model query and the metric query answer with numbers.
    expect(
      (await call("POST", routes()[0][0], editor, routes()[0][1])).statusCode,
    ).toBe(200);
    expect(
      metricQueryResponseSchema.parse(
        (await call("POST", "/metrics/query", editor, metric())).json(),
      ).value,
    ).toBe(3030);
  });

  it("keep the metric list and the currency options for every member", async () => {
    expect((await call("GET", "/metrics", viewer)).statusCode).toBe(200);
    expect((await call("GET", "/currency-conversion", viewer)).statusCode).toBe(
      200,
    );
  });
});

describe("the published-model catalogue", () => {
  it("is the Studio's: editors with sources, viewers not at all", async () => {
    expectError(
      await call("GET", "/dashboards/published-models", viewer),
      403,
      "forbidden",
    );
    const catalogue = publishedModelCatalogSchema.parse(
      (await call("GET", "/dashboards/published-models", editor)).json(),
    );
    const sales = catalogue.models.find((model) => model.modelId === modelId)!;
    expect(sales.dimensions[0]).toMatchObject({ id: "app", fieldId: "app" });
  });
});

describe("saved connection widgets", () => {
  let dashboard: Awaited<ReturnType<typeof save>>;

  beforeAll(async () => {
    dashboard = await save([
      { name: "App A", scope: only(APP_A()), widgets: [downloads(), byApp()] },
      { name: "App B", scope: only(APP_B()), widgets: [downloads(), byApp()] },
      {
        name: "All apps",
        widgets: [
          downloads(allApps),
          byApp(allApps),
          share({ ...allApps, title: "App A's share" }),
        ],
      },
    ]);
  });

  it("read each widget on its slide's scope, for viewers and editors", async () => {
    const [a, b, all] = dashboard.slides;
    for (const cookie of [viewer, editor]) {
      const value = async (slide: { widgets: string[] }) => {
        const response = await saved(
          dashboard.id,
          slide.widgets[0]!,
          "metric",
          cookie,
        );
        expect(response.statusCode, response.body).toBe(200);
        expect(response.headers["cache-control"]).toBe("no-store");
        return metricQueryResponseSchema.parse(response.json()).value;
      };
      expect(await value(a!)).toBe(30);
      expect(await value(b!)).toBe(3000);
      expect(await value(all!)).toBe(3030);

      const groups = async (slide: { widgets: string[] }) => {
        const response = await saved(
          dashboard.id,
          slide.widgets[1]!,
          "breakdown",
          cookie,
        );
        expect(response.statusCode, response.body).toBe(200);
        return metricBreakdownResponseSchema
          .parse(response.json())
          .groups.map((group) => [group.key, group.value]);
      };
      expect(await groups(a!)).toEqual([["app-a", 30]]);
      expect(await groups(b!)).toEqual([["app-b", 3000]]);
      expect(await groups(all!)).toEqual([
        ["app-b", 3000],
        ["app-a", 30],
      ]);

      // A compare widget of two metrics: each side as saved.
      const side = async (query: string) =>
        metricQueryResponseSchema.parse(
          (
            await saved(dashboard.id, all!.widgets[2]!, "metric", cookie, query)
          ).json(),
        ).value;
      expect(await side("")).toBe(30);
      expect(await side("?side=denominator")).toBe(3030);
    }
  });

  it("read what screens show", async () => {
    const screen = await screenValues(dashboard.id);
    const values = screen.slides.map(
      (slide) =>
        (
          slide.widgets.find((widget) => widget.type === "metric") as {
            data: { value: number | null };
          }
        ).data.value,
    );
    expect(values).toEqual([30, 3000, 3030]);
  });

  it("answer only for a widget of that dashboard, read as its type", async () => {
    const [a, , all] = dashboard.slides;
    const other = await save([{ widgets: [downloads(allApps)] }]);
    // Another dashboard's widget through this dashboard.
    expectError(
      await saved(dashboard.id, other.slides[0]!.widgets[0]!, "metric"),
      404,
      "dashboard_widget_not_found",
    );
    // A metric widget as a breakdown or a compare; a bar as a metric.
    expectError(
      await saved(dashboard.id, a!.widgets[0]!, "breakdown"),
      404,
      "dashboard_widget_not_found",
    );
    expectError(
      await saved(dashboard.id, a!.widgets[0]!, "compare"),
      404,
      "dashboard_widget_not_found",
    );
    expectError(
      await saved(dashboard.id, a!.widgets[1]!, "metric"),
      404,
      "dashboard_widget_not_found",
    );
    // A metric widget has no denominator; a compare of metrics no measures.
    expectError(
      await saved(
        dashboard.id,
        a!.widgets[0]!,
        "metric",
        viewer,
        "?side=denominator",
      ),
      404,
      "dashboard_widget_not_found",
    );
    expectError(
      await saved(dashboard.id, all!.widgets[2]!, "compare"),
      404,
      "dashboard_widget_not_found",
    );
    expectError(
      await saved(dashboard.id, a!.widgets[0]!, "metric", viewer, "?side=both"),
      400,
      "invalid_request",
    );
  });

  it("stay in their workspace", async () => {
    const [a] = dashboard.slides;
    const foreign = await app.inject({
      method: "GET",
      url: `/v1/workspaces/${workspaceId}/dashboards/${dashboard.id}/widgets/${a!.widgets[0]}/metric`,
      headers: { cookie: stranger },
    });
    expect(foreign.statusCode).toBe(404);
    const crossed = await app.inject({
      method: "GET",
      url: `/v1/workspaces/${otherWorkspaceId}/dashboards/${dashboard.id}/widgets/${a!.widgets[0]}/metric`,
      headers: { cookie: stranger },
    });
    expectError(crossed, 404, "dashboard_not_found");
    const signedOut = await app.inject({
      method: "GET",
      url: `/v1/workspaces/${workspaceId}/dashboards/${dashboard.id}/widgets/${a!.widgets[0]}/metric`,
    });
    expect(signedOut.statusCode).toBe(401);
  });
});

describe("a widget the dashboard's scope cannot apply", () => {
  /** A widget row as an older save or a direct write left it. */
  async function insertWidget(
    dashboardId: string,
    slideId: string,
    fields: Record<string, unknown>,
  ) {
    const [row] = await admin`
      insert into dashboard_widgets ${admin({
        slide_id: slideId,
        dashboard_id: dashboardId,
        workspace_id: workspaceId,
        x: 8,
        y: 3,
        w: 4,
        h: 3,
        connection_id: connectionId,
        metric_key: "snap.downloads",
        aggregation: "sum",
        period: "last_7_days",
        ...fields,
      })} returning id`;
    return row!.id as string;
  }

  it("is not read under a fixed value", async () => {
    const income = {
      type: "measure",
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      binding: { modelId, measureIds: ["income"], groupBy: [], exclusions: [] },
      options: { view: "value", limit: 20 },
    };
    // A save refuses a connection widget next to a fixed value.
    const refused = await call("POST", "/dashboards", owner, {
      name: "Fixed",
      settings: { dataFilters: [appFilter(APP_A())] },
      slides: [{ widgets: [income, downloads({ ...allApps, x: 4 })] }],
    });
    expectError(refused, 400, "dashboard_filter_not_applicable");
    const fixed = await save([{ widgets: [income] }], [appFilter(APP_A())]);
    const id = await insertWidget(fixed.id, fixed.slides[0]!.id, {
      type: "metric",
    });
    expectError(
      await saved(fixed.id, id, "metric"),
      400,
      "dashboard_filter_not_applicable",
    );
  });

  it("is not read on a slide scope it neither follows nor excludes", async () => {
    const scoped = await save([
      { scope: only(APP_A()), widgets: [downloads()] },
    ]);
    // A compare widget follows no slide scope; saved, it must exclude it.
    const id = await insertWidget(scoped.id, scoped.slides[0]!.id, {
      type: "compare",
      denominator_connection_id: connectionId,
      denominator_metric_key: "snap.downloads",
      denominator_aggregation: "sum",
    });
    expectError(
      await saved(scoped.id, id, "metric"),
      400,
      "dashboard_filter_not_applicable",
    );
    // The metric widget next to it follows the scope.
    expect(
      metricQueryResponseSchema.parse(
        (
          await saved(scoped.id, scoped.slides[0]!.widgets[0]!, "metric")
        ).json(),
      ).value,
    ).toBe(30);
  });

  it("is not read when the dashboard's filters or the slide's scope do not parse", async () => {
    const scoped = await save([
      { scope: only(APP_A()), widgets: [downloads()] },
    ]);
    const widgetId = scoped.slides[0]!.widgets[0]!;
    expect((await saved(scoped.id, widgetId, "metric")).statusCode).toBe(200);
    // A slide scope that fails validation is no "no scope" (all apps).
    await admin`
      update dashboard_slides
      set scope = ${admin.json({ app: { kind: "bogus", values: [APP_A()] } })}
      where id = ${scoped.slides[0]!.id}`;
    expectError(
      await saved(scoped.id, widgetId, "metric"),
      400,
      "dashboard_filter_not_applicable",
    );
    // Nor is a malformed filter list "no filters".
    const filtered = await save([{ widgets: [downloads(allApps)] }]);
    await admin`
      update dashboards
      set data_filters = ${admin.json([{ id: "app", fixedValue: 7 }])}
      where id = ${filtered.id}`;
    expectError(
      await saved(filtered.id, filtered.slides[0]!.widgets[0]!, "metric"),
      400,
      "dashboard_filter_not_applicable",
    );
  });
});

describe("a saved widget read while a save changes it (#1018 review)", () => {
  it("reads the widget and its slide's scope from one snapshot", async () => {
    // Before: app A's downloads (30). After: app B's visits (300). A mix
    // would be app A's visits (3) or app B's downloads (3000).
    const dashboard = await save([
      { scope: only(APP_A()), widgets: [downloads()] },
    ]);
    const slideId = dashboard.slides[0]!.id;
    const widgetId = dashboard.slides[0]!.widgets[0]!;
    const locker = createRawSqlClient(adminUrl, {
      max: 1,
      onnotice: () => undefined,
    });
    try {
      let locked!: () => void;
      const isLocked = new Promise<void>((resolve) => (locked = resolve));
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      // A save that holds the widgets table while the read starts, then
      // changes the widget's metric and its slide's scope together.
      const saving = locker.begin(async (sql) => {
        await sql`lock table dashboard_widgets in access exclusive mode`;
        locked();
        await released;
        await sql`
          update dashboard_slides set scope = ${sql.json(only(APP_B()))}
          where id = ${slideId}`;
        await sql`
          update dashboard_widgets set metric_key = 'snap.visits'
          where id = ${widgetId}`;
      });
      await isLocked;
      const reading = saved(dashboard.id, widgetId, "metric");
      // Until the read waits on the widgets table.
      for (let tries = 0; ; tries += 1) {
        const [waiting] = await admin`
          select count(*)::int as n from pg_locks l
          join pg_class c on c.oid = l.relation
          where c.relname = 'dashboard_widgets' and not l.granted`;
        if (waiting!.n > 0) break;
        if (tries > 200) throw new Error("the read never waited");
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      release();
      await saving;
      const response = await reading;
      expect(response.statusCode, response.body).toBe(200);
      expect([30, 300]).toContain(
        metricQueryResponseSchema.parse(response.json()).value,
      );
    } finally {
      await locker.end({ timeout: 5 });
    }
  });
});

describe("routes viewers no longer reach (#1018 review)", () => {
  it("lists a connection's raw observations to editors only", async () => {
    const url = `/connections/${connectionId}/observations?limit=5`;
    expectError(await call("GET", url, viewer), 403, "forbidden");
    const asEditor = await call("GET", url, editor);
    expect(asEditor.statusCode, asEditor.body).toBe(200);
    expect(asEditor.json().observations.length).toBeGreaterThan(0);
    // The connection itself stays readable for viewers.
    expect(
      (await call("GET", `/connections/${connectionId}`, viewer)).statusCode,
    ).toBe(200);
  });

  it("resolves any models' products for the Studio only", async () => {
    const body = { modelIds: [modelId] };
    expectError(
      await call("POST", "/dashboards/product-apps", viewer, body),
      403,
      "forbidden",
    );
    const asEditor = await call(
      "POST",
      "/dashboards/product-apps",
      editor,
      body,
    );
    expect(asEditor.statusCode, asEditor.body).toBe(200);
  });
});

describe("a saved widget whose options do not parse (#1018 review)", () => {
  it("is refused, never read with defaults in their place", async () => {
    const dashboard = await save([
      {
        widgets: [
          downloads(allApps),
          share({ ...allApps, x: 4 }),
          byApp({ ...allApps, x: 8 }),
        ],
      },
    ]);
    const [metric, compare, bar] = dashboard.slides[0]!.widgets;
    for (const id of [metric!, compare!])
      expect((await saved(dashboard.id, id, "metric")).statusCode).toBe(200);
    await admin`
      update dashboard_widgets set options = ${admin.json({ showSparkline: "yes" })}
      where id = ${metric!}`;
    await admin`
      update dashboard_widgets set options = ${admin.json({ format: "bogus" })}
      where id = ${compare!}`;
    await admin`
      update dashboard_widgets set options = ${admin.json({ groupBy: 7 })}
      where id = ${bar!}`;
    for (const [id, read, query] of [
      [metric!, "metric", ""],
      [compare!, "metric", ""],
      [compare!, "metric", "?side=denominator"],
      [bar!, "breakdown", ""],
    ] as const)
      expectError(
        await saved(dashboard.id, id, read, viewer, query),
        400,
        "dashboard_widget_invalid",
      );
  });
});
