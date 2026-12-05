import { randomUUID } from "node:crypto";

import type { FastifyInstance, InjectOptions } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  connectionDetailResponseSchema,
  connectionResponseSchema,
  errorResponseSchema,
  workspaceListResponseSchema,
} from "@netrics/contracts";
import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Job,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { createDefaultRegistry } from "./connectors.js";
import { loadConfig } from "./env.js";
import { ConnectorRegistry } from "@netrics/connector-runtime";

import { createCredentialKeyring } from "./credentials.js";
import { createJobHandlers } from "./jobs/handlers.js";
import { runSchedulerTick } from "./scheduler.js";
import { syncCatalog } from "./sync/catalog.js";
import { addMemberViaInvitation } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
  type TestDatabase,
} from "./test-db.js";

// A connection's sync interval (#962): set per connection through PATCH,
// within the connector's bounds, and the next sync moves with it without
// queueing more than one sync.

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

const MINUTE = 60_000;

let app: FastifyInstance;
let db: Database;
let schedulerDb: Database;
let admin: Sql;
/** A second owner connection: holds a lock while the code under test runs. */
let locker: Sql;
let owner: Database;
let appEncryptionKey: string;
let workspaceId: string;
const cookies: Record<"owner" | "editor" | "viewer", string> = {
  owner: "",
  editor: "",
  viewer: "",
};

function schedulerUrlOf(testDb: TestDatabase): string {
  const url = new URL(testDb.adminUrl);
  url.username = "netrics_scheduler";
  url.password = "netrics_scheduler";
  return url.toString();
}

function call(
  method: "GET" | "POST" | "PATCH",
  url: string,
  cookie: string,
  payload?: unknown,
): Promise<InjectResponse> {
  const options: InjectOptions = {
    method,
    url,
    headers: { cookie },
    ...(payload !== undefined
      ? { payload: payload as Record<string, unknown> }
      : {}),
  };
  return app.inject(options);
}

async function signUp(email: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { name: email, email, password: "password-12345" },
  });
  expect(response.statusCode).toBe(200);
  const header = response.headers["set-cookie"];
  const all = Array.isArray(header) ? header : [header];
  return all
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
}

const connectionUrl = (id: string) =>
  `/v1/workspaces/${workspaceId}/connections/${id}`;

async function createDemo(): Promise<string> {
  const response = await call(
    "POST",
    `/v1/workspaces/${workspaceId}/connections`,
    cookies.owner,
    { connectorId: "demo", name: "Demo", config: { seed: 1, resources: 1 } },
  );
  expect(response.statusCode, response.body).toBe(200);
  return connectionResponseSchema.parse(response.json()).connection.id;
}

const patch = (id: string, body: unknown, cookie = cookies.editor) =>
  call("PATCH", connectionUrl(id), cookie, body);

async function detail(id: string) {
  const response = await call("GET", connectionUrl(id), cookies.viewer);
  expect(response.statusCode).toBe(200);
  return connectionDetailResponseSchema.parse(response.json()).connection;
}

async function schedule(
  id: string,
  values: {
    lastSuccessAt: Date | null;
    nextDueAt: Date | null;
    pollIntervalSeconds: number;
  },
) {
  await admin`
    update connection_state set
      last_success_at = ${values.lastSuccessAt},
      next_due_at = ${values.nextDueAt},
      poll_interval_seconds = ${values.pollIntervalSeconds}
    where connection_id = ${id}`;
  await admin`
    update connections set sync_interval_seconds = ${
      values.pollIntervalSeconds === 300 ? null : values.pollIntervalSeconds
    } where id = ${id}`;
  // No job waits: the scheduler's dedupe would hide a second enqueue.
  await admin`delete from jobs where connection_id = ${id}`;
}

async function stored(id: string) {
  const [row] = await admin<
    {
      next_due_at: Date | null;
      poll_interval_seconds: number;
      sync_interval_seconds: number | null;
    }[]
  >`
    select s.next_due_at, s.poll_interval_seconds, c.sync_interval_seconds
    from connections c join connection_state s on s.connection_id = c.id
    where c.id = ${id}`;
  return row!;
}

function expectError(response: InjectResponse, status: number, error: string) {
  expect(response.statusCode, response.body).toBe(status);
  expect(errorResponseSchema.parse(response.json()).error).toBe(error);
}

