import type { FastifyInstance } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  connectionDatasetImpactResponseSchema,
  connectionDatasetsResponseSchema,
  connectionDetailResponseSchema,
  connectionResponseSchema,
  dataPreviewResponseSchema,
  modelQueryResponseSchema,
  modelResponseSchema,
  preparationResponseSchema,
  sourceDatasetSchema,
  SOURCE_NOT_SYNCED_WARNING,
  workspaceListResponseSchema,
  type SourceDatasetDefinition,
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
import { datasetChoiceProblem } from "./connections/datasets.js";
import { loadConfig } from "./env.js";
import { syncCatalog } from "./sync/catalog.js";
import { addMemberViaInvitation } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Which datasets a connection syncs, through the API (#964): the switch,
// its checks and audit, the impact preview, the "not synced" warning on
// what reads a dataset turned off, and freshness shown as off.

const CONNECTOR = "selection-demo";

const dataset = (key: string, name: string): SourceDatasetDefinition =>
  sourceDatasetSchema.parse({
    key,
    name,
    version: 1,
    keyFields: ["id"],
    grain: "one row",
    mode: "upsert",
    retentionDays: null,
    fields: [
      {
        id: "id",
        name: "ID",
        type: "string",
        nullable: false,
        classification: "internal",
      },
      {
        id: "amount",
        name: "Amount",
        type: "integer",
        nullable: false,
        classification: "internal",
      },
    ],
  });
const orders = dataset("orders", "Orders");
const costs = dataset("costs", "Costs");
const refunds = dataset("refunds", "Refunds");

function registry(): ConnectorRegistry {
  const demo = createDemoConnector();
  const result = new ConnectorRegistry();
  result.register({
    ...demo,
    manifest: {
      ...demoManifest,
      id: CONNECTOR,
      name: "Selection demo",
      sdkVersion: "^0.2.28",
      translations: {},
      datasets: [orders, costs, refunds],
      optionalDatasets: ["costs", "refunds"],
      freshnessStreams: [
        {
          key: "costs",
          name: "Costs",
          kind: "periodic",
          timeZone: "UTC",
          datasets: ["costs"],
        },
      ],
    },
  });
  return result;
}

type Response = Awaited<ReturnType<FastifyInstance["inject"]>>;

let app: FastifyInstance;
let db: Database;
let admin: Sql;
let owner: string;
let viewer: string;
let workspaceId: string;

async function signUp(email: string, name: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { name, email, password: "password-12345" },
  });
  expect(response.statusCode).toBe(200);
  const header = response.headers["set-cookie"];
  const cookies = Array.isArray(header) ? header : [header];
  return cookies
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
}

