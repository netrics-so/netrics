import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo, LookupFunction } from "node:net";

import { ConnectorRegistry } from "@netrics/connector-runtime";
import type { Connector, ConnectorRuntime } from "@netrics/connector-sdk";
import { createGooglePlayConnector } from "@netrics/connectors";
import {
  createDatabase,
  createRawSqlClient,
  createWorkspace,
  enqueueJob,
  listResourceIcons,
  schema,
  withWorkspace,
  type Database,
  type Sql,
} from "@netrics/database";
import {
  IMAGE_QUOTA_DEFAULT_BYTES,
  IMAGE_QUOTA_DEFAULT_COUNT,
} from "@netrics/contracts";
import { DEFAULT_DATA_POLICY } from "@netrics/domain";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ALPHA,
  BETA,
  fakePlay,
  fixtureBytes,
  TEST_BUCKET,
  TEST_NOW,
} from "../../../../packages/connectors/src/google-play/test-helpers.js";
import {
  STORAGE_SCOPE,
  REPORTING_SCOPE,
} from "../../../../packages/connectors/src/google-play/api.js";
import { createCredentialKeyring } from "../credentials.js";
import { fetchAndStoreIcons } from "../images/resource-icons.js";
import { createDataService, type DataActor } from "../data/service.js";
import { createConnectionService } from "../connections/service.js";
import { createJobHandlers } from "../jobs/handlers.js";
import { OAuthProviders } from "../oauth/config.js";
import {
  capturingLogger,
  seedOAuthConnection,
  startTestOAuthProvider,
  TEST_CLIENT_ID,
  TEST_CLIENT_SECRET,
  TEST_PROVIDER_EGRESS,
  type TestOAuthProvider,
} from "../oauth/test-provider.js";
import { createOAuthTokenService } from "../oauth/tokens.js";
import { Secret } from "../secret.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "../test-db.js";
import { createWorker, type WorkerHandle } from "../worker.js";
import { syncCatalog } from "./catalog.js";

vi.setConfig({ testTimeout: 30_000 });
const KEYRING = createCredentialKeyring(randomBytes(32).toString("base64"));
const scopes = [STORAGE_SCOPE, REPORTING_SCOPE];
let provider: TestOAuthProvider,
  api: Server,
  fake: ReturnType<typeof fakePlay>,
  worker: WorkerHandle;
let appDb: Database, schedulerDb: Database, schedulerRaw: Sql;
let actor: DataActor,
  foreign: DataActor,
  connectionId: string,
  installsId: string,
  earningsId: string,
  earningModelId: string,
  ratingsId: string,
  ratingModelId: string;
let clockMs = TEST_NOW;
let connector: Connector, lookup: LookupFunction;
let service: ReturnType<typeof createDataService>;
let connections: ReturnType<typeof createConnectionService>;
const logs: string[] = [],
  credentialFields: string[][] = [];
const ACCOUNT_SUB = "google-play-engine-account";

