import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pino from "pino";

import {
  sourceDatasetSchema,
  type Connector,
  type ConnectorManifest,
  type SyncRequest,
} from "@netrics/connector-sdk";
import { ConnectorRegistry } from "@netrics/connector-runtime";
import {
  createDatabase,
  createRawSqlClient,
  createWorkspace,
  lockWorkspaceIngestion,
  removeConnectionDatasetData,
  schema,
  setConnectionDisabledDatasets,
  withWorkspace,
  type Database,
  type Job,
  type Sql,
} from "@netrics/database";

import { createCredentialKeyring } from "../credentials.js";
import { createJobHandlers } from "../jobs/handlers.js";
import { syncCatalog } from "./catalog.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "../test-db.js";

// #964: a connection's optional datasets turned off are not requested, not
// stored and not recorded as backfilled; their stored rows stay; turned on
// again, they sync and their missed history is backfilled.

vi.setConfig({ testTimeout: 30_000 });

const KEYRING = createCredentialKeyring(randomBytes(32).toString("base64"));
const CONNECTOR = "selectable";

const dataset = (key: string) =>
  sourceDatasetSchema.parse({
    key,
    name: key,
    version: 1,
    keyFields: ["id"],
    grain: `one ${key} row`,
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
    ],
  });

/** Every request a sync made, in order. */
const requests: SyncRequest[] = [];
/** Runs inside the connector call: something changing mid-run. */
let duringSync: ((request: SyncRequest) => Promise<void>) | null = null;
/** The run takes two pages: the first is checkpointed on its own. */
let twoPages = false;
/**
 * With twoPages: costs comes as one refresh over both calls (p0, then p1
 * after it), as a paginated stream does.
 */
let pagedCosts = false;
/** With pagedCosts: the second page skips one (p2 after p1, never sent). */
let gapCosts = false;
/** The final page names costs as checked completely (receivedDatasets). */
let receiveCosts = false;
/** The provider has no costs rows (an empty dataset). */
let withholdCosts = false;
/**
 * The account can read costs only (as a Google Play account with
 * earnings access but no install reports): a check without costs fails.
 */
let onlyCosts = false;
/** Runs inside the credential check: the choice changing meanwhile. */
let duringCheck: (() => Promise<void>) | null = null;

/**
 * Returns pages of both datasets whatever the request names: the host
 * must drop what was turned off, not trust the connector.
 */
function selectableConnector(): Connector {
  const manifest: ConnectorManifest = {
    id: CONNECTOR,
    version: "1.0.0",
    sdkVersion: "^0.2.28",
    name: "Selectable",
    description: "Test connector with an optional dataset.",
    authStrategies: [{ strategy: "token" }],
    configSchema: {},
    datasets: [dataset("orders"), dataset("costs")],
    optionalDatasets: ["costs"],
    freshnessStreams: [
      {
        key: "orders",
        name: "Orders",
        kind: "continuous",
        datasets: ["orders"],
      },
      { key: "costs", name: "Costs", kind: "continuous", datasets: ["costs"] },
    ],
    metrics: [],
    minRefreshIntervalSeconds: 300,
    supportsBackfill: true,
    backfillDays: 30,
    outboundDomains: [],
  };
  return {
    manifest,
    async check(_context, runtime) {
      await duringCheck?.();
      if (onlyCosts && runtime.datasets && !runtime.datasets.includes("costs"))
        return { ok: false, message: "cannot read orders alone" };
      return { ok: true };
    },
    async discover() {
      return [];
    },
    async sync(_context, request) {
      requests.push(request);
      await duringSync?.(request);
      const first = twoPages && request.cursor === undefined;
      const day = request.to.slice(0, 10);
      return {
        observations: [],
        datasetPages: (withholdCosts ? ["orders"] : ["orders", "costs"]).map(
          (key) =>
            pagedCosts && key === "costs"
              ? {
                  datasetKey: key,
                  schemaVersion: 1,
                  refreshKey: `paged-${request.from}`,
                  pageKey: first ? "p0" : gapCosts ? "p2" : "p1",
                  previousPageKey: first ? null : gapCosts ? "p1" : "p0",
                  complete: !first,
                  records: [{ values: { id: first ? "c0" : "c1" } }],
                }
              : {
                  datasetKey: key,
                  schemaVersion: 1,
                  refreshKey: `${request.mode}-${randomUUID()}`,
                  pageKey: "p1",
                  previousPageKey: null,
                  complete: true,
                  records: [
                    {
                      values: { id: `${request.mode}-${day}-${randomUUID()}` },
                    },
                  ],
                },
        ),
        ...(first
          ? { nextCursor: "page-2", done: false }
          : {
              freshness: [{ stream: "orders" }, { stream: "costs" }],
              ...(receiveCosts ? { receivedDatasets: ["costs"] } : {}),
              done: true,
            }),
      };
    },
  };
}

