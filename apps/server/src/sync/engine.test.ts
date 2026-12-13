import { sourceDatasetSchema } from "@netrics/connector-sdk";
import { randomBytes, randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Engine tests wait on a real worker loop claiming jobs.
vi.setConfig({ testTimeout: 20_000 });

import type {
  ConnectionContext,
  Connector,
  ConnectorManifest,
  SyncRequest,
  SyncResult,
} from "@netrics/connector-sdk";
import type { ConnectorRegistry } from "@netrics/connector-runtime";
import pino from "pino";

import { createDefaultRegistry } from "../connectors.js";
import {
  createDatabase,
  createRawSqlClient,
  createWorkspace,
  datasetVersions,
  enqueueJob,
  requestConnectionSync,
  schema,
  SERIALIZATION_RETRY_DEFAULTS,
  withWorkspace,
  type Database,
  type Job,
  type Sql,
} from "@netrics/database";

import { createCredentialKeyring, encryptCredentials } from "../credentials.js";
import {
  createJobHandlers,
  NonRetryableJobError,
  TerminalJobError,
} from "../jobs/handlers.js";
import { DEFAULT_DATA_POLICY, type DataPolicy } from "@netrics/domain";
import { toStateView } from "../connections/present.js";
import { syncCatalog } from "./catalog.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "../test-db.js";
import { createWorker, type WorkerHandle } from "../worker.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const ENCRYPTION_KEY = randomBytes(32).toString("base64");
const KEYRING = createCredentialKeyring(ENCRYPTION_KEY);

function testManifest(id: string, metricKey: string): ConnectorManifest {
  return {
    id,
    version: "0.1.0",
    sdkVersion: "^0.2.0",
    name: id,
    description: `Test connector ${id}.`,
    authStrategies: [{ strategy: "token" }],
    configSchema: {},
    metrics: [
      {
        key: metricKey,
        name: metricKey,
        description: `Test metric ${metricKey}.`,
        kind: "delta",
        unit: "count",
        granularity: "day",
        dimensions: ["resource"],
        aggregations: ["sum"],
      },
    ],
    minRefreshIntervalSeconds: 300,
    supportsBackfill: true,
    backfillDays: 90,
    outboundDomains: [],
  };
}

/** One series per identity: observations are keyed by metric+dimensions+time. */
function flakyObservation(identity: string) {
  return {
    metricKey: "flaky.hits",
    sourceTimestamp: "2026-09-20T00:00:00.000Z",
    value: 1,
    dimensions: { resource: identity },
  };
}

/** Fails mid-pagination on the first run, then recovers (crash simulation). */
let flakyShouldFail = true;
/** Requests for page 1 (no cursor). */
let flakyFirstPageCalls = 0;
const flakyDataset = sourceDatasetSchema.parse({
  key: "events",
  name: "Events",
  version: 1,
  keyFields: ["id"],
  grain: "one event",
  mode: "upsert",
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
      type: "decimal",
      nullable: false,
      classification: "internal",
    },
  ],
});
const flakyConnector: Connector = {
  manifest: {
    ...testManifest("flaky-pages", "flaky.hits"),
    datasets: [flakyDataset],
  },
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(_context: ConnectionContext, request: SyncRequest) {
    if (!request.cursor) {
      flakyFirstPageCalls += 1;
      return {
        observations: [
          flakyObservation("flaky:p1:a"),
          flakyObservation("flaky:p1:b"),
        ],
        datasetPages: [
          {
            datasetKey: "events",
            schemaVersion: 1,
            refreshKey: "fixture-refresh",
            pageKey: "p1",
            previousPageKey: null,
            complete: false,
            records: [{ values: { id: "one", amount: "10.25" } }],
          },
        ],
        nextCursor: "page-2",
        done: false,
      };
    }
    if (flakyShouldFail) {
      throw new Error("provider exploded mid-stream");
    }
    return {
      observations: [
        flakyObservation("flaky:p2:a"),
        flakyObservation("flaky:p2:b"),
      ],
      datasetPages: [
        {
          datasetKey: "events",
          schemaVersion: 1,
          refreshKey: "fixture-refresh",
          pageKey: "p2",
          previousPageKey: "p1",
          complete: true,
          records: [{ values: { id: "two", amount: "20.00" } }],
        },
      ],
      done: true,
    };
  },
};

/**
 * Emits one dataset page whose record the database refuses (a NUL byte in a
 * string field): a storage failure the engine sees only as the redacted
 * dataset_storage_failed.
 */
let datasetFaultRecord = "a\u0000b";
const datasetFaultConnector: Connector = {
  manifest: {
    ...testManifest("dataset-faults", "dataset-faults.hits"),
    datasets: [flakyDataset],
  },
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync() {
    return {
      observations: [],
      datasetPages: [
        {
          datasetKey: "events",
          schemaVersion: 1,
          refreshKey: randomUUID(),
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: [{ values: { id: datasetFaultRecord, amount: "1.00" } }],
        },
      ],
      done: true,
    };
  },
};

/**
 * Two dataset pages, a checkpointed one and the final one (#604); counts its
 * provider calls, which a retried ingestion transaction must not repeat.
 */
let conflictSyncCalls = 0;
const conflictConnector: Connector = {
  manifest: {
    ...testManifest("dataset-conflicts", "dataset-conflicts.hits"),
    datasets: [flakyDataset],
  },
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(_context: ConnectionContext, request: SyncRequest) {
    conflictSyncCalls += 1;
    const first = !request.cursor;
    return {
      observations: [],
      datasetPages: [
        {
          datasetKey: "events",
          schemaVersion: 1,
          refreshKey: "conflict-refresh",
          pageKey: first ? "p1" : "p2",
          previousPageKey: first ? null : "p1",
          complete: !first,
          records: [{ values: { id: first ? "one" : "two", amount: "1.00" } }],
        },
      ],
      ...(first ? { nextCursor: "page-2", done: false } : { done: true }),
    };
  },
};

/**
 * Records, from inside each provider call, how many netrics_app sessions sit
 * idle in a transaction. The engine must not hold one open across connector
 * I/O (#34).
 */
