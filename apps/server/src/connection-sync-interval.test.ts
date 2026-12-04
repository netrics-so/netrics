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
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { createDefaultRegistry } from "./connectors.js";
import { loadConfig } from "./env.js";
import { runSchedulerTick } from "./scheduler.js";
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
});

describe("connection sync interval (#962)", () => {
  it("shows the bounds and the default on the connection", async () => {
    const id = await createDemo();
    const connection = await detail(id);
    expect(connection.syncInterval).toEqual({
      chosenSeconds: null,
      defaultSeconds: 300,
      minSeconds: 300,
      maxSeconds: 7 * 24 * 3600,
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
});