function call(
  method: "GET" | "POST" | "PUT" | "PATCH",
  url: string,
  cookie: string,
  payload?: unknown,
): Promise<Response> {
  return app.inject({
    method,
    url: `/v1/workspaces/${workspaceId}${url}`,
    headers: { cookie },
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
  const authService = createAuthService(config, db, {
    logger: pino({ level: "silent" }),
  });
  app = await buildApp(config, {
    db,
    authService,
    registry: registry(),
    checkDb: async () => true,
  });
  admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  owner = await signUp("selection-owner@example.com", "Ada Owner");
  viewer = await signUp("selection-viewer@example.com", "Vic Viewer");
  const bootstrap = await app.inject({
    method: "POST",
    url: "/v1/bootstrap",
    headers: { cookie: owner },
    payload: { workspaceName: "Selection" },
  });
  expect(bootstrap.statusCode).toBe(200);
  workspaceId = workspaceListResponseSchema.parse(
    (
      await app.inject({
        method: "GET",
        url: "/v1/workspaces",
        headers: { cookie: owner },
      })
    ).json(),
  ).workspaces[0]!.id;
  expect(
    (
      await addMemberViaInvitation(
        app,
        db,
        owner,
        workspaceId,
        "selection-viewer@example.com",
        "viewer",
      )
    ).statusCode,
  ).toBe(200);
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.close();
  await db?.$client.end({ timeout: 5 }).catch(() => undefined);
  await admin?.end({ timeout: 5 }).catch(() => undefined);
});

describe("datasetChoiceProblem", () => {
  const manifest = {
    datasets: [orders, costs],
    optionalDatasets: ["orders", "costs"],
    metrics: [],
  };
  it("refuses unknown and required keys, and turning everything off without metrics", () => {
    expect(datasetChoiceProblem(manifest, ["costs"])).toBeNull();
    expect(datasetChoiceProblem(manifest, ["gone"])).toBe(
      "connection_dataset_unknown",
    );
    expect(
      datasetChoiceProblem({ ...manifest, optionalDatasets: ["costs"] }, [
        "orders",
      ]),
    ).toBe("connection_dataset_required");
    expect(datasetChoiceProblem(manifest, ["orders", "costs"])).toBe(
      "connection_datasets_empty",
    );
    // A connector with metrics still syncs them.
    expect(
      datasetChoiceProblem({ ...manifest, metrics: demoManifest.metrics }, [
        "orders",
        "costs",
      ]),
    ).toBeNull();
  });
});

describe("connection datasets (#964)", () => {
  it("turns an optional dataset off and on, shows the impact, and marks what reads it as not synced", async () => {
    const created = await call("POST", "/connections", owner, {
      connectorId: CONNECTOR,
      name: "Store",
      config: {},
    });
    expect(created.statusCode, created.body).toBe(200);
    const connectionId = connectionResponseSchema.parse(created.json())
      .connection.id;
    await withWorkspace(db, { workspaceId }, (tx) =>
      ingestDatasetPage(tx, {
        workspaceId,
        connectionId,
        definition: costs,
        page: {
          datasetKey: "costs",
          schemaVersion: 1,
          refreshKey: "r1",
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: [{ values: { id: "a", amount: 3 } }],
        },
        now: new Date(),
      }),
    );
    await admin`
      insert into connection_freshness (workspace_id, connection_id, stream,
        resource, checked_at, data_through, time_zone, next_expected_at)
      values (${workspaceId}, ${connectionId}, 'costs', '', now(),
        '2026-11-01', 'UTC', now() - interval '3 days')`;
    const url = `/connections/${connectionId}/datasets`;

    const listed = connectionDatasetsResponseSchema.parse(
      (await call("GET", url, viewer)).json(),
    ).datasets;
    const costsId = listed.find((d) => d.key === "costs")!.sourceId!;
    expect(listed).toEqual([
      {
        key: "orders",
        name: "Orders",
        optional: false,
        enabled: true,
        sourceId: null,
        hasData: false,
        removable: false,
      },
      {
        key: "costs",
        name: "Costs",
        optional: true,
        enabled: true,
        sourceId: expect.any(String),
        hasData: true,
        removable: true,
      },
      {
        key: "refunds",
        name: "Refunds",
        optional: true,
        enabled: true,
        sourceId: null,
        hasData: false,
        removable: false,
      },
    ]);

    // What reads it: a preparation and a model.
    const preparation = await call("POST", "/data/preparations", owner, {
      name: "Cost rows",
      graph: {
        version: 1,
        nodes: [{ id: "raw", type: "source", datasetId: costsId }],
        outputs: ["raw"],
      },
    });
    expect(preparation.statusCode, preparation.body).toBe(200);
    const preparationId = preparationResponseSchema.parse(preparation.json())
      .preparation.id;
    const model = await call("POST", "/data/models", owner, {
      name: "Costs model",
      definition: {
        version: 1,
        datasets: [costsId],
        relationships: [],
        dimensions: [
          { id: "id", name: "ID", datasetId: costsId, fieldId: "id" },
        ],
        measures: [
          {
            id: "amount",
            name: "Amount",
            kind: "aggregate",
            datasetId: costsId,
            aggregate: {
              id: "amount",
              name: "Amount",
              op: "sum",
              fieldId: "amount",
            },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const modelId = modelResponseSchema.parse(model.json()).model.id;
    expect(
      (
        await call("POST", `/data/models/${modelId}/publish`, owner, {
          version: 1,
        })
      ).statusCode,
    ).toBe(200);

    const impact = await call("GET", `${url}/impact?key=costs`, owner);
    expect(impact.statusCode, impact.body).toBe(200);
    expect(
      connectionDatasetImpactResponseSchema.parse(impact.json()),
    ).toMatchObject({
      keys: ["costs"],
      preparations: [{ id: preparationId, name: "Cost rows" }],
      models: [{ id: modelId, name: "Costs model" }],
      hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
    });
    expect(
      (await call("GET", `${url}/impact?key=orders`, owner)).json(),
    ).toMatchObject({ preparations: [], models: [], dashboards: [] });
    expect((await call("GET", `${url}/impact?key=gone`, owner)).json()).toEqual(
      { error: "connection_dataset_unknown" },
    );
    expect(
      (await call("GET", `${url}/impact?key=costs`, viewer)).statusCode,
    ).toBe(403);

    // Refused: a viewer, a required dataset, an unknown one.
    expect(
      (await call("PUT", url, viewer, { disabled: ["costs"] })).statusCode,
    ).toBe(403);
    for (const [disabled, error] of [
      [["orders"], "connection_dataset_required"],
      [["gone"], "connection_dataset_unknown"],
    ] as const) {
      const refused = await call("PUT", url, owner, { disabled });
      expect(refused.statusCode).toBe(400);
      expect(refused.json()).toEqual({ error });
    }

    // Before: the stored rows read without a warning, and the old
    // freshness row is late.
    const preview = async () => {
      const response = await call("POST", "/data/preview", owner, {
        sourceId: costsId,
      });
      expect(response.statusCode, response.body).toBe(200);
      return dataPreviewResponseSchema.parse(response.json());
    };
    const query = async () => {
      const response = await call(
        "POST",
        `/data/models/${modelId}/query`,
        owner,
        { measureIds: ["amount"], groupBy: [] },
      );
      expect(response.statusCode, response.body).toBe(200);
      return modelQueryResponseSchema.parse(response.json());
    };
    const freshness = async () =>
      connectionDetailResponseSchema
        .parse(
          (await call("GET", `/connections/${connectionId}`, owner)).json(),
        )
        .freshness.find((stream) => stream.key === "costs")!;
    expect((await preview()).warnings).not.toContain(SOURCE_NOT_SYNCED_WARNING);
    expect((await freshness()).off).toBeUndefined();
    expect((await freshness()).entries[0]!.late).toBe(true);

    const off = await call("PUT", url, owner, { disabled: ["costs"] });
    expect(off.statusCode, off.body).toBe(200);
    expect(
      connectionDatasetsResponseSchema
        .parse(off.json())
        .datasets.map((d) => [d.key, d.enabled]),
    ).toEqual([
      ["orders", true],
      ["costs", false],
      ["refunds", true],
    ]);

    // Turned off: the rows still read, with the warning, in a preview and
    // in a model query; freshness says off, never late.
    const read = await preview();
    expect(read.rows).toEqual([{ id: "a", amount: 3 }]);
    expect(read.warnings).toContain(SOURCE_NOT_SYNCED_WARNING);
    const queried = await query();
    expect(queried.rows[0]!.measures.amount!.value).toBe("3");
    expect(queried.warnings).toContain(SOURCE_NOT_SYNCED_WARNING);
    const stream = await freshness();
    expect(stream.off).toBe(true);
    expect(stream.entries[0]).toMatchObject({ late: false, overdue: false });

    // On again: no warning.
    const on = await call("PUT", url, owner, { disabled: [] });
    expect(on.statusCode, on.body).toBe(200);
    expect((await preview()).warnings).not.toContain(SOURCE_NOT_SYNCED_WARNING);
    expect((await query()).warnings).not.toContain(SOURCE_NOT_SYNCED_WARNING);

    const audit = await admin`
      select actor_user_id, metadata from audit_events
      where action = 'connection.datasets_updated' and target = ${connectionId}
      order by created_at`;
    expect(audit.map((row) => row.metadata)).toEqual([
      {
        connectorId: CONNECTOR,
        disabled: ["costs"],
        turnedOff: ["costs"],
        turnedOn: [],
      },
      {
        connectorId: CONNECTOR,
        disabled: [],
        turnedOff: [],
        turnedOn: ["costs"],
      },
    ]);
    expect(audit.every((row) => row.actor_user_id !== null)).toBe(true);
  });

  it("says a dataset has data only while its current generation has readable rows (#964 review)", async () => {
    const created = await call("POST", "/connections", owner, {
      connectorId: CONNECTOR,
      name: "Expired store",
      config: {},
    });
    const connectionId = connectionResponseSchema.parse(created.json())
      .connection.id;
    await withWorkspace(db, { workspaceId }, (tx) =>
      ingestDatasetPage(tx, {
        workspaceId,
        connectionId,
        definition: costs,
        page: {
          datasetKey: "costs",
          schemaVersion: 1,
          refreshKey: "r1",
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: [{ values: { id: "a", amount: 3 } }],
        },
        now: new Date(),
      }),
    );
    const hasData = async () =>
      connectionDatasetsResponseSchema
        .parse(
          (
            await call("GET", `/connections/${connectionId}/datasets`, owner)
          ).json(),
        )
        .datasets.find((d) => d.key === "costs")!.hasData;
    expect(await hasData()).toBe(true);
    // Retention expired its rows: published once, nothing to read now.
    await admin`
      update data_generations set expires_at = now() - interval '1 day'
      where dataset_id in (select id from data_datasets
        where connection_id = ${connectionId})`;
    expect(await hasData()).toBe(false);
  });

  it("answers 404 for a connection of another workspace", async () => {
    const response = await call(
      "GET",
      "/connections/00000000-0000-4000-8000-000000000000/datasets",
      owner,
    );
    expect(response.statusCode).toBe(404);
  });
});

describe("reads of datasets turned off (#964 review)", () => {
  /** A connection with costs rows (ids), and a published model on costs. */
  async function setup(name: string, ids: string[], complete = true) {
    const created = await call("POST", "/connections", owner, {
      connectorId: CONNECTOR,
      name,
      config: {},
    });
    const connectionId = connectionResponseSchema.parse(created.json())
      .connection.id;
    for (const key of ["costs", "orders"] as const)
      await withWorkspace(db, { workspaceId }, (tx) =>
        ingestDatasetPage(tx, {
          workspaceId,
          connectionId,
          definition: key === "costs" ? costs : orders,
          page: {
            datasetKey: key,
            schemaVersion: 1,
            refreshKey: `r-${key}`,
            pageKey: "p1",
            previousPageKey: null,
            complete,
            records: ids.map((id, index) => ({
              values: { id, amount: index + 1 },
            })),
          },
          now: new Date(),
        }),
      );
    const [row] = await admin<{ id: string; key: string }[]>`
      select id, key from data_datasets
      where connection_id = ${connectionId} and key = 'costs'`;
    const [ordersRow] = await admin<{ id: string }[]>`
      select id from data_datasets
      where connection_id = ${connectionId} and key = 'orders'`;
    const costsId = row!.id;
    const model = await call("POST", "/data/models", owner, {
      name: `${name} model`,
      definition: {
        version: 1,
        datasets: [costsId],
        relationships: [],
        dimensions: [
          { id: "id", name: "ID", datasetId: costsId, fieldId: "id" },
        ],
        measures: [
          {
            id: "amount",
            name: "Amount",
            kind: "aggregate",
            datasetId: costsId,
            aggregate: {
              id: "amount",
              name: "Amount",
              op: "sum",
              fieldId: "amount",
            },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const modelId = modelResponseSchema.parse(model.json()).model.id;
    const published = await call(
      "POST",
      `/data/models/${modelId}/publish`,
      owner,
      { version: 1 },
    );
    expect(published.statusCode, published.body).toBe(200);
    const query = async (input: Record<string, unknown>) => {
      const response = await call(
        "POST",
        `/data/models/${modelId}/query`,
        owner,
        { measureIds: ["amount"], groupBy: [], ...input },
      );
      expect(response.statusCode, response.body).toBe(200);
      return modelQueryResponseSchema.parse(response.json());
    };
    return {
      connectionId,
      costsId,
      ordersId: ordersRow!.id,
      modelId,
      query,
    };
  }

  it("takes only the connector's optional datasets as turned off, as the worker does", async () => {
    const { connectionId, ordersId } = await setup("Required", ["a"]);
    // A stored choice naming a required dataset (e.g. made optional by an
    // older connector version): the worker syncs it, so it is synced.
    await admin`update connections set disabled_datasets = '{orders}'
      where id = ${connectionId}`;
    const response = await call("POST", "/data/preview", owner, {
      sourceId: ordersId,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(
      dataPreviewResponseSchema.parse(response.json()).warnings,
    ).not.toContain(SOURCE_NOT_SYNCED_WARNING);
  });

  it("reads a dataset turned off before its first rows as not synced, not pending", async () => {
    const { connectionId, query } = await setup("Never", ["a"], false);
    const pending = await query({});
    expect(pending.warnings).toContain("data_source_pending");
    await admin`update connections set disabled_datasets = '{costs}'
      where id = ${connectionId}`;
    const off = await query({});
    expect(off.warnings).toContain(SOURCE_NOT_SYNCED_WARNING);
    expect(off.warnings).not.toContain("data_source_pending");
    expect(off.pendingSources ?? []).toEqual([]);
    // Nothing to read, but the incomplete refresh's pages are stored: its
    // data can be removed (#1023), and then nothing is left.
    const url = `/connections/${connectionId}/datasets`;
    const listed = () =>
      call("GET", url, owner).then((response) =>
        connectionDatasetsResponseSchema
          .parse(response.json())
          .datasets.find((d) => d.key === "costs")!,
      );
    expect(await listed()).toMatchObject({ hasData: false, removable: true });
    const removed = await call("POST", `${url}/remove-data`, owner, {
      key: "costs",
    });
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await listed()).toMatchObject({ hasData: false, removable: false });
  });

  it("removes a turned-off dataset's stored data on request, and it catches up as new when turned on (#1023)", async () => {
    const {
      connectionId,
      costsId,
      ordersId,
      modelId: costsModelId,
      query,
    } = await setup("Remove", ["a", "b"]);
    const url = `/connections/${connectionId}/datasets`;
    const remove = (key: string, cookie = owner) =>
      call("POST", `${url}/remove-data`, cookie, { key });
    const counts = async () => {
      const [row] = await admin<{ generations: number; records: number }[]>`
        select
          (select count(*)::int from data_generations
            where dataset_id = ${costsId}) as generations,
          (select count(*)::int from data_records r join data_generations g
            on g.id = r.generation_id where g.dataset_id = ${costsId})
            as records`;
      return row!;
    };
    expect(await counts()).toEqual({ generations: 1, records: 2 });
    // Only a dataset turned off, only by who may change the connection.
    const on = await remove("costs");
    expect(on.statusCode, on.body).toBe(409);
    expect(on.json()).toEqual({ error: "connection_dataset_enabled" });
    expect((await remove("nope")).statusCode).toBe(400);
    expect((await remove("orders")).statusCode).toBe(409);
    expect(
      (
        await call(
          "POST",
          `/connections/00000000-0000-4000-8000-000000000000/datasets/remove-data`,
          owner,
          { key: "costs" },
        )
      ).statusCode,
    ).toBe(404);
    expect(
      (await call("PUT", url, owner, { disabled: ["costs"] })).statusCode,
    ).toBe(200);
    expect((await remove("costs", viewer)).statusCode).toBe(403);
    expect(await counts()).toEqual({ generations: 1, records: 2 });
    expect((await query({ groupBy: ["id"] })).rows).toHaveLength(2);

    // Page sessions: one over costs, one over orders (another dataset).
    const ordersModel = await call("POST", "/data/models", owner, {
      name: "Remove orders",
      definition: {
        version: 1,
        datasets: [ordersId],
        relationships: [],
        dimensions: [
          { id: "id", name: "ID", datasetId: ordersId, fieldId: "id" },
        ],
        measures: [
          {
            id: "amount",
            name: "Amount",
            kind: "aggregate",
            datasetId: ordersId,
            aggregate: {
              id: "amount",
              name: "Amount",
              op: "sum",
              fieldId: "amount",
            },
          },
        ],
      },
    });
    expect(ordersModel.statusCode, ordersModel.body).toBe(200);
    const ordersModelId = modelResponseSchema.parse(ordersModel.json()).model
      .id;
    expect(
      (
        await call("POST", `/data/models/${ordersModelId}/publish`, owner, {
          version: 1,
        })
      ).statusCode,
    ).toBe(200);
    const ordersQuery = (input: Record<string, unknown>) =>
      call("POST", `/data/models/${ordersModelId}/query`, owner, {
        measureIds: ["amount"],
        groupBy: ["id"],
        limit: 1,
        ...input,
      });
    const ordersFirst = modelQueryResponseSchema.parse(
      (await ordersQuery({ pinPages: true })).json(),
    );
    const costsFirst = await query({
      groupBy: ["id"],
      limit: 1,
      pinPages: true,
    });
    expect(ordersFirst.nextPageToken).toBeDefined();
    expect(costsFirst.nextPageToken).toBeDefined();

    const removed = await remove("costs");
    expect(removed.statusCode, removed.body).toBe(200);
    expect(
      connectionDatasetsResponseSchema
        .parse(removed.json())
        .datasets.find((d) => d.key === "costs"),
    ).toMatchObject({
      enabled: false,
      sourceId: costsId,
      hasData: false,
      removable: false,
    });
    expect(await counts()).toEqual({ generations: 0, records: 0 });
    // The session over costs ends; the one over orders goes on, also after
    // a repeated removal.
    const costsNext = await call(
      "POST",
      `/data/models/${costsModelId}/query`,
      owner,
      {
        measureIds: ["amount"],
        groupBy: ["id"],
        limit: 1,
        pageToken: costsFirst.nextPageToken,
      },
    );
    expect(costsNext.statusCode).toBe(409);
    expect((await remove("costs")).statusCode).toBe(200);
    const ordersNext = await ordersQuery({
      pageToken: ordersFirst.nextPageToken,
    });
    expect(ordersNext.statusCode, ordersNext.body).toBe(200);
    // What reads it keeps its binding: no rows, still "not synced".
    const off = await query({ groupBy: ["id"] });
    expect(off.rows).toEqual([]);
    expect(off.warnings).toContain(SOURCE_NOT_SYNCED_WARNING);
    expect(off.warnings).not.toContain("data_source_pending");
    const [audit] = await admin<{ metadata: Record<string, unknown> }[]>`
      select metadata from audit_events
      where action = 'connection.dataset_data_removed'
        and target = ${connectionId}`;
    expect(audit?.metadata).toMatchObject({
      key: "costs",
      hadStoredData: true,
    });

    // Turned on again: a new dataset waiting for its first rows, which a
    // catch-up backfill reads.
    expect((await call("PUT", url, owner, { disabled: [] })).statusCode).toBe(
      200,
    );
    const [state] = await admin<{ dataset_catch_up: string[] }[]>`
      select dataset_catch_up from connection_state
      where connection_id = ${connectionId}`;
    expect(state?.dataset_catch_up).toContain("costs");
    const pending = await query({ groupBy: ["id"] });
    expect(pending.warnings).toContain("data_source_pending");
    expect(pending.warnings).not.toContain(SOURCE_NOT_SYNCED_WARNING);
    await withWorkspace(db, { workspaceId }, (tx) =>
      ingestDatasetPage(tx, {
        workspaceId,
        connectionId,
        definition: costs,
        page: {
          datasetKey: "costs",
          schemaVersion: 1,
          refreshKey: "r-after",
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: [{ values: { id: "c", amount: 7 } }],
        },
        now: new Date(),
      }),
    );
    const fresh = await query({ groupBy: ["id"] });
    expect(fresh.warnings).not.toContain("data_source_pending");
    expect(fresh.rows.map((row) => row.dimensions.id)).toEqual(["c"]);
  });

  it("records a prepared generation's own inputs only, so removing another dataset keeps it (#1023)", async () => {
    const { connectionId, costsId, ordersId } = await setup("Own inputs", [
      "a",
      "b",
    ]);
    const prep = await call("POST", "/data/preparations", owner, {
      name: "Order rows",
      graph: {
        version: 1,
        nodes: [{ id: "raw", type: "source", datasetId: ordersId }],
        outputs: ["raw"],
      },
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const preparationId = preparationResponseSchema.parse(prep.json())
      .preparation.id;
    expect(
      (
        await call(
          "POST",
          `/data/preparations/${preparationId}/publish`,
          owner,
          {
            version: 1,
          },
        )
      ).statusCode,
    ).toBe(200);
    const prepared = `prepared:${preparationId}:raw`;
    // The model loads costs before the orders-only preparation.
    const model = await call("POST", "/data/models", owner, {
      name: "Costs with orders",
      definition: {
        version: 1,
        datasets: [costsId, prepared],
        relationships: [
          {
            id: "order",
            from: { datasetId: costsId, fieldId: "id" },
            to: { datasetId: prepared, fieldId: "id" },
            cardinality: "many_to_one",
          },
        ],
        dimensions: [
          { id: "id", name: "ID", datasetId: costsId, fieldId: "id" },
          {
            id: "order",
            name: "Order",
            datasetId: prepared,
            fieldId: "amount",
          },
        ],
        measures: [
          {
            id: "amount",
            name: "Amount",
            kind: "aggregate",
            datasetId: costsId,
            aggregate: {
              id: "amount",
              name: "Amount",
              op: "sum",
              fieldId: "amount",
            },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const modelId = modelResponseSchema.parse(model.json()).model.id;
    expect(
      (
        await call("POST", `/data/models/${modelId}/publish`, owner, {
          version: 1,
        })
      ).statusCode,
    ).toBe(200);
    // Built by this query, whose loader read costs first.
    await admin`delete from data_prepared_generations
      where preparation_id = ${preparationId}`;
    const queried = await call("POST", `/data/models/${modelId}/query`, owner, {
      measureIds: ["amount"],
      groupBy: ["id", "order"],
    });
    expect(queried.statusCode, queried.body).toBe(200);
    const cached = () => admin<
      { id: string; generations: Record<string, string> }[]
    >`
      select id, generations from data_prepared_generations
      where preparation_id = ${preparationId}`;
    const [entry] = await cached();
    expect(Object.keys(entry!.generations)).toEqual([ordersId]);
    await admin`update connections set disabled_datasets = '{costs}'
      where id = ${connectionId}`;
    const removed = await call(
      "POST",
      `/connections/${connectionId}/datasets/remove-data`,
      owner,
      { key: "costs" },
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect((await cached()).map((row) => row.id)).toEqual([entry!.id]);
  });

  it("removes data while a sync page holds the connection's key share, without a deadlock (#1023)", async () => {
    const { connectionId } = await setup("Key share", ["a"]);
    await admin`update connections set disabled_datasets = '{costs}'
      where id = ${connectionId}`;
    // A sync page: its observations' foreign key holds the connection's
    // KEY SHARE, then it waits for the ingestion lock removal holds.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const lockedRow = new Promise<void>((resolve) => (locked = resolve));
    const page = admin.begin(async (sql) => {
      await sql`select id from connections where id = ${connectionId}
        for key share`;
      locked();
      await held;
      await sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}::uuid::text, 440))`;
    });
    await lockedRow;
    const removal = call(
      "POST",
      `/connections/${connectionId}/datasets/remove-data`,
      owner,
      { key: "costs" },
    );
    // The removal does not wait for the page's key share.
    const outcome = await Promise.race([
      removal.then((response) => response.statusCode),
      new Promise<string>((resolve) =>
        setTimeout(() => resolve("waiting"), 2000),
      ),
    ]);
    release();
    await page;
    expect(outcome).toBe(200);
  });

  it("applies two single-dataset changes made at once, neither undoing the other (#1023)", async () => {
    const created = await call("POST", "/connections", owner, {
      connectorId: CONNECTOR,
      name: "Two tabs",
      config: {},
    });
    const connectionId = connectionResponseSchema.parse(created.json())
      .connection.id;
    const url = `/connections/${connectionId}/datasets`;
    const toggle = (key: string, enabled: boolean) =>
      call("PATCH", url, owner, { key, enabled });
    const responses = await Promise.all([
      toggle("costs", false),
      toggle("refunds", false),
    ]);
    for (const response of responses)
      expect(response.statusCode, response.body).toBe(200);
    const off = () =>
      call("GET", url, owner).then((response) =>
        connectionDatasetsResponseSchema
          .parse(response.json())
          .datasets.filter((d) => !d.enabled)
          .map((d) => d.key),
      );
    expect(await off()).toEqual(["costs", "refunds"]);
    // On again at once: both on.
    await Promise.all([toggle("costs", true), toggle("refunds", true)]);
    expect(await off()).toEqual([]);
    // A key the connector does not declare, either way.
    for (const enabled of [true, false]) {
      const unknown = await toggle("nope", enabled);
      expect(unknown.statusCode, unknown.body).toBe(400);
      expect(unknown.json()).toEqual({ error: "connection_dataset_unknown" });
    }
    // A required dataset stays required.
    const required = await toggle("orders", false);
    expect(required.statusCode).toBe(400);
    expect(required.json()).toEqual({ error: "connection_dataset_required" });
    expect(
      (await call("PATCH", url, viewer, { key: "costs", enabled: false }))
        .statusCode,
    ).toBe(403);
  });

  it("declines immutable pages over a dataset turned off before its first rows (#1023)", async () => {
    // Orders has rows; costs, turned off, has a schema and no generation.
    const { connectionId, costsId, ordersId } = await setup(
      "Empty pages",
      ["a"],
      false,
    );
    await withWorkspace(db, { workspaceId }, (tx) =>
      ingestDatasetPage(tx, {
        workspaceId,
        connectionId,
        definition: orders,
        page: {
          datasetKey: "orders",
          schemaVersion: 1,
          refreshKey: "r-orders-full",
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: ["a", "b", "c"].map((id, index) => ({
            values: { id, amount: index + 1 },
          })),
        },
        now: new Date(),
      }),
    );
    await admin`update connections set disabled_datasets = '{costs}'
      where id = ${connectionId}`;
    const model = await call("POST", "/data/models", owner, {
      name: "Empty pages joined",
      definition: {
        version: 1,
        datasets: [ordersId, costsId],
        relationships: [
          {
            id: "cost",
            from: { datasetId: ordersId, fieldId: "id" },
            to: { datasetId: costsId, fieldId: "id" },
            cardinality: "many_to_one",
          },
        ],
        dimensions: [
          { id: "id", name: "ID", datasetId: ordersId, fieldId: "id" },
          { id: "cost", name: "Cost", datasetId: costsId, fieldId: "amount" },
        ],
        measures: [
          {
            id: "amount",
            name: "Amount",
            kind: "aggregate",
            datasetId: ordersId,
            aggregate: {
              id: "amount",
              name: "Amount",
              op: "sum",
              fieldId: "amount",
            },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const modelId = modelResponseSchema.parse(model.json()).model.id;
    const published = await call(
      "POST",
      `/data/models/${modelId}/publish`,
      owner,
      { version: 1 },
    );
    expect(published.statusCode, published.body).toBe(200);
    const response = await call(
      "POST",
      `/data/models/${modelId}/query`,
      owner,
      {
        measureIds: ["amount"],
        groupBy: ["id", "cost"],
        limit: 1,
        pinPages: true,
      },
    );
    expect(response.statusCode, response.body).toBe(200);
    const first = modelQueryResponseSchema.parse(response.json());
    expect(first.totalRows).toBe(3);
    expect(first.warnings).toContain(SOURCE_NOT_SYNCED_WARNING);
    // No page token pins "costs empty": a later page could read rows the
    // dataset gets once it is turned on again.
    expect(first.nextPageToken).toBeUndefined();
    expect(first.warnings).toContain("immutable_pagination_unavailable");
    // Nor is a last valid result stored without it (#1023).
    const plain = await call("POST", `/data/models/${modelId}/query`, owner, {
      measureIds: ["amount"],
      groupBy: ["id", "cost"],
    });
    expect(plain.statusCode, plain.body).toBe(200);
    const [snapshots] = await admin<{ count: number }[]>`
      select count(*)::int as count from data_model_query_snapshots s
      join data_model_releases r on r.id = s.release_id
      where r.model_id = ${modelId}`;
    expect(snapshots!.count).toBe(0);
  });

  it("keeps a query's pages on the state they were pinned with", async () => {
    const { connectionId, query } = await setup("Pages", ["a", "b", "c"]);
    await admin`update connections set disabled_datasets = '{costs}'
      where id = ${connectionId}`;
    const first = await query({ groupBy: ["id"], limit: 1, pinPages: true });
    expect(first.warnings).toContain(SOURCE_NOT_SYNCED_WARNING);
    expect(first.nextPageToken).toBeDefined();
    // Turned on again: the pinned pages still describe the snapshot.
    await admin`update connections set disabled_datasets = '{}'
      where id = ${connectionId}`;
    const second = await query({
      groupBy: ["id"],
      limit: 1,
      pageToken: first.nextPageToken,
    });
    expect(second.warnings).toContain(SOURCE_NOT_SYNCED_WARNING);
    const fresh = await query({ groupBy: ["id"], limit: 1, pinPages: true });
    expect(fresh.warnings).not.toContain(SOURCE_NOT_SYNCED_WARNING);
  });
});

describe("impact through a pinned preparation version (#964 review)", () => {
  it("lists a model whose release pins a version that read the dataset", async () => {
    const created = await call("POST", "/connections", owner, {
      connectorId: CONNECTOR,
      name: "Pinned",
      config: {},
    });
    const connectionId = connectionResponseSchema.parse(created.json())
      .connection.id;
    for (const definition of [costs, orders])
      await withWorkspace(db, { workspaceId }, (tx) =>
        ingestDatasetPage(tx, {
          workspaceId,
          connectionId,
          definition,
          page: {
            datasetKey: definition.key,
            schemaVersion: 1,
            refreshKey: `r-${definition.key}`,
            pageKey: "p1",
            previousPageKey: null,
            complete: true,
            records: [{ values: { id: "a", amount: 1 } }],
          },
          now: new Date(),
        }),
      );
    const ids = Object.fromEntries(
      (
        await admin<{ id: string; key: string }[]>`
          select id, key from data_datasets where connection_id = ${connectionId}`
      ).map((row) => [row.key, row.id]),
    );
    const graph = (datasetId: string) => ({
      version: 1,
      nodes: [{ id: "raw", type: "source", datasetId }],
      outputs: ["raw"],
    });
    // Version 1 reads costs and is pinned by the model's release.
    const prep = await call("POST", "/data/preparations", owner, {
      name: "Pinned rows",
      graph: graph(ids.costs!),
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const preparationId = preparationResponseSchema.parse(prep.json())
      .preparation.id;
    const publish = (version: number) =>
      call("POST", `/data/preparations/${preparationId}/publish`, owner, {
        version,
      });
    expect((await publish(1)).statusCode).toBe(200);
    const source = `prepared:${preparationId}:raw`;
    const model = await call("POST", "/data/models", owner, {
      name: "Pinned model",
      definition: {
        version: 1,
        datasets: [source],
        relationships: [],
        dimensions: [
          { id: "id", name: "ID", datasetId: source, fieldId: "id" },
        ],
        measures: [
          {
            id: "amount",
            name: "Amount",
            kind: "aggregate",
            datasetId: source,
            aggregate: {
              id: "amount",
              name: "Amount",
              op: "sum",
              fieldId: "amount",
            },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const modelId = modelResponseSchema.parse(model.json()).model.id;
    expect(
      (
        await call("POST", `/data/models/${modelId}/publish`, owner, {
          version: 1,
        })
      ).statusCode,
    ).toBe(200);
    // Version 2 reads orders; the model's release still pins version 1.
    const saved = await call(
      "PUT",
      `/data/preparations/${preparationId}`,
      owner,
      { name: "Pinned rows", version: 1, graph: graph(ids.orders!) },
    );
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await publish(2)).statusCode).toBe(200);
    const impact = connectionDatasetImpactResponseSchema.parse(
      (
        await call(
          "GET",
          `/connections/${connectionId}/datasets/impact?key=costs`,
          owner,
        )
      ).json(),
    );
    expect(impact.models.map((m) => m.id)).toContain(modelId);
  });
});