const idleInTransactionDuringSync: number[] = [];
let activityProbe: Sql | null = null;
const probeConnector: Connector = {
  manifest: testManifest("probe", "probe.hits"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(_context: ConnectionContext, request: SyncRequest) {
    const [row] = await activityProbe!<{ count: number }[]>`
      select count(*)::int as count from pg_stat_activity
      where usename = 'netrics_app' and state like 'idle in transaction%'
        and datname = current_database()
    `;
    idleInTransactionDuringSync.push(row!.count);
    return request.cursor
      ? { observations: [], done: true }
      : { observations: [], nextCursor: "page-2", done: false };
  },
};

/** Names its resources (#194); counts discovers, may fail them. */
let namingDiscovers = 0;
let namingName = "Wurfel";
let namingFails = false;
let namingSyncFails = false;
const namingConnector: Connector = {
  manifest: testManifest("naming", "naming.downloads"),
  async check() {
    return { ok: true };
  },
  async discover() {
    namingDiscovers += 1;
    if (namingFails) {
      throw new Error("provider cannot list apps right now");
    }
    return [
      { id: "app-1", name: namingName, kind: "app" },
      { id: "app-2", name: "Dicey", kind: "app" },
    ];
  },
  async sync() {
    if (namingSyncFails) {
      throw new Error("provider cannot answer right now");
    }
    return {
      observations: [
        {
          metricKey: "naming.downloads",
          sourceTimestamp: "2026-09-20T00:00:00.000Z",
          value: 1,
          dimensions: { resource: "app-1" },
        },
      ],
      done: true,
    };
  },
};

/**
 * Learns its resource's name while it syncs, like Google Play without
 * the Reporting API (package IDs first, the listing's name from the sync),
 * and declares that the host may list its resources before a first run.
 */
let learnedName: string | null = null;
let learningDiscovers = 0;
let learningSyncFails = false;
const learningConnector: Connector = {
  manifest: {
    ...testManifest("learning", "learning.installs"),
    discoversBeforeFirstSync: true,
  },
  async check() {
    return { ok: true };
  },
  async discover() {
    learningDiscovers += 1;
    return [
      {
        id: "com.example.app",
        name: learnedName ?? "com.example.app",
        kind: "app",
      },
    ];
  },
  async sync() {
    if (learningSyncFails) {
      throw new Error("provider cannot answer right now");
    }
    learnedName = "Example App";
    return {
      observations: [
        {
          metricKey: "learning.installs",
          sourceTimestamp: "2026-09-20T00:00:00.000Z",
          value: 1,
          dimensions: { resource: "com.example.app" },
        },
      ],
      done: true,
    };
  },
};

/** Reports one daily value that the "provider" may later correct. */
let revisingValue = 10;
const revisingConnector: Connector = {
  manifest: testManifest("revising", "revising.orders"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync() {
    return {
      observations: [
        {
          metricKey: "revising.orders",
          sourceTimestamp: "2026-09-26T00:00:00.000Z",
          value: revisingValue,
          dimensions: { resource: "shop" },
        },
      ],
      done: true,
    };
  },
};

/** Emits an observation with a metric key its manifest never declared. */
const brokenConnector: Connector = {
  manifest: testManifest("broken", "broken.ok"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync() {
    return {
      observations: [
        {
          metricKey: "broken.undeclared",
          sourceTimestamp: "2026-09-20T00:00:00.000Z",
          value: 1,
          dimensions: { resource: "r1" },
        },
      ],
      done: true,
    };
  },
};

/** Throws an error quoting its own credential value. */
const leakyConnector: Connector = {
  manifest: testManifest("leaky", "leaky.hits"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(context: ConnectionContext) {
    throw new Error(`provider rejected token ${context.credentials.token}`);
  },
};

/** Explains a parked item through runtime.log (SDK 0.2.14, #638). */
/** A connector without backfills (#874 review): it only reads "now". */
const liveOnlyRequests: SyncRequest[] = [];
const liveOnlyConnector: Connector = {
  manifest: (({ backfillDays: _days, ...manifest }) => ({
    ...manifest,
    supportsBackfill: false,
  }))(testManifest("live-only", "live.hits")),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(_context: ConnectionContext, request: SyncRequest) {
    liveOnlyRequests.push(request);
    return {
      observations: [
        {
          metricKey: "live.hits",
          sourceTimestamp: "2024-01-01T00:00:00.000Z",
          value: 1,
          dimensions: { resource: "r" },
        },
      ],
      done: true,
    };
  },
};

const loggingConnector: Connector = {
  manifest: testManifest("logging", "logging.hits"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(context: ConnectionContext, _request, runtime) {
    runtime.log?.info(`report parked; sent ${context.credentials.token}`, {
      day: "2024-01-01",
      token: String(context.credentials.token),
    });
    return { observations: [], done: true };
  },
};

/**
 * Returns `opaqueNext` on a done result and records every request (#758):
 * what the host hands back as cursor and window.
 */
/** Its credential check is refused with a reason code (#795). */
const refusedCheckConnector: Connector = {
  manifest: testManifest("refused-check", "refused.hits"),
  async check() {
    return {
      ok: false,
      message: "The key was revoked. Enter a new key.",
      code: "refused_check.key_revoked",
    };
  },
  async discover() {
    return [];
  },
  async sync() {
    return { observations: [], done: true };
  },
};

let opaqueRequests: SyncRequest[] = [];
let opaqueNext: Pick<SyncResult, "nextCursor" | "nextFrom"> = {};
const opaqueCursorConnector: Connector = {
  manifest: testManifest("opaque-cursor", "opaque.hits"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(_context: ConnectionContext, request: SyncRequest) {
    opaqueRequests.push(request);
    return { observations: [], ...opaqueNext, done: true };
  },
};

/**
 * A paged provider shaped like Search Console (#145): one page per week of
 * the window, the cursor is the first day of the next page, and every page
 * holds `resources` observations per day. `onPage` runs before a page is
 * produced and may probe the database, throw, or never return.
 */
interface PagerControl {
  resources: number;
  requests: SyncRequest[];
  onPage?: (request: SyncRequest) => Promise<void> | void;
}

function pagerConnector(
  id: string,
  backfillDays: number,
  control: () => PagerControl,
): Connector {
  return {
    manifest: { ...testManifest(id, `${id}.hits`), backfillDays },
    async check() {
      return { ok: true };
    },
    async discover() {
      return [];
    },
    async sync(_context: ConnectionContext, request: SyncRequest) {
      const pager = control();
      pager.requests.push(request);
      const toMs = Date.parse(request.to);
      const startMs = dayStartUtc(Date.parse(request.cursor ?? request.from));
      const endMs = Math.min(startMs + 7 * DAY_MS, toMs);
      await pager.onPage?.(request);
      const observations = [];
      for (let day = startMs; day < endMs; day += DAY_MS) {
        for (let resource = 0; resource < pager.resources; resource += 1) {
          observations.push({
            metricKey: `${id}.hits`,
            sourceTimestamp: new Date(day).toISOString(),
            value: (day / DAY_MS + resource) % 97,
            dimensions: { resource: `r${resource}` },
          });
        }
      }
      return {
        observations,
        nextCursor: new Date(endMs).toISOString(),
        done: endMs >= toMs,
      };
    },
  };
}

let largePager: PagerControl = { resources: 0, requests: [] };
const largePagerConnector = pagerConnector(
  "pager-large",
  490,
  () => largePager,
);
let resumePager: PagerControl = { resources: 0, requests: [] };
let freshPager: PagerControl = { resources: 0, requests: [] };
const freshPagerConnector = pagerConnector("pager-fresh", 70, () => freshPager);
const resumePagerConnector = pagerConnector(
  "pager-resume",
  70,
  () => resumePager,
);

/** Never finishes: every page advances an opaque cursor. */
let endlessPages = 0;
let endlessRequests: SyncRequest[] = [];
const endlessConnector: Connector = {
  manifest: testManifest("endless", "endless.hits"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync(context, request) {
    endlessPages += 1;
    endlessRequests.push(request);
    const done =
      typeof context.config.finishAfter === "number" &&
      endlessPages >= context.config.finishAfter;
    return {
      observations: [
        {
          metricKey: "endless.hits",
          sourceTimestamp: "2026-09-20T00:00:00.000Z",
          value: 1,
          dimensions: { resource: `page-${endlessPages}` },
        },
      ],
      nextCursor: done
        ? request.to
        : `page-${String(endlessPages + 1).padStart(4, "0")}`,
      done,
    };
  },
};

/** One page wider than a single INSERT may bind (65,535 parameters). */
const WIDE_PAGE_ROWS = 12_000;
const widePageConnector: Connector = {
  manifest: testManifest("wide-page", "wide.hits"),
  async check() {
    return { ok: true };
  },
  async discover() {
    return [];
  },
  async sync() {
    return {
      observations: Array.from({ length: WIDE_PAGE_ROWS }, (_, index) => ({
        metricKey: "wide.hits",
        sourceTimestamp: "2026-09-20T00:00:00.000Z",
        value: index,
        dimensions: { resource: `r${index}` },
      })),
      done: true,
    };
  },
};

function schedulerUrlOf(testDb: TestDatabase): string {
  const url = new URL(testDb.adminUrl);
  url.username = "netrics_scheduler";
  url.password = "netrics_scheduler";
  return url.toString();
}

async function waitFor(
  check: () => Promise<boolean>,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error("waitFor timed out");
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

let testDb: TestDatabase;
let registry: ConnectorRegistry;
let appDb: Database;
let schedulerDb: Database;
let schedulerRaw: Sql;
let worker: WorkerHandle;
let workspaceA: string;
let workspaceB: string;

async function seedConnection(
  workspaceId: string,
  connectorId: string,
  config: Record<string, unknown> = {},
  credentials?: Record<string, unknown>,
): Promise<string> {
  const connectionId = randomUUID();
  return withWorkspace(appDb, { workspaceId }, async (tx) => {
    const [connection] = await tx
      .insert(schema.connections)
      .values({
        id: connectionId,
        workspaceId,
        connectorId,
        name: `${connectorId} connection`,
        config,
        credentialsEncrypted: credentials
          ? Buffer.from(
              encryptCredentials(JSON.stringify(credentials), KEYRING, {
                workspaceId,
                connectionId,
              }),
              "utf8",
            )
          : null,
      })
      .returning({ id: schema.connections.id });
    await tx.insert(schema.connectionState).values({
      connectionId: connection!.id,
      workspaceId,
      pollIntervalSeconds: 300,
      // As after the connection's first backfill: its incremental runs
      // queue no backfill for datasets (#617; dataset-backfill.test.ts).
      backfilledDatasets: datasetVersions(
        registry.get(connectorId)?.manifest.datasets,
      ),
    });
    return connection!.id;
  });
}

async function enqueue(
  workspaceId: string,
  connectionId: string,
  kind: string,
) {
  return withWorkspace(appDb, { workspaceId }, (tx) =>
    enqueueJob(tx, { kind, workspaceId, connectionId }),
  );
}

async function jobRow(id: string) {
  const rows = await schedulerRaw`
    select status, attempts, last_error, run_at from jobs where id = ${id}
  `;
  return rows[0];
}

async function connectionObservationCount(
  workspaceId: string,
  connectionId: string,
): Promise<number> {
  return withWorkspace(appDb, { workspaceId }, async (tx) => {
    const rows = await tx.execute<{ count: string }>(
      sql`select count(*)::text as count from observations where connection_id = ${connectionId}::uuid`,
    );
    return Number(rows[0]!.count);
  });
}

async function syncRunsFor(workspaceId: string, connectionId: string) {
  return withWorkspace(appDb, { workspaceId }, async (tx) => {
    return tx.execute<Record<string, unknown>>(
      sql`select * from sync_runs where connection_id = ${connectionId}::uuid order by started_at, id`,
    );
  });
}

async function stateFor(workspaceId: string, connectionId: string) {
  return withWorkspace(appDb, { workspaceId }, async (tx) => {
    const rows = await tx
      .select()
      .from(schema.connectionState)
      .where(eq(schema.connectionState.connectionId, connectionId))
      .limit(1);
    return rows[0] ?? null;
  });
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  appDb = createDatabase(testDb.appUrl);
  schedulerDb = createDatabase(schedulerUrlOf(testDb));
  schedulerRaw = createRawSqlClient(schedulerUrlOf(testDb), { max: 2 });

  registry = createDefaultRegistry();
  registry.register(flakyConnector);
  registry.register(learningConnector);
  registry.register(largePagerConnector);
  registry.register(resumePagerConnector);
  registry.register(freshPagerConnector);
  registry.register(endlessConnector);
  registry.register(widePageConnector);
  registry.register(brokenConnector);
  registry.register(leakyConnector);
  registry.register(loggingConnector);
  registry.register(liveOnlyConnector);
  registry.register(opaqueCursorConnector);
  registry.register(refusedCheckConnector);
  registry.register(probeConnector);
  registry.register(revisingConnector);
  registry.register(namingConnector);
  registry.register(datasetFaultConnector);
  registry.register(conflictConnector);
  activityProbe = createRawSqlClient(testDb.adminUrl, { max: 1 });

  // Explicit catalog sync (production does this at process startup).
  // Test-only connectors join the catalog as `migrate` would install them.
  const ownerDb = createDatabase(testDb.adminUrl, { max: 1 });
  await syncCatalog(ownerDb, registry);
  await syncCatalog(ownerDb, registry); // idempotent
  await ownerDb.$client.end({ timeout: 5 });

  const [userA, userB] = await appDb
    .insert(schema.users)
    .values([
      { email: "engine-a@example.com", displayName: "Owner A" },
      { email: "engine-b@example.com", displayName: "Owner B" },
    ])
    .returning({ id: schema.users.id });
  workspaceA = await createWorkspace(appDb, {
    name: "Engine A",
    ownerUserId: userA!.id,
  });
  workspaceB = await createWorkspace(appDb, {
    name: "Engine B",
    ownerUserId: userB!.id,
  });

  worker = createWorker({
    schedulerDb,
    appDb,
    handlers: createJobHandlers({ registry, credentialKeyring: KEYRING }),
    pollMs: 25,
    heartbeatMs: 50,
  });
  await worker.start();
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await worker.stop().catch(() => undefined);
  await schedulerRaw.end({ timeout: 5 }).catch(() => undefined);
  await activityProbe?.end({ timeout: 5 }).catch(() => undefined);
});

describe("catalog sync", () => {
  it("upserts connectors and metric definitions from manifests", async () => {
    const connectors = await appDb.select().from(schema.connectors);
    // custom-api's row comes from migration 0085, not the bundle.
    expect(connectors.map((row) => row.id).sort()).toEqual([
      "app-store-connect",
      "apple-ads",
      "broken",
      "custom-api",
      "dataset-conflicts",
      "dataset-faults",
      "demo",
      "endless",
      "flaky-pages",
      "google-play",
      "google-search-console",
      "hetzner-cloud",
      "http-check",
      "leaky",
      "learning",
      "live-only",
      "logging",
      "naming",
      "opaque-cursor",
      "pager-fresh",
      "pager-large",
      "pager-resume",
      "posthog",
      "probe",
      "railway",
      "refused-check",
      "revising",
      "vercel",
      "wide-page",
    ]);
    const metrics = await appDb.select().from(schema.metricDefinitions);
    const keys = metrics.map((row) => `${row.connectorId}/${row.key}`).sort();
    expect(keys).toContain("demo/demo.visitors");
    expect(keys).toContain("demo/demo.signups");
    expect(keys).toContain("flaky-pages/flaky.hits");
    expect(keys).toContain("vercel/vercel.pageviews");
    expect(keys).toContain(
      "google-search-console/google-search-console.clicks",
    );
    expect(keys).toContain("app-store-connect/app_store_connect.downloads");
    // Idempotent re-sync: exactly one row per (connector, key).
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("sync engine", () => {
  it("stores provider revisions of past values; identical replays write nothing", async () => {
    const connectionId = await seedConnection(workspaceA, "revising");
    const run = async () => {
      const jobId = await enqueue(
        workspaceA,
        connectionId,
        "connection.backfill",
      );
      await waitFor(async () => (await jobRow(jobId))?.status === "succeeded");
    };
    const storedValues = () =>
      withWorkspace(appDb, { workspaceId: workspaceA }, async (tx) =>
        (
          await tx
            .select({ value: schema.observations.value })
            .from(schema.observations)
            .where(eq(schema.observations.connectionId, connectionId))
        ).map((row) => row.value),
      );

    revisingValue = 10;
    await run();
    expect(await storedValues()).toEqual([10]);

    // The provider corrects the day (late orders arrived).
    revisingValue = 14;
    await run();
    expect(await storedValues()).toEqual([14]);

    // Replaying the same data is a no-op.
    await run();
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs.map((r) => r.observations_written)).toEqual([1, 1, 0]);
  });

  it("calls the provider with no database transaction held open", async () => {
    const connectionId = await seedConnection(workspaceA, "probe");
    const jobId = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(jobId))?.status === "succeeded");
    // Two pages were fetched; during neither was a transaction held open.
    expect(idleInTransactionDuringSync).toEqual([0, 0]);
  });

  it("backfills a demo connection: observations, cursor, state, sync_run", async () => {
    const connectionId = await seedConnection(workspaceA, "demo");
    const jobId = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(jobId))?.status === "succeeded");

    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs).toHaveLength(1);
    const run = runs[0]!;
    expect(run.status).toBe("succeeded");
    expect(run.mode).toBe("backfill");
    expect(run.error_class).toBeNull();
    // The cursor stops at the UTC day containing `to`, never ahead of it.
    expect(run.cursor_after).toBe(
      new Date(
        dayStartUtc(new Date(run.requested_to as string).getTime()),
      ).toISOString(),
    );

    // Expected observations: days in [dayStart(from), dayStart(to + 14h)]
    // (the demo reports up to the latest date anywhere, UTC+14) × 3
    // resources × 2 metrics (demo connector determinism).
    const requestedTo = new Date(run.requested_to as string).getTime();
    const from = dayStartUtc(new Date(run.requested_from as string).getTime());
    const to = dayStartUtc(requestedTo + 14 * 60 * 60 * 1000);
    const expectedDays = (to - from) / DAY_MS + 1;
    expect(expectedDays).toBeGreaterThanOrEqual(90);
    const count = await connectionObservationCount(workspaceA, connectionId);
    expect(count).toBe(expectedDays * 3 * 2);
    expect(run.observations_written).toBe(count);

    const state = await stateFor(workspaceA, connectionId);
    expect(state!.cursor).toBe(run.cursor_after);
    expect(state!.authState).toBe("ok");
    expect(state!.consecutiveFailures).toBe(0);
    expect(state!.lastSuccessAt).not.toBeNull();
    expect(state!.nextDueAt!.getTime()).toBeGreaterThan(Date.now());
    // The history is read from the backfill's window start (#378).
    expect(state!.historyFrom?.toISOString()).toBe(
      new Date(run.requested_from as string).toISOString(),
    );
  });

  it("runs the initial backfill job of a connector without backfills as an incremental sync (#874 review)", async () => {
    const connectionId = await seedConnection(workspaceA, "live-only");
    const jobId = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => {
      const status = (await jobRow(jobId))?.status;
      return status === "succeeded" || status === "failed" || status === "dead";
    });
    expect((await jobRow(jobId))?.status).toBe("succeeded");
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs.map((run) => [run.status, run.mode])).toEqual([
      ["succeeded", "incremental"],
    ]);
    expect(liveOnlyRequests.map((request) => request.mode)).toEqual([
      "incremental",
    ]);
    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(1);
  });

  it("claims no read history after a backfill that failed (#378)", async () => {
    const connectionId = await seedConnection(workspaceA, "demo", {
      simulate: "bad-credentials",
    });
    // An earlier backfill had succeeded.
    await withWorkspace(appDb, { workspaceId: workspaceA }, (tx) =>
      tx
        .update(schema.connectionState)
        .set({ historyFrom: new Date("2026-01-01T00:00:00Z") })
        .where(eq(schema.connectionState.connectionId, connectionId)),
    );
    const jobId = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(jobId))?.status === "failed");
    const state = await stateFor(workspaceA, connectionId);
    expect(state!.authState).toBe("auth_failed");
    expect(state!.historyFrom).toBeNull();
    // ... and the failed backfill stays on record (#787).
    expect(state!.backfillFailedAt).toBeInstanceOf(Date);
  });

  it("keeps a failed backfill on record until a backfill succeeds (#787)", async () => {
    const connectionId = await seedConnection(workspaceA, "demo");
    // As a backfill that died with its retries used up left the connection.
    const failedAt = new Date("2026-08-01T00:00:00Z");
    await withWorkspace(appDb, { workspaceId: workspaceA }, (tx) =>
      tx
        .update(schema.connectionState)
        .set({ historyFrom: null, backfillFailedAt: failedAt })
        .where(eq(schema.connectionState.connectionId, connectionId)),
    );
    // Incremental syncs succeed from then on: the history stays unread.
    const sync = await enqueue(workspaceA, connectionId, "connection.sync");
    await waitFor(async () => (await jobRow(sync))?.status === "succeeded");
    const after = await stateFor(workspaceA, connectionId);
    expect(after!.lastSuccessAt).not.toBeNull();
    expect(after!.backfillFailedAt).toEqual(failedAt);
    // A backfill that reads the whole window clears it.
    const backfill = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(backfill))?.status === "succeeded");
    const read = await stateFor(workspaceA, connectionId);
    expect(read!.backfillFailedAt).toBeNull();
    expect(read!.historyFrom).not.toBeNull();
  });

  it("keeps the read history when an incremental sync fails (#378)", async () => {
    const connectionId = await seedConnection(workspaceA, "demo", {
      simulate: "bad-credentials",
    });
    const from = new Date("2026-01-01T00:00:00Z");
    await withWorkspace(appDb, { workspaceId: workspaceA }, (tx) =>
      tx
        .update(schema.connectionState)
        .set({ historyFrom: from })
        .where(eq(schema.connectionState.connectionId, connectionId)),
    );
    const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
    await waitFor(async () => (await jobRow(jobId))?.status === "failed");
    const state = await stateFor(workspaceA, connectionId);
    expect(state!.historyFrom).toEqual(from);
    // Only a backfill's failure leaves the history unread (#787).
    expect(state!.backfillFailedAt).toBeNull();
  });

  it("replaying the same backfill job writes zero new observations", async () => {
    const connectionId = await seedConnection(workspaceA, "demo");
    const first = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(first))?.status === "succeeded");
    const countAfterFirst = await connectionObservationCount(
      workspaceA,
      connectionId,
    );

    // At-least-once redelivery: the identical payload runs again.
    const second = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(second))?.status === "succeeded");

    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(
      countAfterFirst,
    );
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs).toHaveLength(2);
    expect(runs[1]!.status).toBe("succeeded");
    expect(runs[1]!.observations_written).toBe(0);
  });

  it("overlapping backfill + incremental sync stays duplicate-free", async () => {
    const connectionId = await seedConnection(workspaceA, "demo");
    const backfill = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(backfill))?.status === "succeeded");
    const countAfterBackfill = await connectionObservationCount(
      workspaceA,
      connectionId,
    );

    const incremental = await enqueue(
      workspaceA,
      connectionId,
      "connection.sync",
    );
    await waitFor(
      async () => (await jobRow(incremental))?.status === "succeeded",
    );

    // The incremental window starts at the cursor (today's day start), so the
    // only candidate observations are already ingested.
    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(
      countAfterBackfill,
    );
    const runs = await syncRunsFor(workspaceA, connectionId);
    const incrementalRun = runs.find((row) => row.mode === "incremental")!;
    expect(incrementalRun.status).toBe("succeeded");
    expect(incrementalRun.observations_written).toBe(0);
    expect(incrementalRun.cursor_before).toBe(
      runs.find((row) => row.mode === "backfill")!.cursor_after,
    );
  });

  it("keeps the pages committed before a mid-pagination failure and resumes after them", async () => {
    flakyShouldFail = true;
    flakyFirstPageCalls = 0;
    const connectionId = await seedConnection(workspaceA, "flaky-pages");
    const jobId = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    // Thrown error = retryable: back to pending with backoff, attempts = 1.
    await waitFor(async () => {
      const row = await jobRow(jobId);
      return row?.status === "pending" && row?.attempts === 1;
    });

    // Page 1 committed with its cursor as the checkpoint (#145); page 2's
    // failure is recorded with what the run did write.
    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(2);
    let runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe("failed");
    expect(runs[0]!.error_class).toBe("transient");
    expect(runs[0]!.observations_written).toBe(2);
    expect(runs[0]!.cursor_before).toBeNull();
    expect(runs[0]!.cursor_after).toBe("page-2");
    const state = await stateFor(workspaceA, connectionId);
    expect(state!.cursor).toBe("page-2");
    expect(state!.lastSuccessAt).toBeNull();
    expect(state!.authState).toBe("outage");
    expect(state!.consecutiveFailures).toBe(1);

    // The provider recovers; the retry starts at the checkpoint and never
    // fetches page 1 again.
    flakyShouldFail = false;
    await schedulerRaw`update jobs set run_at = now() where id = ${jobId}`;
    await waitFor(async () => (await jobRow(jobId))?.status === "succeeded");
    expect(flakyFirstPageCalls).toBe(1);
    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(4);
    runs = await syncRunsFor(workspaceA, connectionId);
    const succeeded = runs.filter((row) => row.status === "succeeded");
    expect(succeeded).toHaveLength(1);
    expect(succeeded[0]!.cursor_before).toBe("page-2");
    expect(succeeded[0]!.observations_written).toBe(2);
    expect((await stateFor(workspaceA, connectionId))!.authState).toBe("ok");
  });

  it("bad credentials: terminal auth failure, no retry, scheduler-visible state", async () => {
    const connectionId = await seedConnection(workspaceA, "demo", {
      simulate: "bad-credentials",
    });
    const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
    await waitFor(async () => (await jobRow(jobId))?.status === "failed");

    // Terminal, but NOT dead-lettered and NOT retried.
    const row = await jobRow(jobId);
    expect(row?.status).toBe("failed");
    expect(row?.attempts).toBe(1);

    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.error_class).toBe("auth");
    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(0);

    const state = await stateFor(workspaceA, connectionId);
    expect(state!.authState).toBe("auth_failed");
    expect(state!.consecutiveFailures).toBe(1);
  });

  it("records the reason code of a refused credential check on the run (#795)", async () => {
    const connectionId = await seedConnection(workspaceA, "refused-check");
    const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
    await waitFor(async () => (await jobRow(jobId))?.status === "failed");
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      error_class: "auth",
      error_message: "The key was revoked. Enter a new key.",
      error_code: "refused_check.key_revoked",
    });
    expect((await stateFor(workspaceA, connectionId))!.authState).toBe(
      "auth_failed",
    );
  });

  it("provider outage: retryable job with backoff, outage state", async () => {
    const connectionId = await seedConnection(workspaceA, "demo", {
      simulate: "outage",
    });
    const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
    await waitFor(async () => {
      const row = await jobRow(jobId);
      return row?.status === "pending" && row?.attempts === 1;
    });

    const row = await jobRow(jobId);
    expect(new Date(row!.run_at as string).getTime()).toBeGreaterThan(
      Date.now(),
    );
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs[0]!.error_class).toBe("transient");
    const state = await stateFor(workspaceA, connectionId);
    expect(state!.authState).toBe("outage");
    expect(state!.consecutiveFailures).toBe(1);
  });

  describe("failed syncs in a row (#1193)", () => {
    /** A demo connection whose provider is down. */
    const failing = () =>
      seedConnection(workspaceA, "demo", { simulate: "outage" });
    const failedSyncs = async (connectionId: string) =>
      (await stateFor(workspaceA, connectionId))!.failedSyncs;
    const attempted = (jobId: string, attempts: number) =>
      waitFor(async () => {
        const row = await jobRow(jobId);
        return row?.status === "pending" && row?.attempts === attempts;
      });
    /** The job's automatic retry, now rather than after its backoff. */
    const retryNow = (jobId: string) =>
      schedulerRaw`update jobs set run_at = now() where id = ${jobId}`;
    const recover = (connectionId: string) =>
      withWorkspace(appDb, { workspaceId: workspaceA }, (tx) =>
        tx
          .update(schema.connections)
          .set({ config: {} })
          .where(eq(schema.connections.id, connectionId)),
      );

    it("a sync whose retry fails too is one failed sync; a second sync failing makes two", async () => {
      const connectionId = await failing();
      const first = await enqueue(workspaceA, connectionId, "connection.sync");
      await attempted(first, 1);
      expect(await failedSyncs(connectionId)).toBe(1);
      await retryNow(first);
      await attempted(first, 2);
      // Two failed attempts, one failed sync.
      const state = (await stateFor(workspaceA, connectionId))!;
      expect(state.consecutiveFailures).toBe(2);
      expect(state.failedSyncs).toBe(1);
      expect(toStateView(state)).toMatchObject({
        health: "outage",
        failedSyncs: 1,
      });

      // Its retries used up: the next scheduled sync is a sync of its own.
      await schedulerRaw`update jobs set status = 'dead' where id = ${first}`;
      const second = await enqueue(workspaceA, connectionId, "connection.sync");
      await attempted(second, 1);
      expect(await failedSyncs(connectionId)).toBe(2);
    });

    it("a retry that succeeds clears it", async () => {
      const connectionId = await failing();
      const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
      await attempted(jobId, 1);
      expect(await failedSyncs(connectionId)).toBe(1);
      await recover(connectionId);
      await retryNow(jobId);
      await waitFor(async () => (await jobRow(jobId))?.status === "succeeded");
      const state = (await stateFor(workspaceA, connectionId))!;
      expect(state).toMatchObject({
        authState: "ok",
        consecutiveFailures: 0,
        failedSyncs: 0,
        failedSyncJobId: null,
      });
      expect(toStateView(state).health).toBe("ok");
    });

    it("a sync someone starts after one failed sync (Try again) is a sync of its own", async () => {
      const connectionId = await failing();
      const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
      await attempted(jobId, 1);
      expect(await failedSyncs(connectionId)).toBe(1);
      // Try again: the waiting retry is the job it runs.
      const requested = await withWorkspace(
        appDb,
        { workspaceId: workspaceA },
        (tx) =>
          requestConnectionSync(tx, {
            workspaceId: workspaceA,
            connectionId,
          }),
      );
      expect(requested).toBe(jobId);
      await retryNow(jobId);
      await attempted(jobId, 2);
      expect(await failedSyncs(connectionId)).toBe(2);
    });
  });

  it("contract violations dead-letter immediately", async () => {
    const connectionId = await seedConnection(workspaceA, "broken");
    const jobId = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(jobId))?.status === "dead");

    const row = await jobRow(jobId);
    expect(row?.attempts).toBe(1);
    expect(row?.last_error).toMatch(/undeclared metric key/);
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs[0]!.error_class).toBe("contract");
    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(0);
  });

  it("never persists credential values in job or sync_run errors", async () => {
    const token = "sk-test-leaky-token-123";
    const connectionId = await seedConnection(
      workspaceA,
      "leaky",
      {},
      { token },
    );
    const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
    await waitFor(async () => {
      const row = await jobRow(jobId);
      return row?.status === "pending" && row?.attempts === 1;
    });

    expect((await jobRow(jobId))?.last_error).not.toContain(token);
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(String(runs[0]!.error_message)).not.toContain(token);
    expect(String(runs[0]!.error_message)).toContain("[redacted]");
  });

  describe("opaque cursor and next window start (#758)", () => {
    const syncOnce = async (connectionId: string) => {
      const jobId = await enqueue(workspaceA, connectionId, "connection.sync");
      await waitFor(async () => (await jobRow(jobId))?.status === "succeeded");
    };
    const setState = (
      connectionId: string,
      values: Partial<typeof schema.connectionState.$inferInsert>,
    ) =>
      withWorkspace(appDb, { workspaceId: workspaceA }, (tx) =>
        tx
          .update(schema.connectionState)
          .set(values)
          .where(eq(schema.connectionState.connectionId, connectionId)),
      );

    it("hands a cursor Date.parse reads back untouched and never starts a window there", async () => {
      // Lenient: Date.parse reads this opaque cursor as a day in 2024.
      expect(Number.isNaN(Date.parse("x 2024"))).toBe(false);
      opaqueRequests = [];
      opaqueNext = { nextCursor: "x 2024" };
      const connectionId = await seedConnection(workspaceA, "opaque-cursor");
      await syncOnce(connectionId);
      const state = await stateFor(workspaceA, connectionId);
      expect(state!.cursor).toBe("x 2024");
      // No nextFrom: the next window starts at this one's end.
      expect(state!.nextFrom!.toISOString()).toBe(opaqueRequests[0]!.to);

      await syncOnce(connectionId);
      const [first, second] = opaqueRequests;
      expect(second!.cursor).toBe("x 2024");
      expect(second!.from).toBe(first!.to);
      expect(Date.parse(second!.from)).toBeGreaterThan(
        Date.parse("2025-01-01T00:00:00Z"),
      );
    });

    it("starts the next incremental window at a done result's nextFrom", async () => {
      opaqueRequests = [];
      const connectionId = await seedConnection(workspaceA, "opaque-cursor");
      // A lookback: the next window re-reads the two days before this one.
      opaqueNext = { nextCursor: "state-1" };
      await syncOnce(connectionId);
      const lookback = new Date(
        Date.parse(opaqueRequests[0]!.from) - 2 * DAY_MS,
      ).toISOString();
      opaqueNext = { nextCursor: "state-2", nextFrom: lookback };
      await syncOnce(connectionId);
      expect(opaqueRequests[1]!.cursor).toBe("state-1");
      expect(
        (await stateFor(workspaceA, connectionId))!.nextFrom!.toISOString(),
      ).toBe(lookback);

      // A done result without a cursor clears it; nothing date-like is
      // stored in its place.
      opaqueNext = {};
      await syncOnce(connectionId);
      expect(opaqueRequests[2]!.from).toBe(lookback);
      expect(opaqueRequests[2]!.cursor).toBe("state-2");
      expect((await stateFor(workspaceA, connectionId))!.cursor).toBeNull();
      const runs = await syncRunsFor(workspaceA, connectionId);
      expect(runs.at(-1)!.cursor_after).toBeNull();

      await syncOnce(connectionId);
      expect(opaqueRequests[3]!.cursor).toBeUndefined();
      expect(opaqueRequests[3]!.from).toBe(opaqueRequests[2]!.to);
    });

    it("resumes a legacy date cursor at its migrated window start and hands the cursor back", async () => {
      // As migration 0081 leaves a row the old engine wrote: the ISO cursor
      // stays, and its instant is the next window start.
      const legacy = new Date(Date.now() - 3 * DAY_MS).toISOString();
      opaqueRequests = [];
      opaqueNext = { nextCursor: "after-legacy" };
      const connectionId = await seedConnection(workspaceA, "opaque-cursor");
      await setState(connectionId, {
        cursor: legacy,
        nextFrom: new Date(legacy),
        lastSuccessAt: new Date(Date.now() - DAY_MS),
      });
      await syncOnce(connectionId);
      expect(opaqueRequests[0]!.from).toBe(legacy);
      expect(opaqueRequests[0]!.cursor).toBe(legacy);
    });

    it("starts a legacy opaque cursor's window at the last success, as before", async () => {
      const lastSuccess = new Date(Date.now() - 2 * DAY_MS);
      opaqueRequests = [];
      opaqueNext = { nextCursor: "next" };
      const connectionId = await seedConnection(workspaceA, "opaque-cursor");
      await setState(connectionId, {
        cursor: "page-7",
        lastSuccessAt: lastSuccess,
      });
      await syncOnce(connectionId);
      expect(opaqueRequests[0]!.from).toBe(lastSuccess.toISOString());
      expect(opaqueRequests[0]!.cursor).toBe("page-7");
    });
  });

  it("writes connector log lines attributed to connection and run, without secrets", async () => {
    const token = "sk-test-logging-token-456";
    const connectionId = await seedConnection(
      workspaceA,
      "logging",
      {},
      { token },
    );
    const lines: Record<string, unknown>[] = [];
    const jobId = randomUUID();
    await createJobHandlers({ registry, credentialKeyring: KEYRING })[
      "connection.sync"
    ]!({
      job: {
        id: jobId,
        kind: "connection.sync",
        workspaceId: workspaceA,
        connectionId,
        attempts: 0,
        payload: { workspace_id: workspaceA, connection_id: connectionId },
      } as unknown as Job,
      appDb,
      schedulerDb,
      logger: pino(
        { level: "debug" },
        { write: (line: string) => lines.push(JSON.parse(line)) },
      ).child({ jobId }),
    });
    const connectorLines = lines.filter((line) => line.source === "connector");
    expect(connectorLines).toEqual([
      expect.objectContaining({
        level: 30,
        jobId,
        connectionId,
        attempt: 1,
        connector: "logging",
        msg: "report parked; sent [redacted]",
        fields: { day: "2024-01-01", token: "[redacted]" },
      }),
    ]);
    expect(JSON.stringify(lines)).not.toContain(token);
  });

  it("rejects jobs for connections of another workspace", async () => {
    const connectionId = await seedConnection(workspaceA, "demo");
    // Tampered enqueue: workspace B's context, workspace A's connection.
    const jobId = await enqueue(workspaceB, connectionId, "connection.sync");
    await waitFor(async () => (await jobRow(jobId))?.status === "dead");
    expect((await jobRow(jobId))?.last_error).toMatch(/contract:/);
    expect(await syncRunsFor(workspaceB, connectionId)).toHaveLength(0);
  });
});