async function runJob(kind: "connection.sync" | "connection.backfill") {
  const id = await withWorkspace(
    appDb,
    { workspaceId: actor.workspaceId },
    (tx) =>
      enqueueJob(tx, {
        kind,
        workspaceId: actor.workspaceId,
        connectionId,
        maxAttempts: 1,
      }),
  );
  const until = Date.now() + 25_000;
  for (;;) {
    const [row] =
      await schedulerRaw`select status, attempts, last_error from jobs where id=${id}`;
    if (row && ["succeeded", "failed", "dead"].includes(row.status as string))
      return row;
    if (Date.now() > until)
      throw new Error("Google Play fixture job timed out");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
beforeAll(async () => {
  provider = await startTestOAuthProvider();
  fake = fakePlay({
    acceptToken: async (token) =>
      (
        await provider.handle(
          "GET",
          "/api/resource",
          new URLSearchParams(),
          `Bearer ${token}`,
        )
      ).status === 200,
  });
  api = createServer((request, response) => {
    const hostname = (request.headers.host ?? "").split(":")[0]!;
    fake
      .fetch(`https://${hostname}${request.url ?? "/"}`, {
        method: "GET",
        headers:
          typeof request.headers.authorization === "string"
            ? { authorization: request.headers.authorization }
            : {},
      })
      .then((answer) => {
        response.writeHead(answer.status, answer.headers);
        response.end(answer.bytes());
      })
      .catch(() => {
        response.writeHead(500);
        response.end();
      });
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  const port = (api.address() as AddressInfo).port;
  const original = createGooglePlayConnector({ now: () => clockMs });
  const rewrite = (runtime: ConnectorRuntime): ConnectorRuntime => ({
    ...runtime,
    fetch: (raw, init) => {
      const url = new URL(raw);
      url.protocol = "http:";
      url.port = String(port);
      return runtime.fetch(url.toString(), init);
    },
  });
  const record = (context: Parameters<Connector["sync"]>[0]) =>
    credentialFields.push(Object.keys(context.credentials).sort());
  connector = {
    manifest: original.manifest,
    check: (context, runtime) => {
      record(context);
      return original.check(context, rewrite(runtime));
    },
    discover: (context, runtime) =>
      original.discover(context, rewrite(runtime)),
    sync: (context, request, runtime) => {
      record(context);
      return original.sync(context, request, rewrite(runtime));
    },
    resourceIcons: (context, request, runtime) =>
      original.resourceIcons!(context, request, rewrite(runtime)),
  };
  const registry = new ConnectorRegistry();
  registry.register(connector);
  const db = await createTestDatabase();
  appDb = createDatabase(db.appUrl);
  const schedulerUrl = new URL(db.adminUrl);
  schedulerUrl.username = "netrics_scheduler";
  schedulerUrl.password = "netrics_scheduler";
  schedulerDb = createDatabase(schedulerUrl.toString());
  schedulerRaw = createRawSqlClient(schedulerUrl.toString(), { max: 2 });
  const owner = createDatabase(db.adminUrl, { max: 1 });
  await syncCatalog(owner, registry);
  await owner.$client.end({ timeout: 5 });
  const users = await appDb
    .insert(schema.users)
    .values([
      { email: "play-owner@example.test", displayName: "Play owner" },
      { email: "play-other@example.test", displayName: "Other" },
    ])
    .returning({ id: schema.users.id });
  actor = {
    workspaceId: await createWorkspace(appDb, {
      name: "Google Play",
      ownerUserId: users[0]!.id,
    }),
    callerId: users[0]!.id,
  };
  foreign = {
    workspaceId: await createWorkspace(appDb, {
      name: "Other",
      ownerUserId: users[1]!.id,
    }),
    callerId: users[1]!.id,
  };
  const refresh = provider.grant({ sub: ACCOUNT_SUB, scopes });
  connectionId = await seedOAuthConnection(appDb, KEYRING, {
    workspaceId: actor.workspaceId,
    connectorId: "google-play",
    provider: "google",
    refreshToken: refresh,
    sub: ACCOUNT_SUB,
    grantedScopes: scopes,
  });
  await withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
    tx
      .update(schema.connections)
      .set({
        config: {
          reportBucket: TEST_BUCKET,
          ratingStorefront: "DE",
          ratingLanguage: "de",
          resourceSelection: [ALPHA, BETA],
        },
        setupPending: false,
      })
      .where(eq(schema.connections.id, connectionId)),
  );
  const google = { ...provider.definition, id: "google", name: "Google" };
  const providers = new OAuthProviders(
    [
      {
        definition: google,
        clientId: TEST_CLIENT_ID,
        clientSecret: new Secret(TEST_CLIENT_SECRET),
        redirectUri: "http://localhost:3000/oauth/google/callback",
      },
    ],
    new Map([["google", google]]),
  );
  const logger = capturingLogger(logs);
  lookup = (_hostname, _options, callback) =>
    callback(null, [{ address: "127.0.0.1", family: 4 }]);
  const oauthTokens = createOAuthTokenService({
    db: appDb,
    credentialKeyring: KEYRING,
    providers,
    logger,
    egress: TEST_PROVIDER_EGRESS,
  });
  connections = createConnectionService({
    db: appDb,
    registry,
    credentialKeyring: KEYRING,
    oauthProviders: providers,
    oauthTokens,
    executeOptions: { egress: { ...TEST_PROVIDER_EGRESS, lookup } },
  });
  worker = createWorker({
    appDb,
    schedulerDb,
    handlers: createJobHandlers({
      registry,
      credentialKeyring: KEYRING,
      dataPolicy: { ...DEFAULT_DATA_POLICY, syncPagesPerRun: 2 },
      now: () => new Date(clockMs),
      oauthTokens,
      executeOptions: { egress: { ...TEST_PROVIDER_EGRESS, lookup } },
    }),
    pollMs: 25,
    heartbeatMs: 50,
    logger,
  });
  await worker.start();
  service = createDataService(appDb, () => new Date(clockMs));
}, TEST_DATABASE_SETUP_TIMEOUT_MS);
afterAll(async () => {
  await worker?.stop();
  await schedulerRaw?.end({ timeout: 5 });
  await schedulerDb?.$client.end({ timeout: 5 });
  await appDb?.$client.end({ timeout: 5 });
  await provider?.close();
  if (api) {
    api.closeAllConnections();
    await new Promise<void>((resolve) => api.close(() => resolve()));
  }
});

describe("Google Play through OAuth, worker, datasets and models", () => {
  it("imports several apps across cooperative worker turns with only short-lived connector credentials", async () => {
    expect(await runJob("connection.backfill")).toMatchObject({
      status: "succeeded",
      attempts: 0,
    });
    const { sources } = await service.listSources(actor);
    // The fixture account has no rating reports: its rating rows are
    // received and empty after the full sync, not pending (#666).
    expect(sources.filter((source) => source.kind === "source")).toHaveLength(
      5,
    );
    expect(
      sources.find(
        (source) => source.name === "Google Play rating report rows",
      ),
    ).toMatchObject({ rowCount: 0 });
    expect(sources.some((source) => source.kind === "resources")).toBe(true);
    installsId = sources.find(
      (source) => source.name === "Google Play install report rows",
    )!.id;
    earningsId = sources.find(
      (source) => source.name === "Google Play earnings report rows",
    )!.id;
    expect(sources.find((source) => source.id === installsId)).toMatchObject({
      rowCount: 4,
      aggregated: false,
      expiresAt: null,
    });
    // Earnings carry personal provider columns: a new connection keeps
    // them for the 90-day preset (#492), installs follow the connector.
    expect(sources.find((source) => source.id === earningsId)).toMatchObject({
      rowCount: 8,
      expiresAt: "2027-02-03T12:00:00.000Z",
    });
    expect(
      credentialFields.every(
        (keys) => JSON.stringify(keys) === '["accessToken"]',
      ),
    ).toBe(true);
    const installation = await service.saveModel(actor, {
      name: "Play installs",
      definition: {
        version: 1,
        datasets: [installsId],
        relationships: [],
        dimensions: [
          { id: "app", name: "App", datasetId: installsId, fieldId: "app_id" },
        ],
        measures: [
          {
            id: "downloads",
            name: "Daily user installs",
            kind: "aggregate",
            datasetId: installsId,
            aggregate: {
              id: "downloads",
              name: "Installs",
              op: "sum",
              fieldId: "daily_user_installs",
            },
          },
        ],
      },
    });
    await service.publishModel(actor, installation.model.id, 1);
    const queried = await service.query(actor, installation.model.id, {
      measureIds: ["downloads"],
      groupBy: ["app"],
    });
    expect(queried.rows).toEqual([
      expect.objectContaining({
        dimensions: { app: ALPHA },
        measures: {
          downloads: expect.objectContaining({
            value: "10",
            status: "partial",
          }),
        },
      }),
      expect.objectContaining({
        dimensions: { app: BETA },
        measures: {
          downloads: expect.objectContaining({ value: "4", status: "ok" }),
        },
      }),
    ]);
    const earning = await service.saveModel(actor, {
      name: "Play proceeds",
      definition: {
        version: 1,
        datasets: [earningsId],
        relationships: [],
        dimensions: [
          { id: "app", name: "App", datasetId: earningsId, fieldId: "app_id" },
          {
            id: "currency",
            name: "Currency",
            datasetId: earningsId,
            fieldId: "currency",
          },
        ],
        measures: [
          {
            id: "proceeds",
            name: "Net reported earnings",
            kind: "aggregate",
            datasetId: earningsId,
            aggregate: {
              id: "proceeds",
              name: "Proceeds",
              op: "sum",
              fieldId: "merchant_amount",
            },
          },
        ],
      },
    });
    earningModelId = earning.model.id;
    await service.publishModel(actor, earningModelId, 1);
    const revenue = await service.query(actor, earningModelId, {
      measureIds: ["proceeds"],
      groupBy: ["app", "currency"],
    });
    expect(
      revenue.rows.map((row) => [
        row.dimensions.app,
        row.dimensions.currency,
        row.measures.proceeds?.value,
      ]),
    ).toEqual([
      [ALPHA, "USD", "5.75"],
      [BETA, "EUR", "70"],
    ]);
    await expect(
      service.query(actor, earningModelId, {
        measureIds: ["proceeds"],
        groupBy: [],
      }),
    ).rejects.toThrow();
    expect((await service.listSources(foreign)).sources).toHaveLength(0);
    await expect(service.preview(foreign, earningsId)).rejects.toThrow(
      "data_source_not_found",
    );
    await expect(
      service.query(foreign, earningModelId, {
        measureIds: ["proceeds"],
        groupBy: [],
      }),
    ).rejects.toThrow("data_model_not_found");
  });
  it("refreshes a refused access token once and removes withdrawn adjustment rows without double-counting", async () => {
    const before = await service.query(actor, earningModelId, {
      measureIds: ["proceeds"],
      groupBy: ["app", "currency"],
    });
    fake.objects.delete("earnings/earnings_202610_adjustment.zip");
    const csv = Buffer.from(fixtureBytes("installs-alpha.csv"))
      .toString("utf16le")
      .replace(",10,12,", ",12,14,");
    fake.put(
      `stats/installs/installs_${ALPHA}_202610_country.csv`,
      new Uint8Array(Buffer.from(csv, "utf16le")),
      "2",
    );
    clockMs += 60_000;
    const refreshes = provider.refreshRequests;
    provider.rejectNextApiCalls = 1;
    expect(await runJob("connection.sync")).toMatchObject({
      status: "succeeded",
      attempts: 0,
    });
    expect(provider.refreshRequests - refreshes).toBe(1);
    const after = await service.query(actor, earningModelId, {
      measureIds: ["proceeds"],
      groupBy: ["app", "currency"],
    });
    expect(after.rows[0]?.measures.proceeds).toMatchObject({
      value: "5.5",
      currency: "USD",
    });
    expect(after.provenance).not.toEqual(before.provenance);
    const preview = await service.preview(actor, installsId);
    expect(preview.rows.filter((row) => row.app_id === ALPHA)).toHaveLength(3);
    expect(preview.rows.some((row) => row.daily_user_installs === "12")).toBe(
      true,
    );
    expect(
      (await service.listSources(actor)).sources.find(
        (source) => source.id === earningsId,
      )?.rowCount,
    ).toBe(7);
  });
  it("an empty app selection pauses collection: the run succeeds without reading reports or listings", async () => {
    const setSelection = (selection: string[]) =>
      withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
        tx
          .update(schema.connections)
          .set({
            config: {
              reportBucket: TEST_BUCKET,
              ratingStorefront: "DE",
              ratingLanguage: "de",
              resourceSelection: selection,
            },
          })
          .where(eq(schema.connections.id, connectionId)),
      );
    await setSelection([]);
    const before = (await service.preview(actor, installsId)).rows;
    const csv = Buffer.from(fixtureBytes("installs-alpha.csv"))
      .toString("utf16le")
      .replace(",10,12,", ",13,15,");
    fake.put(
      `stats/installs/installs_${ALPHA}_202610_country.csv`,
      new Uint8Array(Buffer.from(csv, "utf16le")),
      "3",
    );
    const callsBefore = fake.calls.length;
    clockMs += 60_000;
    try {
      expect(await runJob("connection.sync")).toMatchObject({
        status: "succeeded",
        attempts: 0,
      });
      // The credential check still probes one report per prefix; the
      // collection itself reads no listing and imports no changed report.
      const calls = fake.calls.slice(callsBefore);
      expect(
        calls.filter(({ url }) => url.hostname === "play.google.com"),
      ).toEqual([]);
      expect(
        calls.filter(({ url }) => url.searchParams.get("alt") === "media")
          .length,
      ).toBeLessThanOrEqual(2);
      expect((await service.preview(actor, installsId)).rows).toEqual(before);
      const [state] = await withWorkspace(
        appDb,
        { workspaceId: actor.workspaceId },
        (tx) =>
          tx
            .select()
            .from(schema.connectionState)
            .where(eq(schema.connectionState.connectionId, connectionId)),
      );
      expect(state).toMatchObject({ authState: "ok", consecutiveFailures: 0 });
    } finally {
      await setSelection([ALPHA, BETA]);
    }
  });
  it("an account without rating reports gets a fresh, complete ratings model with snapshots (#666)", async () => {
    const { sources } = await service.listSources(actor);
    ratingsId = sources.find(
      (source) => source.name === "Google Play rating report rows",
    )!.id;
    const saved = await service.saveModel(actor, {
      name: "Play ratings",
      definition: {
        version: 1,
        datasets: [ratingsId],
        relationships: [],
        dimensions: [
          { id: "app", name: "App", datasetId: ratingsId, fieldId: "app_id" },
        ],
        measures: [
          {
            id: "rating",
            name: "Rating",
            kind: "aggregate",
            datasetId: ratingsId,
            aggregate: {
              id: "rating",
              name: "Rating",
              op: "max",
              fieldId: "total_average_rating",
            },
          },
        ],
      },
    });
    ratingModelId = saved.model.id;
    await service.publishModel(actor, ratingModelId, 1);
    const ratings = await service.query(actor, ratingModelId, {
      measureIds: ["rating"],
      groupBy: ["app"],
    });
    expect(ratings.pendingSources ?? []).toEqual([]);
    expect(ratings.warnings).not.toContain("data_source_pending");
    expect(ratings.receivedAt).not.toBeNull();
    expect(ratings.rows).toEqual([]);
    const snapshots = await withWorkspace(
      appDb,
      { workspaceId: actor.workspaceId },
      (tx) =>
        tx
          .select()
          .from(schema.dataModelQuerySnapshots)
          .where(
            eq(schema.dataModelQuerySnapshots.workspaceId, actor.workspaceId),
          ),
    );
    expect(snapshots.length).toBeGreaterThan(0);
    // The next sync checks again: the refresh time follows it.
    clockMs += 60_000;
    expect(await runJob("connection.sync")).toMatchObject({
      status: "succeeded",
    });
    const again = await service.query(actor, ratingModelId, {
      measureIds: ["rating"],
      groupBy: ["app"],
    });
    expect(Date.parse(again.receivedAt!)).toBeGreaterThan(
      Date.parse(ratings.receivedAt!),
    );
  });
  it("keeps stored ratings, installs and earnings when the ratings permission is lost later (#666)", async () => {
    fake.put(
      `stats/ratings/ratings_${ALPHA}_202610_overview.csv`,
      fixtureBytes("ratings-alpha-overview.csv"),
    );
    clockMs += 60_000;
    expect(await runJob("connection.sync")).toMatchObject({
      status: "succeeded",
    });
    const rated = await service.preview(actor, ratingsId);
    expect(rated.rows).toHaveLength(4);
    const counts = async () =>
      Object.fromEntries(
        (await service.listSources(actor)).sources.map((source) => [
          source.id,
          source.rowCount,
        ]),
      );
    const before = await counts();
    fake.privateStatus.set("stats/ratings/", 403);
    try {
      clockMs += 60_000;
      expect(await runJob("connection.sync")).toMatchObject({
        status: "succeeded",
      });
      expect((await service.preview(actor, ratingsId)).rows).toEqual(
        rated.rows,
      );
      const after = await counts();
      for (const id of [ratingsId, installsId, earningsId])
        expect(after[id], id).toBe(before[id]);
      const ratings = await service.query(actor, ratingModelId, {
        measureIds: ["rating"],
        groupBy: ["app"],
      });
      expect(ratings.pendingSources ?? []).toEqual([]);
      expect(ratings.rows).toEqual([
        expect.objectContaining({
          dimensions: { app: ALPHA },
          measures: {
            rating: expect.objectContaining({ value: "4.0714" }),
          },
        }),
      ]);
    } finally {
      fake.privateStatus.delete("stats/ratings/");
    }
  });
  it("sends nothing for reports turned off: not in the check, the sync or discovery (#964)", async () => {
    await withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
      tx
        .update(schema.connections)
        .set({
          disabledDatasets: ["earning_rows", "rating_rows", "store_ratings"],
        })
        .where(eq(schema.connections.id, connectionId)),
    );
    fake.calls.length = 0;
    // A day later: the run also discovers the apps again.
    clockMs += 25 * 60 * 60 * 1000;
    try {
      expect(await runJob("connection.sync")).toMatchObject({
        status: "succeeded",
      });
      const urls = fake.calls.map((call) =>
        decodeURIComponent(call.url.toString()),
      );
      expect(urls.some((url) => url.includes("stats/installs/"))).toBe(true);
      expect(
        urls.filter(
          (url) =>
            url.includes("earnings/") ||
            url.includes("stats/ratings/") ||
            url.includes("play.google.com"),
        ),
      ).toEqual([]);
    } finally {
      await withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
        tx
          .update(schema.connections)
          .set({ disabledDatasets: [] })
          .where(eq(schema.connections.id, connectionId)),
      );
    }
  });
  it("refreshes a stored icon without the store listing once store_ratings is off, with a cold cache (#1023)", async () => {
    const config = {
      reportBucket: TEST_BUCKET,
      ratingStorefront: "DE",
      ratingLanguage: "de",
      resourceSelection: [ALPHA, BETA],
    };
    // The workspace uses ALPHA's icon, stored while the listing was on.
    const stored = await fetchAndStoreIcons({
      db: appDb,
      quota: {
        maxCount: IMAGE_QUOTA_DEFAULT_COUNT,
        maxBytes: IMAGE_QUOTA_DEFAULT_BYTES,
      },
      workspaceId: actor.workspaceId,
      connectionId,
      connector,
      run: (call) =>
        call(
          {
            connectionId,
            config,
            credentials: { accessToken: "synthetic-access-token" },
          },
          { egress: { ...TEST_PROVIDER_EGRESS, lookup } },
        ),
      resources: [{ id: ALPHA, name: "Alpha Notes" }],
      actorUserId: actor.callerId,
      now: new Date(clockMs),
    });
    expect(stored.get(ALPHA)).toBeTruthy();
    // Another listing country: no listing of it was read, the cache is cold.
    await withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
      tx
        .update(schema.connections)
        .set({
          disabledDatasets: ["store_ratings"],
          config: { ...config, ratingStorefront: "AT" },
        })
        .where(eq(schema.connections.id, connectionId)),
    );
    fake.calls.length = 0;
    // A day later: the run refreshes the names and the stored icons.
    clockMs += 25 * 60 * 60 * 1000;
    try {
      expect(await runJob("connection.sync")).toMatchObject({
        status: "succeeded",
      });
      const hosts = fake.calls.map((call) => call.url.hostname);
      expect(hosts.length).toBeGreaterThan(0);
      expect(hosts).not.toContain("play.google.com");
      const icons = await withWorkspace(
        appDb,
        { workspaceId: actor.workspaceId },
        (tx) => listResourceIcons(tx, actor.workspaceId, connectionId),
      );
      expect(icons.map((icon) => icon.id)).toEqual([stored.get(ALPHA)!.id]);
    } finally {
      await withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
        tx
          .update(schema.connections)
          .set({ disabledDatasets: [], config })
          .where(eq(schema.connections.id, connectionId)),
      );
    }
  });
  it("checks a changed config without the reports turned off (#964 review)", async () => {
    const config = {
      reportBucket: TEST_BUCKET,
      ratingStorefront: "DE",
      ratingLanguage: "de",
      resourceSelection: [ALPHA, BETA],
    };
    await withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
      tx
        .update(schema.connections)
        .set({ disabledDatasets: ["earning_rows"] })
        .where(eq(schema.connections.id, connectionId)),
    );
    fake.calls.length = 0;
    try {
      const updated = await connections.update(actor, connectionId, {
        config: {
          reportBucket: TEST_BUCKET,
          ratingStorefront: "AT",
          ratingLanguage: "de",
        },
      });
      expect(updated.ok, JSON.stringify(updated)).toBe(true);
      const urls = fake.calls.map((call) =>
        decodeURIComponent(call.url.toString()),
      );
      expect(urls.some((url) => url.includes("stats/installs/"))).toBe(true);
      expect(urls.filter((url) => url.includes("earnings/"))).toEqual([]);
    } finally {
      await withWorkspace(appDb, { workspaceId: actor.workspaceId }, (tx) =>
        tx
          .update(schema.connections)
          .set({ disabledDatasets: [], config })
          .where(eq(schema.connections.id, connectionId)),
      );
    }
  });
  it("pauses revoked authorization without deleting retained history or logging credentials", async () => {
    provider.revokeAccount(ACCOUNT_SUB);
    clockMs += 60_000;
    expect(await runJob("connection.sync")).toMatchObject({ status: "failed" });
    const state = await withWorkspace(
      appDb,
      { workspaceId: actor.workspaceId },
      (tx) =>
        tx
          .select()
          .from(schema.connectionState)
          .where(eq(schema.connectionState.connectionId, connectionId)),
    );
    expect(state[0]?.authState).toBe("needs_reauthorization");
    expect(
      (
        await service.query(actor, earningModelId, {
          measureIds: ["proceeds"],
          groupBy: ["app", "currency"],
        })
      ).rows[0]?.measures.proceeds?.value,
    ).toBe("5.5");
    for (const secret of [TEST_CLIENT_SECRET, ...provider.accessTokens])
      expect(logs.join("\n")).not.toContain(secret);
  });
});