let testDb: TestDatabase;
let appDb: Database;
let schedulerDb: Database;
let owner: Sql;
let workspaceId: string;

async function run(
  kind: "connection.sync" | "connection.backfill",
  connectionId: string,
  jobId: string = randomUUID(),
) {
  const registry = new ConnectorRegistry();
  registry.register(selectableConnector());
  const handler = createJobHandlers({ registry, credentialKeyring: KEYRING })[
    kind
  ]!;
  await handler({
    job: {
      id: jobId,
      kind,
      workspaceId,
      connectionId,
      attempts: 0,
      payload: { workspace_id: workspaceId, connection_id: connectionId },
    } as unknown as Job,
    appDb,
    schedulerDb,
    logger: pino({ level: "silent" }),
  });
}

async function setDisabled(connectionId: string, disabled: string[]) {
  await withWorkspace(appDb, { workspaceId }, (tx) =>
    setConnectionDisabledDatasets(tx, { workspaceId, connectionId, disabled }),
  );
}

async function rowCount(connectionId: string, key: string): Promise<number> {
  const [row] = await owner<{ count: number }[]>`
    select count(distinct r.values->>'id')::int as count from data_records r
    join data_generations g on g.id = r.generation_id
    join data_datasets d on d.id = g.dataset_id
    where d.connection_id = ${connectionId} and d.key = ${key}`;
  return row!.count;
}

async function generationCount(
  connectionId: string,
  key: string,
): Promise<number> {
  const [row] = await owner<{ count: number }[]>`
    select count(*)::int as count from data_generations g
    join data_datasets d on d.id = g.dataset_id
    where d.connection_id = ${connectionId} and d.key = ${key}`;
  return row!.count;
}

async function state(connectionId: string) {
  const [row] = await owner<
    { backfilled_datasets: Record<string, number> | null }[]
  >`select backfilled_datasets from connection_state
    where connection_id = ${connectionId}`;
  return row!;
}

async function freshnessStreams(connectionId: string): Promise<string[]> {
  const rows = await owner<{ stream: string; checked_at: Date }[]>`
    select stream, checked_at from connection_freshness
    where connection_id = ${connectionId} order by stream`;
  return rows.map((row) => row.stream);
}

async function seed(name: string): Promise<string> {
  // Earlier tests' backfills would hold the workspace's one slot.
  await owner`update jobs set status = 'succeeded'
    where workspace_id = ${workspaceId} and kind = 'connection.backfill'`;
  const connectionId = randomUUID();
  await withWorkspace(appDb, { workspaceId }, async (tx) => {
    await tx.insert(schema.connections).values({
      id: connectionId,
      workspaceId,
      connectorId: CONNECTOR,
      name,
      config: {},
    });
    await tx.insert(schema.connectionState).values({
      connectionId,
      workspaceId,
      pollIntervalSeconds: 300,
    });
  });
  return connectionId;
}

async function catchUp(connectionId: string): Promise<string[]> {
  const [row] = await owner<{ dataset_catch_up: string[] }[]>`
    select dataset_catch_up from connection_state
    where connection_id = ${connectionId}`;
  return row!.dataset_catch_up;
}