/**
 * Runs one attempt of a sync job in-process, the way the worker would after
 * claiming it, so a test can abandon an attempt mid-run (a crashed worker).
 * Attempts of the same job share its id; without one, it is a new job.
 */
function runAttempt(
  kind: "connection.sync" | "connection.backfill",
  workspaceId: string,
  connectionId: string,
  attempts: number,
  jobId: string = randomUUID(),
  dataPolicy?: DataPolicy,
): Promise<void> {
  const handler = createJobHandlers({
    registry,
    credentialKeyring: KEYRING,
    ...(dataPolicy ? { dataPolicy } : {}),
  })[kind]!;
  const job = {
    id: jobId,
    kind,
    workspaceId,
    connectionId,
    attempts,
    payload: { workspace_id: workspaceId, connection_id: connectionId },
  } as unknown as Job;
  return handler({
    job,
    appDb,
    schedulerDb,
    logger: pino({ level: "silent" }),
  });
}

/** What the database holds for a connection, read past RLS by the owner. */
async function committed(connectionId: string) {
  const [row] = await activityProbe!<
    { observations: number; days: number; cursor: string | null }[]
  >`
    select
      (select count(*)::int from observations
        where connection_id = ${connectionId}) as observations,
      (select count(distinct source_timestamp)::int from observations
        where connection_id = ${connectionId}) as days,
      (select cursor from connection_state
        where connection_id = ${connectionId}) as cursor
  `;
  return row!;
}

