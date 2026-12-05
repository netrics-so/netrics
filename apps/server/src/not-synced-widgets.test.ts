import { randomUUID } from "node:crypto";

import type { FastifyInstance } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  connectionResponseSchema,
  createPairingResponseSchema,
  pollPairingResponseSchema,
  dashboardDataResponseSchema,
  dashboardResponseSchema,
  modelResponseSchema,
  sourceDatasetSchema,
  SOURCE_NOT_SYNCED_WARNING,
  workspaceListResponseSchema,
} from "@netrics/contracts";
import { ConnectorRegistry } from "@netrics/connector-runtime";
import { createDemoConnector, demoManifest } from "@netrics/connectors";
import {
  createDatabase,
  createRawSqlClient,
  ingestDatasetPage,
  withWorkspace,
  type Database,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import { syncCatalog } from "./sync/catalog.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// The "not synced" note beyond a measure tile (#1023): items, state and
// rows widgets that read a dataset turned off on its connection carry the
// model query's source warning, in the dashboard's data and on screens.

const CONNECTOR = "not-synced-widgets";

const field = (id: string, type: string, extra: object = {}) => ({
  id,
  name: id,
  type,
  nullable: id !== "id",
  classification: "internal",
  ...extra,
});
const services = sourceDatasetSchema.parse({
  key: "services",
  name: "Services",
  version: 1,
  keyFields: ["id"],
  grain: "one service",
  mode: "upsert",
  retentionDays: null,
  fields: [
    field("id", "string"),
    field("name", "string"),
    field("state", "string"),
    field("deployed_on", "date"),
    field("logo", "string", { role: "image" }),
  ],
});
const orders = sourceDatasetSchema.parse({
  ...services,
  key: "orders",
  name: "Orders",
  fields: [field("id", "string")],
});

function registry(): ConnectorRegistry {
  const demo = createDemoConnector();
  const result = new ConnectorRegistry();
  result.register({
    ...demo,
    manifest: {
      ...demoManifest,
      id: CONNECTOR,
      name: "Not synced widgets",
      sdkVersion: "^0.2.28",
      translations: {},
      datasets: [orders, services],
      optionalDatasets: ["services"],
    },
  });
  return result;
}

type Response = Awaited<ReturnType<FastifyInstance["inject"]>>;
let app: FastifyInstance;
let db: Database;
let admin: Sql;
let owner: string;
let workspaceId: string;

function call(
  method: "GET" | "POST" | "PUT",
  url: string,
  payload?: unknown,
): Promise<Response> {
  return app.inject({
    method,
    url: url.startsWith("/v1/") ? url : `/v1/workspaces/${workspaceId}${url}`,
    headers: { cookie: owner },
    ...(payload !== undefined
      ? { payload: payload as Record<string, unknown> }
      : {}),
  });
}

beforeAll(async () => {
  const testDb = await createTestDatabase();
  const config = loadConfig({
    DATABASE_URL: testDb.appUrl,
    LOG_LEVEL: "silent",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
  });
  db = createDatabase(testDb.appUrl);
  const catalogOwner = createDatabase(testDb.adminUrl, { max: 1 });
  await syncCatalog(catalogOwner, registry());
  await catalogOwner.$client.end({ timeout: 5 });
  app = await buildApp(config, {
    db,
    authService: createAuthService(config, db, {
      logger: pino({ level: "silent" }),
    }),
    registry: registry(),
    checkDb: async () => true,
  });
  admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  const signUp = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: {
      name: "Ada",
      email: "not-synced@example.com",
      password: "password-12345",
    },
  });
  expect(signUp.statusCode).toBe(200);
  const header = signUp.headers["set-cookie"];
  owner = (Array.isArray(header) ? header : [header])
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
  const bootstrap = await call("POST", "/v1/bootstrap", {
    workspaceName: "Not synced",
  });
  expect(bootstrap.statusCode, bootstrap.body).toBe(200);
  workspaceId = workspaceListResponseSchema.parse(
    (await call("GET", "/v1/workspaces")).json(),
  ).workspaces[0]!.id;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.close();
  await db?.$client.end({ timeout: 5 }).catch(() => undefined);
  await admin?.end({ timeout: 5 }).catch(() => undefined);
});