/** Within a few seconds of the expected instant (the request's clock). */
function expectNear(actual: Date | null, expected: number) {
  expect(actual).not.toBeNull();
  expect(Math.abs(actual!.getTime() - expected)).toBeLessThan(5_000);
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
  schedulerDb = createDatabase(schedulerUrlOf(testDb));
  admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  locker = createRawSqlClient(testDb.adminUrl, { max: 1 });
  owner = createDatabase(testDb.adminUrl);
  appEncryptionKey = config.appEncryptionKey;
  app = await buildApp(config, {
    db,
    authService: createAuthService(config, db, {
      logger: pino({ level: "silent" }),
    }),
    registry: createDefaultRegistry(),
    checkDb: async () => true,
  });
  cookies.owner = await signUp("interval-owner@example.com");
  cookies.editor = await signUp("interval-editor@example.com");
  cookies.viewer = await signUp("interval-viewer@example.com");
  const bootstrapped = await call("POST", "/v1/bootstrap", cookies.owner, {
    workspaceName: "Intervals",
  });
  expect(bootstrapped.statusCode).toBe(200);
  workspaceId = workspaceListResponseSchema.parse(
    (await call("GET", "/v1/workspaces", cookies.owner)).json(),
  ).workspaces[0]!.id;
  for (const [email, role] of [
    ["interval-editor@example.com", "editor"],
    ["interval-viewer@example.com", "viewer"],
  ] as const) {
    const added = await addMemberViaInvitation(
      app,
      db,
      cookies.owner,
      workspaceId,
      email,
      role,
    );
    expect(added.statusCode).toBe(200);
  }
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.close();
  await db?.$client.end({ timeout: 5 }).catch(() => undefined);
  await schedulerDb?.$client.end({ timeout: 5 }).catch(() => undefined);
  await admin?.end({ timeout: 5 }).catch(() => undefined);
  await locker?.end({ timeout: 5 }).catch(() => undefined);
  await owner?.$client.end({ timeout: 5 }).catch(() => undefined);
});

/**
 * Runs `work` while `locker` holds what `hold` locked and wrote
 * (uncommitted); once `work` waits for a lock (or finished without one),
 * `then` runs in the same transaction, which then commits. Returns what
 * `work` returned.
 */