describe("dataset storage failures", () => {
  it("a storage failure is a retryable outage with a redacted message, not a contract failure", async () => {
    datasetFaultRecord = "a\u0000b";
    const connectionId = await seedConnection(workspaceA, "dataset-faults");
    const error = await runAttempt(
      "connection.sync",
      workspaceA,
      connectionId,
      1,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NonRetryableJobError);
    expect(error).not.toBeInstanceOf(TerminalJobError);
    expect((error as Error).message).toBe("dataset_storage_failed");
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs[0]).toMatchObject({
      status: "failed",
      error_class: "transient",
      error_message: "dataset_storage_failed",
    });
    expect((await stateFor(workspaceA, connectionId))?.authState).toBe(
      "outage",
    );
  });

  it("a full storage quota fails as budget, without retries or dead-lettering", async () => {
    datasetFaultRecord = "fits";
    const connectionId = await seedConnection(workspaceA, "dataset-faults");
    const error = await runAttempt(
      "connection.sync",
      workspaceA,
      connectionId,
      1,
      randomUUID(),
      { ...DEFAULT_DATA_POLICY, maxWorkspaceBytes: 1 },
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TerminalJobError);
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs[0]).toMatchObject({
      status: "failed",
      error_class: "budget",
    });
    expect(String(runs[0]!.error_message)).toContain("dataset_workspace_quota");
  });
});