describe("not synced note on items, state and rows widgets (#1023)", () => {
  it("carries the source warning through each widget's data", async () => {
    const created = await call("POST", "/connections", {
      connectorId: CONNECTOR,
      name: "Services",
      config: {},
    });
    expect(created.statusCode, created.body).toBe(200);
    const connectionId = connectionResponseSchema.parse(created.json())
      .connection.id;
    await withWorkspace(db, { workspaceId }, (tx) =>
      ingestDatasetPage(tx, {
        workspaceId,
        connectionId,
        definition: services,
        page: {
          datasetKey: "services",
          schemaVersion: 1,
          refreshKey: "r1",
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: ["api", "web"].map((id, index) => ({
            values: {
              id,
              name: id,
              state: index === 0 ? "up" : "down",
              deployed_on: `2026-11-0${index + 1}`,
              logo: `https://img.example/${id}.png`,
            },
          })),
        },
        now: new Date(),
      }),
    );
    const [row] = await admin<{ id: string }[]>`
      select id from data_datasets
      where connection_id = ${connectionId} and key = 'services'`;
    const datasetId = row!.id;
    const model = await call("POST", "/data/models", {
      name: "Services",
      definition: {
        version: 1,
        datasets: [datasetId],
        relationships: [],
        dimensions: ["name", "state", "deployed_on", "logo"].map((id) => ({
          id,
          name: id,
          datasetId,
          fieldId: id,
          ...(id === "deployed_on"
            ? { timeAlignment: "reporting_date" as const }
            : {}),
        })),
        measures: [
          {
            id: "services",
            name: "Services",
            kind: "aggregate",
            datasetId,
            aggregate: { id: "services", name: "Services", op: "count" },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const modelId = modelResponseSchema.parse(model.json()).model.id;
    const published = await call("POST", `/data/models/${modelId}/publish`, {
      version: 1,
    });
    expect(published.statusCode, published.body).toBe(200);

    const items = {
      binding: {
        modelId,
        imageDimensionId: "logo",
        titleDimensionId: "name",
        timeDimensionId: "deployed_on",
      },
      options: { count: 3 },
    };
    const state = {
      binding: { modelId, nameDimensionId: "name", stateDimensionId: "state" },
      options: {},
    };
    const rows = (source: Record<string, unknown>, columns: string[]) => ({
      binding: {
        source,
        columns: columns.map((id) => ({ id })),
        sort: { columnId: columns[0]!, direction: "asc" },
      },
      options: {},
    });
    const modelRows = rows({ modelId }, ["name"]);
    const tableRows = rows({ table: { ref: datasetId } }, ["name"]);
    const preview = async () => {
      const response = await call("POST", "/dashboards/data/preview", {
        filters: [],
        widgets: [],
        items: [{ id: randomUUID(), ...items }],
        states: [{ id: randomUUID(), ...state }],
        rows: [
          { id: randomUUID(), ...modelRows },
          { id: randomUUID(), ...tableRows },
        ],
      });
      expect(response.statusCode, response.body).toBe(200);
      return dashboardDataResponseSchema.parse(response.json());
    };
    const warnings = (data: Awaited<ReturnType<typeof preview>>) => [
      data.items[0]!.warnings,
      data.states[0]!.warnings,
      data.rows[0]!.warnings,
      data.rows[1]!.warnings,
    ];

    const on = await preview();
    expect(on.items[0]!.items.map((item) => item.title)).toEqual([
      "web",
      "api",
    ]);
    expect(on.states[0]!.total).toBe(2);
    expect(on.rows.map((data) => data.totalRows)).toEqual([2, 2]);
    expect(warnings(on)).toEqual([undefined, undefined, undefined, undefined]);

    await admin`update connections set disabled_datasets = '{services}'
      where id = ${connectionId}`;
    // Turned off: the stored rows still show, with the note.
    const off = await preview();
    expect(off.items[0]!.items).toHaveLength(2);
    expect(off.states[0]!.total).toBe(2);
    expect(off.rows.map((data) => data.totalRows)).toEqual([2, 2]);
    expect(warnings(off)).toEqual([
      [SOURCE_NOT_SYNCED_WARNING],
      [SOURCE_NOT_SYNCED_WARNING],
      [SOURCE_NOT_SYNCED_WARNING],
      [SOURCE_NOT_SYNCED_WARNING],
    ]);

    // A paired screen's payload carries it too.
    const dashboard = await call("POST", "/dashboards", {
      name: "Services",
      slides: [
        {
          widgets: [
            { type: "items", x: 0, y: 0, w: 4, h: 4, ...items },
            { type: "state", x: 4, y: 0, w: 4, h: 4, ...state },
            { type: "rows", x: 8, y: 0, w: 4, h: 4, ...modelRows },
          ],
        },
      ],
    });
    expect(dashboard.statusCode, dashboard.body).toBe(200);
    const dashboardId = dashboardResponseSchema.parse(dashboard.json())
      .dashboard.id;
    const saved = await call("POST", `/dashboards/${dashboardId}/data`, {
      values: {},
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const data = dashboardDataResponseSchema.parse(saved.json());
    expect([
      data.items[0]!.warnings,
      data.states[0]!.warnings,
      data.rows[0]!.warnings,
    ]).toEqual([
      [SOURCE_NOT_SYNCED_WARNING],
      [SOURCE_NOT_SYNCED_WARNING],
      [SOURCE_NOT_SYNCED_WARNING],
    ]);

    // A paired screen's payload (schema 3) carries them through the
    // device projection.
    const started = await app.inject({
      method: "POST",
      url: "/v1/device/pairings",
      remoteAddress: "203.0.113.23",
    });
    const pairing = createPairingResponseSchema.parse(started.json());
    const approved = await call("POST", "/devices/approve", {
      code: pairing.code,
      name: "Wall",
      dashboardId,
    });
    expect(approved.statusCode, approved.body).toBe(200);
    const polled = pollPairingResponseSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/v1/device/pairings/poll",
          payload: {
            pairingId: pairing.pairingId,
            pollSecret: pairing.pollSecret,
          },
        })
      ).json(),
    );
    if (polled.status !== "approved") throw new Error("not approved");
    const screen = await app.inject({
      method: "GET",
      url: "/v1/device/dashboard?schema=3&features=items,state,rows",
      headers: { authorization: `Bearer ${polled.credentials.accessToken}` },
    });
    expect(screen.statusCode, screen.body).toBe(200);
    const widgets = (
      screen.json() as {
        slides: Array<{
          widgets: Array<{ type: string; data: { warnings?: string[] } }>;
        }>;
      }
    ).slides[0]!.widgets;
    expect(
      widgets.map((widget) => [widget.type, widget.data.warnings]),
    ).toEqual([
      ["items", [SOURCE_NOT_SYNCED_WARNING]],
      ["state", [SOURCE_NOT_SYNCED_WARNING]],
      ["rows", [SOURCE_NOT_SYNCED_WARNING]],
    ]);
  });
});