async function pendingBackfills(connectionId: string) {
  return owner<{ id: string }[]>`
    select id from jobs where connection_id = ${connectionId}
      and kind = 'connection.backfill' and status = 'pending'`;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  appDb = createDatabase(testDb.appUrl);
  const schedulerUrl = new URL(testDb.adminUrl);
  schedulerUrl.username = "netrics_scheduler";
  schedulerUrl.password = "netrics_scheduler";
  schedulerDb = createDatabase(schedulerUrl.toString());
  owner = createRawSqlClient(testDb.adminUrl, { max: 1 });
  const catalogOwner = createDatabase(testDb.adminUrl, { max: 1 });
  const registry = new ConnectorRegistry();
  registry.register(selectableConnector());
  await syncCatalog(catalogOwner, registry);
  await catalogOwner.$client.end({ timeout: 5 });
  const [user] = await appDb
    .insert(schema.users)
    .values({ email: "selectable@example.com", displayName: "Owner" })
    .returning({ id: schema.users.id });
  workspaceId = await createWorkspace(appDb, {
    name: "Selectable",
    ownerUserId: user!.id,
  });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await appDb?.$client.end({ timeout: 5 }).catch(() => undefined);
  await schedulerDb?.$client.end({ timeout: 5 }).catch(() => undefined);
  await owner?.end({ timeout: 5 }).catch(() => undefined);
});