describe("dataset ingestion conflicts (#604)", () => {
  // A trigger raises serialization_failure (40001) for the first
  // `fail_first` page inserts of this block's workspace, as a rival
  // transaction would; the dataset store redacts it to
  // dataset_storage_failed. A sequence counts attempts (a rollback does
  // not reset it).
  let workspaceId: string;
  /** The next `count` inserts (of `pageKey` only, if given) fail. */
  const failFirst = async (count: number, pageKey: string | null = null) => {
    await activityProbe!`update engine_conflict_state set fail_first = ${count}, page_key = ${pageKey}`;
    await activityProbe!`alter sequence engine_conflict_attempts restart`;
  };
  const attempts = async () => {
    const [row] = await activityProbe!<{ n: number }[]>`
      select case when is_called then last_value else 0 end::int as n
      from engine_conflict_attempts`;
    return row!.n;
  };
  const pages = async (connectionId: string) =>
    (
      await activityProbe!<{ page_key: string }[]>`
        select p.page_key from data_pages p
        join data_refreshes r on r.id = p.refresh_id
        join data_datasets d on d.id = r.dataset_id
        where d.connection_id = ${connectionId} order by p.page_key`
    ).map((row) => row.page_key);

  beforeAll(async () => {
    const [user] = await appDb
      .insert(schema.users)
      .values({ email: "engine-c@example.com", displayName: "Owner C" })
      .returning({ id: schema.users.id });
    workspaceId = await createWorkspace(appDb, {
      name: "Engine C",
      ownerUserId: user!.id,
    });
    await activityProbe!.unsafe(`
      create sequence engine_conflict_attempts;
      create table engine_conflict_state (fail_first int not null, page_key text);
      insert into engine_conflict_state values (0, null);
      create function engine_conflict_fail() returns trigger
      language plpgsql security definer as $$
      declare s engine_conflict_state;
      begin
        select * into s from engine_conflict_state;
        if (s.page_key is null or new.page_key = s.page_key)
          and nextval('engine_conflict_attempts') <= s.fail_first then
          raise exception 'could not serialize access (test)' using errcode = '40001';
        end if;
        return new;
      end $$;
      create trigger engine_conflict_fail before insert on data_pages
      for each row when (new.workspace_id = '${workspaceId}')
      execute function engine_conflict_fail();`);
  });

  it("retries a conflicting page transaction without fetching the page again", async () => {
    // Before #604: the first conflict failed the job (dataset_storage_failed)
    // and the next attempt fetched every page again.
    const connectionId = await seedConnection(workspaceId, "dataset-conflicts");
    conflictSyncCalls = 0;
    // Three failures in the checkpoint of page 1, then page 1 commits; page
    // 2 commits on the first try.
    await failFirst(3);
    await runAttempt("connection.sync", workspaceId, connectionId, 1);
    expect(await attempts()).toBe(5);
    expect(conflictSyncCalls).toBe(2);
    expect(await pages(connectionId)).toEqual(["p1", "p2"]);
    const runs = await syncRunsFor(workspaceId, connectionId);
    expect(runs.map((run) => run.status)).toEqual(["succeeded"]);
  });

  it("retries the final transaction too", async () => {
    const connectionId = await seedConnection(workspaceId, "dataset-conflicts");
    conflictSyncCalls = 0;
    // Page 1 commits; the final page fails twice, then commits.
    await failFirst(2, "p2");
    await runAttempt("connection.sync", workspaceId, connectionId, 1);
    expect(await attempts()).toBe(3);
    expect(conflictSyncCalls).toBe(2);
    expect(await pages(connectionId)).toEqual(["p1", "p2"]);
  });

  it(
    "an exhausted conflict still fails the job as a transient storage failure",
    async () => {
      const connectionId = await seedConnection(
        workspaceId,
        "dataset-conflicts",
      );
      conflictSyncCalls = 0;
      await failFirst(1_000);
      const error = await runAttempt(
        "connection.sync",
        workspaceId,
        connectionId,
        1,
      ).catch((caught: unknown) => caught);
      const tried = await attempts();
      await failFirst(0);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(NonRetryableJobError);
      expect((error as Error).message).toBe("dataset_storage_failed");
      expect(tried).toBeGreaterThan(3);
      expect(tried).toBeLessThanOrEqual(SERIALIZATION_RETRY_DEFAULTS.attempts);
      // One provider call: the retries reused page 1.
      expect(conflictSyncCalls).toBe(1);
      const runs = await syncRunsFor(workspaceId, connectionId);
      expect(runs[0]).toMatchObject({
        status: "failed",
        error_class: "transient",
        error_message: "dataset_storage_failed",
      });
    },
    SERIALIZATION_RETRY_DEFAULTS.budgetMs + 20_000,
  );
});