async function whileLocked<T>(
  hold: (tx: Sql) => Promise<unknown>,
  work: () => Promise<T>,
  then: (tx: Sql) => Promise<unknown> = async () => undefined,
): Promise<T> {
  let running!: Promise<T>;
  await locker.begin(async (tx) => {
    await hold(tx as unknown as Sql);
    let done = false;
    running = work().finally(() => {
      done = true;
    });
    running.catch(() => undefined);
    const deadline = Date.now() + 10_000;
    while (!done && Date.now() < deadline) {
      const [row] = await admin<{ n: number }[]>`
        select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`;
      if (row!.n > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await then(tx as unknown as Sql);
  });
  return running;
}

/**
 * `whileLocked` with an interval change held: the connection's choice (when
 * given) and then its state row, in the order the API writes them.
 */
function whileStateLocked<T>(
  id: string,
  held: { pollIntervalSeconds: number; nextDueAt?: Date; chosen?: number },
  work: () => Promise<T>,
): Promise<T> {
  return whileLocked(async (tx) => {
    if (held.chosen !== undefined)
      await tx`update connections set sync_interval_seconds = ${held.chosen}
        where id = ${id}`;
    await tx`
      update connection_state set
        poll_interval_seconds = ${held.pollIntervalSeconds},
        next_due_at = coalesce(${held.nextDueAt ?? null}::timestamptz, next_due_at)
      where connection_id = ${id}`;
  }, work);
}

/** The demo connector at a lower minimum (a newer bundle lowered it). */
function loweredRegistry(seconds: number): ConnectorRegistry {
  const registry = new ConnectorRegistry();
  for (const { connector } of createDefaultRegistry().list())
    registry.register(
      connector.manifest.id === "demo"
        ? (Object.assign(
            Object.create(Object.getPrototypeOf(connector) as object),
            connector,
            {
              manifest: {
                ...connector.manifest,
                minRefreshIntervalSeconds: seconds,
              },
            },
          ) as typeof connector)
        : connector,
    );
  return registry;
}

/** Runs one engine pass for the connection, like a claimed worker job. */
async function runEngine(
  id: string,
  registry: ConnectorRegistry = createDefaultRegistry(),
): Promise<void> {
  const handlers = createJobHandlers({
    registry,
    credentialKeyring: createCredentialKeyring(appEncryptionKey),
  });
  const job: Job = {
    id: randomUUID(),
    kind: "connection.sync",
    workspaceId,
    connectionId: id,
    payload: { workspace_id: workspaceId, connection_id: id },
    runAt: new Date(),
    attempts: 0,
    maxAttempts: 8,
    status: "running",
    lockedBy: "test",
    lockedAt: new Date(),
    lastError: null,
    idempotencyKey: null,
    createdAt: new Date(),
  };
  await handlers["connection.sync"]!({
    job,
    appDb: db,
    schedulerDb: db,
    logger: pino({ level: "silent" }),
  });
}

describe("connection sync interval (#962)", () => {
  it("shows the bounds and the default on the connection", async () => {
    const id = await createDemo();
    const connection = await detail(id);
    expect(connection.syncInterval).toEqual({
      chosenSeconds: null,
      defaultSeconds: 300,
      minSeconds: 300,
      maxSeconds: 7 * 24 * 3600,
      belowMinimum: false,
    });
    expect(connection.state.pollIntervalSeconds).toBe(300);
  });

  it("is set by an editor, stored as the connection's own and audited", async () => {
    const id = await createDemo();
    const response = await patch(id, { syncIntervalSeconds: 3600 });
    expect(response.statusCode, response.body).toBe(200);
    const { connection } = connectionResponseSchema.parse(response.json());
    expect(connection.state.pollIntervalSeconds).toBe(3600);
    expect(connection.syncInterval?.chosenSeconds).toBe(3600);
    expect(await stored(id)).toMatchObject({
      poll_interval_seconds: 3600,
      sync_interval_seconds: 3600,
    });
    expect((await detail(id)).state.pollIntervalSeconds).toBe(3600);
    const [audit] = await admin<{ metadata: Record<string, unknown> }[]>`
      select metadata from audit_events
      where action = 'connection.updated' and target = ${id}`;
    expect(audit!.metadata).toEqual({
      connectorId: "demo",
      changed: ["syncInterval"],
      syncInterval: { fromSeconds: 300, toSeconds: 3600, chosenSeconds: 3600 },
    });
  });

  it("returns to the default", async () => {
    const id = await createDemo();
    expect((await patch(id, { syncIntervalSeconds: 7200 })).statusCode).toBe(
      200,
    );
    const response = await patch(id, { syncIntervalSeconds: null });
    expect(response.statusCode, response.body).toBe(200);
    const { connection } = connectionResponseSchema.parse(response.json());
    expect(connection.state.pollIntervalSeconds).toBe(300);
    expect(connection.syncInterval?.chosenSeconds).toBeNull();
    expect((await stored(id)).sync_interval_seconds).toBeNull();
  });

  it("refuses intervals outside the bounds and changes nothing", async () => {
    const id = await createDemo();
    const before = await stored(id);
    expectError(
      await patch(id, { syncIntervalSeconds: 60 }),
      400,
      "sync_interval_too_short",
    );
    expectError(
      await patch(id, { syncIntervalSeconds: 7 * 24 * 3600 + 60 }),
      400,
      "sync_interval_too_long",
    );
    // A name with a refused interval is not saved either.
    expectError(
      await patch(id, { name: "Renamed", syncIntervalSeconds: 299 }),
      400,
      "sync_interval_too_short",
    );
    expect(await stored(id)).toEqual(before);
    expect((await detail(id)).name).toBe("Demo");
  });

  it("needs connections:update", async () => {
    const id = await createDemo();
    expectError(
      await patch(id, { syncIntervalSeconds: 3600 }, cookies.viewer),
      403,
      "forbidden",
    );
    expect((await stored(id)).poll_interval_seconds).toBe(300);
  });

  it("pushes the next sync out when the interval gets longer", async () => {
    const id = await createDemo();
    const last = Date.now() - 2 * MINUTE;
    await schedule(id, {
      lastSuccessAt: new Date(last),
      nextDueAt: new Date(last + 5 * MINUTE),
      pollIntervalSeconds: 300,
    });
    const response = await patch(id, { syncIntervalSeconds: 3600 });
    expect(response.statusCode, response.body).toBe(200);
    expectNear((await stored(id)).next_due_at, last + 60 * MINUTE);
    const { connection } = connectionResponseSchema.parse(response.json());
    expectNear(new Date(connection.state.nextDueAt!), last + 60 * MINUTE);
  });

  it("brings the next sync in when the interval gets shorter", async () => {
    const id = await createDemo();
    const last = Date.now() - 5 * MINUTE;
    await schedule(id, {
      lastSuccessAt: new Date(last),
      nextDueAt: new Date(last + 60 * MINUTE),
      pollIntervalSeconds: 3600,
    });
    expect((await patch(id, { syncIntervalSeconds: 900 })).statusCode).toBe(
      200,
    );
    expectNear((await stored(id)).next_due_at, last + 15 * MINUTE);
  });

  it("queues one sync, not a burst, when the last success is older than the new interval", async () => {
    const id = await createDemo();
    const last = Date.now() - 3 * 60 * MINUTE;
    await schedule(id, {
      lastSuccessAt: new Date(last),
      nextDueAt: new Date(Date.now() + 3 * 60 * MINUTE),
      pollIntervalSeconds: 6 * 3600,
    });
    expect((await patch(id, { syncIntervalSeconds: 900 })).statusCode).toBe(
      200,
    );
    // Due now: not one sync per missed 15-minute slot.
    expectNear((await stored(id)).next_due_at, Date.now());
    const first = await runSchedulerTick(schedulerDb, new Date());
    expect(first.ran).toBe(true);
    const again = await runSchedulerTick(schedulerDb, new Date());
    expect(again.enqueued).toBe(0);
    const jobs = await admin<{ n: number }[]>`
      select count(*)::int as n from jobs
      where connection_id = ${id} and kind = 'connection.sync'`;
    expect(jobs[0]!.n).toBe(1);
    // The scheduler planned the next one with the new interval.
    expectNear((await stored(id)).next_due_at, Date.now() + 15 * MINUTE);
  });

  it("keeps an earlier planned sync when the interval gets longer", async () => {
    const id = await createDemo();
    const last = Date.now() - 2 * MINUTE;
    // Due before the old interval would have it (freshness or a retry).
    const early = new Date(Date.now() + MINUTE);
    await schedule(id, {
      lastSuccessAt: new Date(last),
      nextDueAt: early,
      pollIntervalSeconds: 900,
    });
    expect((await patch(id, { syncIntervalSeconds: 3600 })).statusCode).toBe(
      200,
    );
    expect((await stored(id)).next_due_at?.getTime()).toBe(early.getTime());
  });

  it("leaves an unscheduled or never-synced connection's next sync alone", async () => {
    const id = await createDemo();
    const due = new Date(Date.now() - MINUTE);
    await schedule(id, {
      lastSuccessAt: null,
      nextDueAt: due,
      pollIntervalSeconds: 300,
    });
    expect((await patch(id, { syncIntervalSeconds: 3600 })).statusCode).toBe(
      200,
    );
    expect((await stored(id)).next_due_at?.getTime()).toBe(due.getTime());
    await schedule(id, {
      lastSuccessAt: new Date(),
      nextDueAt: null,
      pollIntervalSeconds: 300,
    });
    expect((await patch(id, { syncIntervalSeconds: 3600 })).statusCode).toBe(
      200,
    );
    expect((await stored(id)).next_due_at).toBeNull();
  });
  it("finishes a run with the interval changed while it ran (#962 review, P1)", async () => {
    const id = await createDemo();
    await schedule(id, {
      lastSuccessAt: new Date(Date.now() - 10 * MINUTE),
      nextDueAt: new Date(Date.now() - MINUTE),
      pollIntervalSeconds: 300,
    });
    // The run reads 300; the change to an hour commits before it finishes.
    await whileStateLocked(
      id,
      { pollIntervalSeconds: 3600, chosen: 3600 },
      () => runEngine(id),
    );
    const state = await stored(id);
    expect(state.poll_interval_seconds).toBe(3600);
    expectNear(state.next_due_at, Date.now() + 60 * MINUTE);
  });

  it("leaves a due row another transaction holds to the next tick (#962 review)", async () => {
    const id = await createDemo();
    await schedule(id, {
      lastSuccessAt: new Date(Date.now() - 10 * MINUTE),
      nextDueAt: new Date(Date.now() - MINUTE),
      pollIntervalSeconds: 300,
    });
    // An interval change moves it an hour out while the tick runs.
    const changed = new Date(Date.now() + 60 * MINUTE);
    await whileStateLocked(
      id,
      { pollIntervalSeconds: 3600, nextDueAt: changed },
      () => runSchedulerTick(schedulerDb, new Date()),
    );
    expect((await stored(id)).next_due_at?.getTime()).toBe(changed.getTime());
    const [jobs] = await admin<{ n: number }[]>`
      select count(*)::int as n from jobs
      where connection_id = ${id} and kind = 'connection.sync'`;
    expect(jobs!.n).toBe(0);
  });

  it("does not bring the next sync before an active rate limit's reset (#962 review)", async () => {
    const id = await createDemo();
    const last = Date.now() - 5 * MINUTE;
    await schedule(id, {
      lastSuccessAt: new Date(last),
      nextDueAt: new Date(Date.now() + 40 * MINUTE),
      pollIntervalSeconds: 3600,
    });
    const reset = new Date(Date.now() + 40 * MINUTE);
    await admin`update connection_state set rate_limited_until = ${reset}
      where connection_id = ${id}`;
    expect((await patch(id, { syncIntervalSeconds: 900 })).statusCode).toBe(
      200,
    );
    expect((await stored(id)).next_due_at?.getTime()).toBe(reset.getTime());
  });

  it("keeps a provider's expected publication when the interval gets longer (#962 review)", async () => {
    // Apple Ads: at most every 6 hours, a periodic stream of its own.
    const [row] = await admin<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, config)
      values (${workspaceId}, 'apple-ads', 'Ads', '{}'::jsonb)
      returning id`;
    const id = row!.id;
    const last = Date.now() - 2 * MINUTE;
    await admin`
      insert into connection_state (connection_id, workspace_id,
        last_success_at, next_due_at, poll_interval_seconds)
      values (${id}, ${workspaceId}, ${new Date(last)},
        ${new Date(last + 6 * 60 * MINUTE)}, ${6 * 3600})`;
    // The provider publishes from 20 minutes on.
    await admin`
      insert into connection_freshness (workspace_id, connection_id, stream,
        resource, expected_from, next_expected_at, checked_at)
      values (${workspaceId}, ${id}, 'ads', '',
        ${new Date(Date.now() + 20 * MINUTE)},
        ${new Date(Date.now() + 40 * MINUTE)}, ${new Date(last)})`;
    const response = await patch(id, { syncIntervalSeconds: 12 * 3600 });
    expect(response.statusCode, response.body).toBe(200);
    // The expected period plus its grace, not 12 hours.
    expectNear((await stored(id)).next_due_at, Date.now() + 30 * MINUTE);
  });

  it("plans no expected publication of a stream turned off (#964 review)", async () => {
    // Google Play with its earnings turned off: the earnings stream's
    // stored row is from before and plans nothing.
    const [row] = await admin<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, config,
        disabled_datasets)
      values (${workspaceId}, 'google-play', 'Play', '{}'::jsonb,
        '{earning_rows}')
      returning id`;
    const id = row!.id;
    const last = Date.now() - 2 * MINUTE;
    await admin`
      insert into connection_state (connection_id, workspace_id,
        last_success_at, next_due_at, poll_interval_seconds)
      values (${id}, ${workspaceId}, ${new Date(last)},
        ${new Date(last + 6 * 60 * MINUTE)}, ${6 * 3600})`;
    await admin`
      insert into connection_freshness (workspace_id, connection_id, stream,
        resource, expected_from, next_expected_at, checked_at)
      values (${workspaceId}, ${id}, 'earnings', '',
        ${new Date(Date.now() + 20 * MINUTE)},
        ${new Date(Date.now() + 40 * MINUTE)}, ${new Date(last)})`;
    const response = await patch(id, { syncIntervalSeconds: 12 * 3600 });
    expect(response.statusCode, response.body).toBe(200);
    // 12 hours after the last success, not the earnings' publication.
    expectNear((await stored(id)).next_due_at, last + 12 * 60 * MINUTE);
  });

  it("audits the interval the state row had under its lock (#962 review)", async () => {
    const id = await createDemo();
    // Another change to 15 minutes commits while this one waits.
    const response = await whileStateLocked(
      id,
      { pollIntervalSeconds: 900 },
      () => patch(id, { syncIntervalSeconds: 3600 }),
    );
    expect(response.statusCode, response.body).toBe(200);
    const [audit] = await admin<{ metadata: Record<string, unknown> }[]>`
      select metadata from audit_events
      where action = 'connection.updated' and target = ${id}`;
    expect(audit!.metadata).toMatchObject({
      syncInterval: { fromSeconds: 900, toSeconds: 3600 },
    });
  });

  it("raises an interval a newer connector minimum no longer allows, and says so (#962 review)", async () => {
    const id = await createDemo();
    // Chosen under an older demo connector that allowed a minute.
    await schedule(id, {
      lastSuccessAt: new Date(Date.now() - 10 * MINUTE),
      nextDueAt: new Date(Date.now() - MINUTE),
      pollIntervalSeconds: 60,
    });
    await admin`update connections set sync_interval_seconds = 60
      where id = ${id}`;
    const connection = await detail(id);
    expect(connection.syncInterval).toMatchObject({
      chosenSeconds: 60,
      minSeconds: 300,
      belowMinimum: true,
    });
    // The deployment's catalog sync raises it ...
    await syncCatalog(owner, createDefaultRegistry());
    expect((await stored(id)).poll_interval_seconds).toBe(300);
    // ... and so does a run that finds it below the minimum.
    await admin`update connection_state set poll_interval_seconds = 60
      where connection_id = ${id}`;
    await runEngine(id);
    const state = await stored(id);
    expect(state.poll_interval_seconds).toBe(300);
    expectNear(state.next_due_at, Date.now() + 5 * MINUTE);
    expect((await stored(id)).sync_interval_seconds).toBe(60);
  });
  it("queues no sync, and deadlocks with nothing, while a version update holds the connection (#962 review)", async () => {
    const id = await createDemo();
    await schedule(id, {
      lastSuccessAt: new Date(Date.now() - 10 * MINUTE),
      nextDueAt: new Date(Date.now() - MINUTE),
      pollIntervalSeconds: 300,
    });
    // A custom API version update: the connection row, then its state.
    const result = await whileLocked(
      (tx) => tx`select id from connections where id = ${id} for update`,
      () => runSchedulerTick(schedulerDb, new Date()),
      (tx) => tx`update connection_state set poll_interval_seconds = 3600,
        next_due_at = now() where connection_id = ${id}`,
    );
    expect(result.ran).toBe(true);
    const [jobs] = await admin<{ n: number }[]>`
      select count(*)::int as n from jobs
      where connection_id = ${id} and kind = 'connection.sync'`;
    expect(jobs!.n).toBe(0);
    expect((await stored(id)).poll_interval_seconds).toBe(3600);
  });

  it("gives a connection its choice back when a connector's minimum is lowered again (#962 review)", async () => {
    const id = await createDemo();
    // Two minutes chosen under a bundle that allowed it, then raised to 5.
    await schedule(id, {
      lastSuccessAt: new Date(Date.now() - 10 * MINUTE),
      nextDueAt: new Date(Date.now() + MINUTE),
      pollIntervalSeconds: 300,
    });
    await admin`update connections set sync_interval_seconds = 120
      where id = ${id}`;
    // The catalog sync of a bundle with a one-minute minimum ...
    await syncCatalog(owner, loweredRegistry(60));
    expect((await stored(id)).poll_interval_seconds).toBe(120);
    // ... and a run under it.
    await admin`update connection_state set poll_interval_seconds = 300
      where connection_id = ${id}`;
    await runEngine(id, loweredRegistry(60));
    const state = await stored(id);
    expect(state.poll_interval_seconds).toBe(120);
    expectNear(state.next_due_at, Date.now() + 2 * MINUTE);
  });

  it("plans a longer interval from freshness rows committed while it waited for the state row (#962 review)", async () => {
    const [row] = await admin<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, config)
      values (${workspaceId}, 'apple-ads', 'Ads late', '{}'::jsonb)
      returning id`;
    const id = row!.id;
    const last = Date.now() - 2 * MINUTE;
    await admin`
      insert into connection_state (connection_id, workspace_id,
        last_success_at, next_due_at, poll_interval_seconds)
      values (${id}, ${workspaceId}, ${new Date(last)},
        ${new Date(last + 6 * 60 * MINUTE)}, ${6 * 3600})`;
    // A run commits the provider's expected publication while the change
    // waits for the state row.
    const response = await whileLocked(
      async (tx) => {
        await tx`update connection_state set cursor = 'run'
          where connection_id = ${id}`;
        await tx`
          insert into connection_freshness (workspace_id, connection_id,
            stream, resource, expected_from, next_expected_at, checked_at)
          values (${workspaceId}, ${id}, 'ads', '',
            ${new Date(Date.now() + 20 * MINUTE)},
            ${new Date(Date.now() + 40 * MINUTE)}, ${new Date(last)})`;
      },
      () => patch(id, { syncIntervalSeconds: 12 * 3600 }),
    );
    expect(response.statusCode, response.body).toBe(200);
    expectNear((await stored(id)).next_due_at, Date.now() + 30 * MINUTE);
  });
});