describe("datasets turned off on a connection (#964)", () => {
  it("are not requested or stored, keep their rows, and are backfilled when turned on again", async () => {
    const connectionId = randomUUID();
    await withWorkspace(appDb, { workspaceId }, async (tx) => {
      await tx.insert(schema.connections).values({
        id: connectionId,
        workspaceId,
        connectorId: CONNECTOR,
        name: "Shop",
        config: {},
      });
      await tx.insert(schema.connectionState).values({
        connectionId,
        workspaceId,
        pollIntervalSeconds: 300,
      });
    });

    // Everything on: the backfill reads and records both datasets.
    requests.length = 0;
    await run("connection.backfill", connectionId);
    expect(requests.every((request) => request.datasets === undefined)).toBe(
      true,
    );
    expect(await rowCount(connectionId, "costs")).toBe(1);
    expect((await state(connectionId)).backfilled_datasets).toEqual({
      orders: 1,
      costs: 1,
    });
    expect(await freshnessStreams(connectionId)).toEqual(["costs", "orders"]);

    // Turned off: the request names only orders; the costs pages the
    // connector returns anyway are dropped; its stored row stays; it
    // leaves the backfill record.
    await setDisabled(connectionId, ["costs"]);
    expect((await state(connectionId)).backfilled_datasets).toEqual({
      orders: 1,
    });
    requests.length = 0;
    await run("connection.sync", connectionId);
    expect(requests.map((request) => request.datasets)).toEqual([["orders"]]);
    expect(await rowCount(connectionId, "orders")).toBe(2);
    expect(await rowCount(connectionId, "costs")).toBe(1);
    // A backfill while it is off neither reads nor records it, and no
    // backfill is queued for it.
    await run("connection.backfill", connectionId);
    expect(await rowCount(connectionId, "costs")).toBe(1);
    expect((await state(connectionId)).backfilled_datasets).toEqual({
      orders: 1,
    });
    await run("connection.sync", connectionId);
    expect(await pendingBackfills(connectionId)).toEqual([]);

    // Turned on again: synced, and one backfill is queued for the history
    // it missed.
    await setDisabled(connectionId, []);
    requests.length = 0;
    await run("connection.sync", connectionId);
    expect(requests.map((request) => request.datasets)).toEqual([undefined]);
    expect(await rowCount(connectionId, "costs")).toBe(2);
    const queued = await pendingBackfills(connectionId);
    expect(queued).toHaveLength(1);
    await run("connection.backfill", connectionId, queued[0]!.id);
    expect((await state(connectionId)).backfilled_datasets).toEqual({
      orders: 1,
      costs: 1,
    });
  });

  it("does not record a dataset turned off while a backfill runs (#964 review)", async () => {
    const connectionId = await seed("Mid-run");
    duringSync = () => setDisabled(connectionId, ["costs"]);
    try {
      await run("connection.backfill", connectionId);
    } finally {
      duringSync = null;
    }
    // The backfill started with both; costs was turned off before it
    // committed, so only orders is recorded and costs is not caught up.
    expect((await state(connectionId)).backfilled_datasets).toEqual({
      orders: 1,
    });
    await setDisabled(connectionId, []);
    await run("connection.sync", connectionId);
    expect(await pendingBackfills(connectionId)).toHaveLength(1);
  });

  it("queues no backfill for a dataset turned off while the run went on (#964 review)", async () => {
    const connectionId = await seed("Off since");
    // Orders were backfilled, costs not: costs' stored rows would ask
    // for a backfill.
    await owner`update connection_state
      set backfilled_datasets = '{"orders": 1}'::jsonb
      where connection_id = ${connectionId}`;
    duringSync = () => setDisabled(connectionId, ["costs"]);
    try {
      await run("connection.sync", connectionId);
    } finally {
      duringSync = null;
    }
    // The run's costs page is not stored either (#1023).
    expect(await rowCount(connectionId, "costs")).toBe(0);
    expect(await pendingBackfills(connectionId)).toEqual([]);
  });

  it("stores nothing of a dataset turned off and emptied while the run went on (#1023)", async () => {
    const connectionId = await seed("Removed mid-run");
    await run("connection.sync", connectionId);
    expect(await rowCount(connectionId, "costs")).toBe(1);
    // The run started with costs on; it is turned off and its data removed
    // before the run stores its pages and receipts.
    duringSync = async () => {
      await setDisabled(connectionId, ["costs"]);
      await withWorkspace(appDb, { workspaceId }, async (tx) => {
        await lockWorkspaceIngestion(tx, workspaceId);
        expect(
          await removeConnectionDatasetData(tx, {
            workspaceId,
            connectionId,
            key: "costs",
          }),
        ).toBe(true);
      });
    };
    try {
      await run("connection.sync", connectionId);
    } finally {
      duringSync = null;
    }
    expect(await rowCount(connectionId, "orders")).toBe(2);
    expect(await rowCount(connectionId, "costs")).toBe(0);
    const [stored] = await owner<
      { generations: number; refreshes: number; published: boolean }[]
    >`
      select (select count(*)::int from data_generations g
          where g.dataset_id = d.id) as generations,
        (select count(*)::int from data_refreshes f
          where f.dataset_id = d.id) as refreshes,
        d.has_published_data as published
      from data_datasets d
      where d.connection_id = ${connectionId} and d.key = 'costs'`;
    expect(stored).toEqual({ generations: 0, refreshes: 0, published: false });
  });

  it("backfills a dataset turned on again on a connection whose record is inferred (#964 review)", async () => {
    const connectionId = await seed("Legacy record");
    // A backfill read both; the record is from before #617 (null), and
    // costs was turned off and on again since.
    await run("connection.backfill", connectionId);
    await owner`update connection_state
      set backfilled_datasets = null, dataset_catch_up = '{costs}'
      where connection_id = ${connectionId}`;
    await owner`update jobs set status = 'succeeded'
      where workspace_id = ${workspaceId} and kind = 'connection.backfill'`;
    await run("connection.sync", connectionId);
    expect(await pendingBackfills(connectionId)).toHaveLength(1);
    expect((await state(connectionId)).backfilled_datasets).toEqual({
      orders: 1,
    });
  });

  it("backfills a dataset turned on again even without stored rows (#964 review)", async () => {
    const connectionId = await seed("Empty costs");
    withholdCosts = true;
    try {
      await setDisabled(connectionId, ["costs"]);
      await run("connection.backfill", connectionId);
      expect(await rowCount(connectionId, "costs")).toBe(0);
      await setDisabled(connectionId, []);
      expect(await catchUp(connectionId)).toEqual(["costs"]);
      // The provider still has no costs rows: nothing is stored, and
      // the catch-up queues one backfill anyway.
      await run("connection.sync", connectionId);
      expect(await rowCount(connectionId, "costs")).toBe(0);
      const queued = await pendingBackfills(connectionId);
      expect(queued).toHaveLength(1);
      const [audit] = await owner<{ metadata: { reason: string } }[]>`
        select metadata from audit_events
        where target = ${connectionId}
          and action = 'connection.backfill_requested'`;
      expect(audit!.metadata.reason).toBe("dataset_turned_on");
      // The backfill records it and clears the catch-up.
      await run("connection.backfill", connectionId, queued[0]!.id);
      expect(await catchUp(connectionId)).toEqual([]);
      expect((await state(connectionId)).backfilled_datasets).toEqual({
        orders: 1,
        costs: 1,
      });
    } finally {
      withholdCosts = false;
    }
  });

  it("keeps the catch-up of a dataset turned off and on again during a backfill (#1023)", async () => {
    const connectionId = await seed("Off and on mid-backfill");
    await run("connection.sync", connectionId);
    // Off while the first page is stored, on again before the run ends.
    twoPages = true;
    duringSync = (request) =>
      setDisabled(connectionId, request.cursor === undefined ? ["costs"] : []);
    try {
      await run("connection.backfill", connectionId);
    } finally {
      duringSync = null;
      twoPages = false;
    }
    // Its first page was not stored: the run does not record it, and the
    // catch-up turning it on asked for stays.
    expect((await state(connectionId)).backfilled_datasets).toEqual({
      orders: 1,
    });
    expect(await catchUp(connectionId)).toEqual(["costs"]);
  });

  it("skips the rest of a refresh whose first page came while the dataset was off, and the run succeeds (#1023)", async () => {
    const connectionId = await seed("Paged refresh");
    twoPages = true;
    pagedCosts = true;
    receiveCosts = true;
    // Off while p0 comes, on again when p1 (after p0) comes.
    duringSync = (request) =>
      setDisabled(connectionId, request.cursor === undefined ? ["costs"] : []);
    try {
      await run("connection.sync", connectionId);
    } finally {
      duringSync = null;
    }
    try {
      // Orders is stored; costs' broken refresh is not, and it waits for
      // its catch-up.
      expect(await rowCount(connectionId, "orders")).toBe(2);
      expect(await rowCount(connectionId, "costs")).toBe(0);
      expect(await catchUp(connectionId)).toEqual(["costs"]);
      // Nor is it received empty: the provider had rows (#1023).
      expect(await generationCount(connectionId, "costs")).toBe(0);
      const [run1] = await owner<{ status: string }[]>`
        select status from sync_runs where connection_id = ${connectionId}
        order by started_at desc limit 1`;
      expect(run1?.status).toBe("succeeded");
      // The next run reads it afresh.
      await run("connection.sync", connectionId);
      expect(await rowCount(connectionId, "costs")).toBe(2);
    } finally {
      twoPages = false;
      pagedCosts = false;
      receiveCosts = false;
    }
  });

  it("still fails a gap in a refresh nothing interrupted, also in a catch-up run (#1023)", async () => {
    const connectionId = await seed("Gap");
    // Off and on again: costs waits for its catch-up.
    await setDisabled(connectionId, ["costs"]);
    await setDisabled(connectionId, []);
    expect(await catchUp(connectionId)).toEqual(["costs"]);
    twoPages = true;
    pagedCosts = true;
    gapCosts = true;
    try {
      await expect(run("connection.sync", connectionId)).rejects.toThrow(
        "dataset_page_out_of_order",
      );
    } finally {
      twoPages = false;
      pagedCosts = false;
      gapCosts = false;
    }
  });

  it("skips the rest of a refresh whose stored page was removed (#1023)", async () => {
    const connectionId = await seed("Removed refresh");
    twoPages = true;
    pagedCosts = true;
    // p0 is stored; before p1 comes, costs is turned off, its data
    // removed, and turned on again.
    duringSync = async (request) => {
      if (request.cursor === undefined) return;
      await setDisabled(connectionId, ["costs"]);
      await withWorkspace(appDb, { workspaceId }, async (tx) => {
        await lockWorkspaceIngestion(tx, workspaceId);
        await removeConnectionDatasetData(tx, {
          workspaceId,
          connectionId,
          key: "costs",
        });
      });
      await setDisabled(connectionId, []);
    };
    try {
      await run("connection.sync", connectionId);
    } finally {
      duringSync = null;
      twoPages = false;
      pagedCosts = false;
    }
    expect(await rowCount(connectionId, "orders")).toBe(2);
    expect(await rowCount(connectionId, "costs")).toBe(0);
  });

  it("checks credentials again when the choice changes on a connection whose check failed (#1023)", async () => {
    const connectionId = await seed("Check again");
    const auth = async () =>
      (
        await owner<{ auth_state: string; next_due_at: Date | null }[]>`
          select auth_state, next_due_at from connection_state
          where connection_id = ${connectionId}`
      )[0]!;
    onlyCosts = true;
    try {
      // Costs off: the check without it fails, and the scheduler skips it.
      await setDisabled(connectionId, ["costs"]);
      await expect(run("connection.sync", connectionId)).rejects.toThrow();
      expect((await auth()).auth_state).toBe("auth_failed");
      // Costs on again: due now with its check to run again, which passes.
      const before = Date.now();
      await setDisabled(connectionId, []);
      const reset = await auth();
      expect(reset.auth_state).toBe("ok");
      expect(reset.next_due_at!.getTime()).toBeLessThanOrEqual(Date.now());
      expect(reset.next_due_at!.getTime()).toBeGreaterThanOrEqual(
        before - 1000,
      );
      await run("connection.sync", connectionId);
      expect((await auth()).auth_state).toBe("ok");
      expect(await rowCount(connectionId, "costs")).toBe(1);
      // A connection whose check is fine keeps its schedule.
      await owner`update connection_state
        set next_due_at = now() + interval '1 hour'
        where connection_id = ${connectionId}`;
      await setDisabled(connectionId, ["orders", "costs"].slice(1));
      expect((await auth()).next_due_at!.getTime()).toBeGreaterThan(
        Date.now() + 30 * 60_000,
      );
    } finally {
      onlyCosts = false;
    }
  });

  it("does not fail a connection on a check of a choice changed meanwhile (#1023)", async () => {
    const connectionId = await seed("Changed during the check");
    onlyCosts = true;
    await setDisabled(connectionId, ["costs"]);
    // The check asks for orders only and fails; costs is turned on again
    // while it runs.
    duringCheck = () => setDisabled(connectionId, []);
    try {
      await expect(run("connection.sync", connectionId)).rejects.toThrow();
    } finally {
      duringCheck = null;
    }
    const [row] = await owner<
      { auth_state: string; next_due_at: Date | null; failures: number }[]
    >`select auth_state, next_due_at, consecutive_failures as failures
      from connection_state where connection_id = ${connectionId}`;
    try {
      expect(row!.auth_state).toBe("ok");
      expect(row!.failures).toBe(0);
      expect(row!.next_due_at!.getTime()).toBeLessThanOrEqual(Date.now());
      // The next sync checks the new choice, and passes.
      await run("connection.sync", connectionId);
      expect(await rowCount(connectionId, "costs")).toBe(1);
    } finally {
      onlyCosts = false;
    }
  });

  it("ignores a stored choice that names a required or unknown dataset", async () => {
    const connectionId = randomUUID();
    await withWorkspace(appDb, { workspaceId }, async (tx) => {
      await tx.insert(schema.connections).values({
        id: connectionId,
        workspaceId,
        connectorId: CONNECTOR,
        name: "Shop 2",
        config: {},
        disabledDatasets: ["orders", "gone"],
      });
      await tx.insert(schema.connectionState).values({
        connectionId,
        workspaceId,
        pollIntervalSeconds: 300,
      });
    });
    requests.length = 0;
    await run("connection.sync", connectionId);
    expect(requests.map((request) => request.datasets)).toEqual([undefined]);
    expect(await rowCount(connectionId, "orders")).toBe(1);
  });
});