describe("page-wise ingest (#145)", () => {
  it("commits a large backfill page by page, checkpointing the cursor", async () => {
    const connectionId = await seedConnection(workspaceA, "pager-large");
    const resources = 50;
    const perPage = 7 * resources;
    // Before producing each page, the provider looks at what the engine has
    // committed: every earlier page, and the cursor it is asked to resume.
    const seen: {
      cursor: string | undefined;
      observations: number;
      stateCursor: string | null;
    }[] = [];
    largePager = {
      resources,
      requests: [],
      onPage: async (request) => {
        const now = await committed(connectionId);
        seen.push({
          cursor: request.cursor,
          observations: now.observations,
          stateCursor: now.cursor,
        });
      },
    };
    const jobId = await enqueue(
      workspaceA,
      connectionId,
      "connection.backfill",
    );
    await waitFor(async () => (await jobRow(jobId))?.status === "succeeded");

    // 490 days of weekly pages.
    expect(seen.length).toBeGreaterThanOrEqual(70);
    seen.forEach((page, index) => {
      // Page n is fetched only after pages 1..n-1 committed, and the
      // persisted cursor is the one page n continues from.
      expect(page.observations).toBe(index * perPage);
      expect(page.stateCursor).toBe(index === 0 ? null : page.cursor);
    });

    const [run] = await syncRunsFor(workspaceA, connectionId);
    expect(run!.status).toBe("succeeded");
    const from = dayStartUtc(Date.parse(String(largePager.requests[0]!.from)));
    const to = dayStartUtc(new Date(run!.requested_to as string).getTime());
    const days = (to - from) / DAY_MS + 1;
    const final = await committed(connectionId);
    expect(final.days).toBe(days);
    expect(final.observations).toBe(days * resources);
    expect(run!.observations_written).toBe(final.observations);
    expect(final.cursor).toBe(run!.cursor_after);
  });

  it("resumes a crashed run at the last committed page, without gaps or duplicates", async () => {
    const connectionId = await seedConnection(workspaceA, "pager-resume");
    const resources = 3;
    const perPage = 7 * resources;

    // Attempt 1: the worker dies while fetching page 4 (the call never
    // returns; nothing records a failure).
    let releaseZombie: (error: Error) => void = () => {};
    let reachedPage4: () => void = () => {};
    const atPage4 = new Promise<void>((resolve) => {
      reachedPage4 = resolve;
    });
    resumePager = {
      resources,
      requests: [],
      onPage: () => {
        if (resumePager.requests.length === 4) {
          reachedPage4();
          return new Promise<void>((_, reject) => {
            releaseZombie = reject;
          });
        }
      },
    };
    const jobId = randomUUID();
    const zombie = runAttempt(
      "connection.backfill",
      workspaceA,
      connectionId,
      0,
      jobId,
    );
    await atPage4;
    const crashed = await committed(connectionId);
    expect(crashed.observations).toBe(3 * perPage);
    const checkpoint = resumePager.requests[3]!.cursor!;
    expect(crashed.cursor).toBe(checkpoint);
    expect(await syncRunsFor(workspaceA, connectionId)).toHaveLength(0);
    const firstFrom = resumePager.requests[0]!.from;

    // Attempt 2 (the reclaimed job) continues from the checkpoint.
    resumePager = { resources, requests: [] };
    await runAttempt("connection.backfill", workspaceA, connectionId, 1, jobId);
    expect(resumePager.requests[0]!.cursor).toBe(checkpoint);
    expect(
      resumePager.requests.every(
        (request) => !request.cursor || request.cursor >= checkpoint,
      ),
    ).toBe(true);

    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe("succeeded");
    expect(runs[0]!.cursor_before).toBe(checkpoint);
    const from = dayStartUtc(Date.parse(firstFrom));
    const to = dayStartUtc(new Date(runs[0]!.requested_to as string).getTime());
    const days = (to - from) / DAY_MS + 1;
    const final = await committed(connectionId);
    // No gaps: every day of the window; no duplicates: the resumed run wrote
    // only the pages the crashed one had not.
    expect(final.days).toBe(days);
    expect(final.observations).toBe(days * resources);
    expect(runs[0]!.observations_written).toBe(
      final.observations - crashed.observations,
    );
    expect(final.cursor).toBe(runs[0]!.cursor_after);

    // The abandoned attempt finally fails: its failure is recorded, and it
    // does not move the cursor the successful run left.
    releaseZombie(new Error("worker gone"));
    await expect(zombie).rejects.toThrow("worker gone");
    expect((await committed(connectionId)).cursor).toBe(final.cursor);
    const after = await syncRunsFor(workspaceA, connectionId);
    expect(after.map((row) => row.status).sort()).toEqual([
      "failed",
      "succeeded",
    ]);
    expect(
      after.find((row) => row.status === "failed")!.observations_written,
    ).toBe(3 * perPage);
  });

  it("yields at the configured page budget, keeping progress without reporting an outage", async () => {
    endlessPages = 0;
    const connectionId = await seedConnection(workspaceA, "endless");
    await expect(
      runAttempt("connection.backfill", workspaceA, connectionId, 0),
    ).rejects.toThrow(/Continue from the committed checkpoint/);

    const state = await committed(connectionId);
    expect(endlessPages).toBe(100);
    expect(state.observations).toBe(100);
    expect(state.cursor).toBe("page-0101");
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe("continued");
    expect(runs[0]!.error_class).toBeNull();
    expect(runs[0]!.observations_written).toBe(100);
    expect(runs[0]!.cursor_after).toBe("page-0101");
    const row = await stateFor(workspaceA, connectionId);
    expect(row!.lastSuccessAt).toBeNull();
    expect(row!.consecutiveFailures).toBe(0);
  });

  it("finishes a large backfill across worker budgets with one job identity and no lost pages", async () => {
    endlessPages = 0;
    endlessRequests = [];
    const connectionId = await seedConnection(workspaceA, "endless", {
      finishAfter: 205,
    });
    const jobId = await withWorkspace(
      appDb,
      { workspaceId: workspaceA },
      (tx) =>
        enqueueJob(tx, {
          kind: "connection.backfill",
          workspaceId: workspaceA,
          connectionId,
          maxAttempts: 1,
        }),
    );
    await waitFor(
      async () => (await jobRow(jobId))?.status === "succeeded",
      15_000,
    );
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs.map((run) => run.status).sort()).toEqual([
      "continued",
      "continued",
      "succeeded",
    ]);
    expect(
      runs.every((run) => run.attempt === 1 && run.error_class === null),
    ).toBe(true);
    expect(
      runs.reduce((total, run) => total + Number(run.observations_written), 0),
    ).toBe(205);
    expect((await committed(connectionId)).observations).toBe(205);
    expect(
      new Set(
        endlessRequests.map((request) =>
          JSON.stringify([request.from, request.to]),
        ),
      ).size,
    ).toBe(1);
    expect(endlessRequests[100]?.cursor).toBe("page-0101");
    expect(endlessRequests[200]?.cursor).toBe("page-0201");
    expect(await jobRow(jobId)).toMatchObject({
      status: "succeeded",
      attempts: 0,
    });
    expect(await stateFor(workspaceA, connectionId)).toMatchObject({
      authState: "ok",
      consecutiveFailures: 0,
      backfillJobId: jobId,
    });
  });

  it("ingests a page wider than one INSERT can bind", async () => {
    const connectionId = await seedConnection(workspaceA, "wide-page");
    await runAttempt("connection.backfill", workspaceA, connectionId, 0);
    expect((await committed(connectionId)).observations).toBe(WIDE_PAGE_ROWS);
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs[0]!.observations_written).toBe(WIDE_PAGE_ROWS);
  });
});

describe("fresh and resumed backfills (#153)", () => {
  it("a new backfill after a successful sync reads the whole window; its retry resumes from its checkpoint", async () => {
    const connectionId = await seedConnection(workspaceA, "pager-fresh");
    const resources = 2;
    freshPager = { resources, requests: [] };
    await runAttempt("connection.backfill", workspaceA, connectionId, 0);
    const windowDays = freshPager.requests.length;
    expect(windowDays).toBeGreaterThanOrEqual(10);

    // An incremental sync succeeds: the cursor now sits near "now".
    freshPager = { resources, requests: [] };
    await runAttempt("connection.sync", workspaceA, connectionId, 0);
    const incrementalCursor = (await committed(connectionId)).cursor!;
    expect(Date.parse(incrementalCursor)).toBeGreaterThan(
      Date.now() - 2 * DAY_MS,
    );

    // A new backfill (e.g. after a config change) starts at the window
    // start, not at the stored cursor; its worker dies on page 4.
    const jobId = randomUUID();
    let releaseZombie: (error: Error) => void = () => {};
    let reachedPage4: () => void = () => {};
    const atPage4 = new Promise<void>((resolve) => {
      reachedPage4 = resolve;
    });
    freshPager = {
      resources,
      requests: [],
      onPage: () => {
        if (freshPager.requests.length === 4) {
          reachedPage4();
          return new Promise<void>((_, reject) => {
            releaseZombie = reject;
          });
        }
      },
    };
    const zombie = runAttempt(
      "connection.backfill",
      workspaceA,
      connectionId,
      0,
      jobId,
    );
    await atPage4;
    const first = freshPager.requests[0]!;
    expect(first.cursor).toBeUndefined();
    // The stored cursor goes along as the baseline only (#893), on the
    // page without a cursor.
    expect(first.previousCursor).toBe(incrementalCursor);
    expect(freshPager.requests[1]!.previousCursor).toBeUndefined();
    expect(Date.parse(first.from)).toBeLessThan(Date.now() - 69 * DAY_MS);
    const checkpoint = freshPager.requests[3]!.cursor!;
    expect((await committed(connectionId)).cursor).toBe(checkpoint);

    // The reclaimed attempt of the same job resumes from the checkpoint and
    // fetches none of the pages that committed.
    freshPager = { resources, requests: [] };
    await runAttempt("connection.backfill", workspaceA, connectionId, 1, jobId);
    expect(freshPager.requests[0]!.cursor).toBe(checkpoint);
    expect(freshPager.requests[0]!.previousCursor).toBeUndefined();
    expect(
      freshPager.requests.every(
        (request) =>
          request.cursor !== undefined && request.cursor >= checkpoint,
      ),
    ).toBe(true);
    expect(freshPager.requests.length).toBe(windowDays - 3);
    releaseZombie(new Error("worker gone"));
    await expect(zombie).rejects.toThrow("worker gone");

    const runs = await syncRunsFor(workspaceA, connectionId);
    const resumed = runs.find(
      (row) => row.mode === "backfill" && row.attempt === 2,
    )!;
    expect(resumed.status).toBe("succeeded");
    expect(resumed.cursor_before).toBe(checkpoint);
    // One row per day and resource: re-read days were idempotent upserts.
    const final = await committed(connectionId);
    expect(final.observations).toBe(final.days * resources);

    // Yet another backfill is a new job again: whole window.
    const stored = (await committed(connectionId)).cursor!;
    freshPager = { resources, requests: [] };
    await runAttempt("connection.backfill", workspaceA, connectionId, 0);
    expect(freshPager.requests[0]!.cursor).toBeUndefined();
    expect(freshPager.requests[0]!.previousCursor).toBe(stored);
    expect(freshPager.requests.length).toBe(windowDays);
    const last = (await syncRunsFor(workspaceA, connectionId)).at(-1)!;
    expect(last.cursor_before).toBeNull();
  });

  it("an incremental sync continues from a backfill's checkpoint", async () => {
    const connectionId = await seedConnection(workspaceA, "pager-fresh");
    freshPager = {
      resources: 1,
      requests: [],
      onPage: () => {
        if (freshPager.requests.length === 3) {
          throw new Error("provider exploded mid-stream");
        }
      },
    };
    await expect(
      runAttempt("connection.backfill", workspaceA, connectionId, 0),
    ).rejects.toThrow("provider exploded");
    const checkpoint = (await committed(connectionId)).cursor!;
    expect(checkpoint).toBe(freshPager.requests[2]!.cursor);

    // E.g. the job died for good and the connection was reauthorized: the
    // next scheduled sync finishes the window from the checkpoint.
    freshPager = { resources: 1, requests: [] };
    await runAttempt("connection.sync", workspaceA, connectionId, 0);
    expect(freshPager.requests[0]!.cursor).toBe(checkpoint);
    // The host never reads a window from the cursor (#758): the window is
    // the default one, and the connector continues from its own checkpoint.
    expect(Date.parse(freshPager.requests[0]!.from)).toBeGreaterThan(
      Date.parse(checkpoint),
    );
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs.at(-1)).toMatchObject({
      mode: "incremental",
      status: "succeeded",
      cursor_before: checkpoint,
    });
  });
});

function dayStartUtc(timestampMs: number): number {
  const date = new Date(timestampMs);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

describe("resource names (#194)", () => {
  /** One sync attempt at the given time. */
  const syncAt = (connectionId: string, at: Date) =>
    createJobHandlers({
      registry,
      credentialKeyring: KEYRING,
      now: () => at,
    })["connection.sync"]!({
      job: {
        id: randomUUID(),
        kind: "connection.sync",
        workspaceId: workspaceA,
        connectionId,
        attempts: 0,
        payload: {},
      } as unknown as Job,
      appDb,
      schedulerDb,
      logger: pino({ level: "silent" }),
    });

  const names = (connectionId: string) =>
    withWorkspace(appDb, { workspaceId: workspaceA }, (tx) =>
      tx
        .select({
          id: schema.connectionResources.resourceId,
          name: schema.connectionResources.name,
        })
        .from(schema.connectionResources)
        .where(eq(schema.connectionResources.connectionId, connectionId))
        .orderBy(schema.connectionResources.resourceId),
    );

  it("are discovered after a successful sync and refreshed at most daily", async () => {
    const connectionId = await seedConnection(workspaceA, "naming");
    const start = new Date("2026-09-21T08:00:00Z");
    namingDiscovers = 0;
    namingName = "Wurfel";

    await syncAt(connectionId, start);
    expect(namingDiscovers).toBe(1);
    expect(await names(connectionId)).toEqual([
      { id: "app-1", name: "Wurfel" },
      { id: "app-2", name: "Dicey" },
    ]);

    // An hour later: the names are fresh, no discover.
    namingName = "Wurfel 2";
    await syncAt(connectionId, new Date(start.getTime() + 60 * 60 * 1000));
    expect(namingDiscovers).toBe(1);

    // A day later: refreshed.
    await syncAt(connectionId, new Date(start.getTime() + DAY_MS));
    expect(namingDiscovers).toBe(2);
    expect((await names(connectionId))[0]).toEqual({
      id: "app-1",
      name: "Wurfel 2",
    });
  });

  it("of a connector that allows it are known before the first sync succeeds (#782)", async () => {
    const connectionId = await seedConnection(workspaceA, "learning");
    const start = new Date("2026-09-21T08:00:00Z");
    learnedName = null;
    learningDiscovers = 0;
    learningSyncFails = true;
    try {
      await expect(syncAt(connectionId, start)).rejects.toThrow();
      // Provisional: what the listing knows before any sync, here the ID.
      expect(await names(connectionId)).toEqual([
        { id: "com.example.app", name: "com.example.app" },
      ]);
      expect(learningDiscovers).toBe(1);
      // The next failing attempt has the names: no second listing.
      await expect(
        syncAt(connectionId, new Date(start.getTime() + 60_000)),
      ).rejects.toThrow();
      expect(learningDiscovers).toBe(1);
    } finally {
      learningSyncFails = false;
    }
    // The first run that succeeds makes the usual discovery after it.
    await syncAt(connectionId, new Date(start.getTime() + 120_000));
    expect(learningDiscovers).toBe(2);
    expect(await names(connectionId)).toEqual([
      { id: "com.example.app", name: "Example App" },
    ]);
  });

  it("of a connector that does not declare it are not listed before a first run (#782)", async () => {
    const connectionId = await seedConnection(workspaceA, "naming");
    namingDiscovers = 0;
    namingSyncFails = true;
    try {
      await expect(
        syncAt(connectionId, new Date("2026-09-21T08:00:00Z")),
      ).rejects.toThrow();
    } finally {
      namingSyncFails = false;
    }
    // As ever: no discover call before a run has succeeded.
    expect(namingDiscovers).toBe(0);
    expect(await names(connectionId)).toEqual([]);
  });

  it("names learned during the first sync are stored by that run, as before (#782)", async () => {
    const connectionId = await seedConnection(workspaceA, "learning");
    const start = new Date("2026-09-21T08:00:00Z");
    learnedName = null;
    learningDiscovers = 0;
    await syncAt(connectionId, start);
    // The listing before the pages only knew the ID; the discovery after
    // the sync runs as it always did and stores the name.
    expect(await names(connectionId)).toEqual([
      { id: "com.example.app", name: "Example App" },
    ]);
    // And it counts as the daily discovery: none an hour later.
    const after = learningDiscovers;
    await syncAt(connectionId, new Date(start.getTime() + 60 * 60 * 1000));
    expect(learningDiscovers).toBe(after);
  });

  it("never fail the sync when discover fails", async () => {
    const connectionId = await seedConnection(workspaceA, "naming");
    namingFails = true;
    try {
      await syncAt(connectionId, new Date("2026-09-21T08:00:00Z"));
    } finally {
      namingFails = false;
    }
    const runs = await syncRunsFor(workspaceA, connectionId);
    expect(runs.map((run) => run.status)).toEqual(["succeeded"]);
    expect(await connectionObservationCount(workspaceA, connectionId)).toBe(1);
    expect(await names(connectionId)).toEqual([]);
  });
});

describe("dataset checkpoint integration (#440)", () => {
  it("resumes durable dataset pages with the connection cursor and publishes only at completion", async () => {
    const connectionId = await seedConnection(workspaceA, "flaky-pages");
    flakyShouldFail = true;
    const jobId = randomUUID();
    await expect(
      runAttempt("connection.sync", workspaceA, connectionId, 1, jobId),
    ).rejects.toThrow("provider exploded");
    const staged =
      await activityProbe!`select (select count(*)::int from data_pages p join data_refreshes r on p.refresh_id=r.id join data_datasets d on d.id=r.dataset_id where d.connection_id=${connectionId}) as pages,(select count(*)::int from data_generations g join data_datasets d on d.id=g.dataset_id where d.connection_id=${connectionId}) as generations`;
    expect(staged[0]?.pages).toBe(1);
    expect(staged[0]?.generations).toBe(0);
    expect((await stateFor(workspaceA, connectionId))?.cursor).toBe("page-2");
    flakyShouldFail = false;
    await runAttempt("connection.sync", workspaceA, connectionId, 2, jobId);
    const rows =
      await activityProbe!`select r.values from data_records r join data_generations g on g.id=r.generation_id join data_datasets d on d.id=g.dataset_id where d.connection_id=${connectionId} order by r.record_key`;
    expect(rows.map((r) => r.values)).toEqual([
      { id: "one", amount: "10.25" },
      { id: "two", amount: "20.00" },
    ]);
  });
});
