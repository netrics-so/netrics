import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";

import type { FastifyInstance, InjectOptions } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createPairingResponseSchema,
  dashboardResponseSchema,
  deviceDashboardResponseSchema,
  deviceResponseSchema,
  pollPairingResponseSchema,
  workspaceResponseSchema,
} from "@netrics/contracts";
import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import {
  createScreenChanges,
  postgresScreenChangeSource,
  SCREENS_CHANNEL,
  type ScreenChangeSource,
  type ScreenChanges,
} from "./devices/screen-changes.js";
import {
  beforeDeadline,
  claimHold,
  type DeviceHold,
} from "./routes/devices.js";
import { loadConfig } from "./env.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Live screens (#789, ADR 0031): a payload request with `?wait=` and a
// current ETag waits for a change of its workspace, which the database
// notifies (migration 0100), and answers 200 as soon as the payload
// changed. Clients that do not ask keep the plain poll.

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

let app: FastifyInstance;
/** The same server without a listener: never waits. */
let pollingApp: FastifyInstance;
let db: Database;
/** A pool of one: a waiting request must not hold it. */
let tinyDb: Database;
let tinyApp: FastifyInstance;
let admin: Sql;
let changes: ScreenChanges;
let tinyChanges: ScreenChanges;
let owner: string;
let stranger: string;
let workspaceId: string;
let otherWorkspaceId: string;
let clientCounter = 0;
/** A server whose change feed and pool are traced (#789 review). */
let tracedApp: FastifyInstance;
let tracedDb: Database;
let tracedUrl: string;
/** Generation reads, waits and database statements, in order. */
const trace: string[] = [];
/** A server whose change feed the test drives (no database NOTIFY). */
let gatedApp: FastifyInstance;
/** Notifies a change of a workspace to `gatedApp`, as the database would. */
let notifyGated: (workspaceId: string) => void = () => undefined;
/** Callbacks for the next wait `gatedApp` starts (its first build is done). */
const gatedWaits: Array<() => void> = [];
/** Resolves when a request to `gatedApp` starts to wait. */
function nextGatedWait(): Promise<void> {
  return new Promise((resolve) => gatedWaits.push(resolve));
}

function call(
  target: FastifyInstance,
  method: "GET" | "POST" | "PATCH" | "PUT",
  url: string,
  options: {
    cookie?: string;
    payload?: unknown;
    headers?: Record<string, string>;
    ip?: string;
  } = {},
): Promise<InjectResponse> {
  const inject: InjectOptions = {
    method,
    url,
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...options.headers,
    },
    ...(options.ip ? { remoteAddress: options.ip } : {}),
    ...(options.payload !== undefined
      ? { payload: options.payload as Record<string, unknown> }
      : {}),
  };
  return target.inject(inject);
}

async function signUp(email: string): Promise<string> {
  const response = await call(app, "POST", "/api/auth/sign-up/email", {
    payload: { name: email, email, password: "password-12345" },
  });
  expect(response.statusCode).toBe(200);
  const header = response.headers["set-cookie"];
  const cookies = Array.isArray(header) ? header : [header];
  return cookies
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
}

async function newWorkspace(cookie: string): Promise<string> {
  const response = await call(app, "POST", "/v1/workspaces", {
    cookie,
    payload: { name: "Live screens" },
  });
  return workspaceResponseSchema.parse(response.json()).workspace.id;
}

async function newDashboard(cookie: string, workspace: string, name: string) {
  const response = await call(
    app,
    "POST",
    `/v1/workspaces/${workspace}/dashboards`,
    { cookie, payload: { name } },
  );
  expect(response.statusCode).toBe(200);
  return dashboardResponseSchema.parse(response.json()).dashboard;
}

/** A Studio save: the dashboard under a new name. */
async function rename(
  cookie: string,
  workspace: string,
  dashboard: { id: string; version: number },
  name: string,
) {
  const response = await call(
    app,
    "PUT",
    `/v1/workspaces/${workspace}/dashboards/${dashboard.id}`,
    {
      cookie,
      payload: {
        version: dashboard.version,
        name,
        projectId: null,
        tiles: [],
      },
    },
  );
  expect(response.statusCode).toBe(200);
  return dashboardResponseSchema.parse(response.json()).dashboard;
}

async function pair(
  cookie: string,
  workspace: string,
  dashboardId: string | null,
) {
  clientCounter += 1;
  const started = await call(app, "POST", "/v1/device/pairings", {
    ip: `203.0.113.${clientCounter}`,
  });
  const pairing = createPairingResponseSchema.parse(started.json());
  const approved = await call(
    app,
    "POST",
    `/v1/workspaces/${workspace}/devices/approve`,
    {
      cookie,
      payload: { code: pairing.code, name: "Live TV", dashboardId },
    },
  );
  const { device } = deviceResponseSchema.parse(approved.json());
  const polled = await call(app, "POST", "/v1/device/pairings/poll", {
    payload: { pairingId: pairing.pairingId, pollSecret: pairing.pollSecret },
  });
  const result = pollPairingResponseSchema.parse(polled.json());
  if (result.status !== "approved") throw new Error("not approved");
  return { device, token: result.credentials.accessToken };
}

function getDashboard(
  target: FastifyInstance,
  token: string,
  options: { etag?: string; wait?: number } = {},
) {
  return call(
    target,
    "GET",
    `/v1/device/dashboard${options.wait !== undefined ? `?wait=${options.wait}` : ""}`,
    {
      headers: {
        authorization: `Bearer ${token}`,
        ...(options.etag ? { "if-none-match": options.etag } : {}),
      },
    },
  );
}

async function current(token: string): Promise<string> {
  const response = await getDashboard(app, token);
  expect(response.statusCode).toBe(200);
  return response.headers.etag as string;
}

/**
 * Resolves once `target` has heard every notification sent before this
 * call: a marker notified now arrives after them, as one LISTEN connection
 * hears them in commit order. A case that times a wait starts after it, so
 * a late notification of its own setup (a dashboard made, a screen paired)
 * cannot wake the wait: with less than LIVE_REBUILD_MIN_MS left that wake
 * answered 304 early, after 300 ms instead of 1 s on a busy machine.
 */
async function untilHeard(target: ScreenChanges) {
  const marker = randomUUID();
  const before = target.generation(marker);
  await admin`select pg_notify(${SCREENS_CHANNEL}, ${marker})`;
  for (let tries = 0; target.generation(marker) === before; tries++) {
    // Within the case's 5 s limit, so a stall fails with this message.
    if (tries > 120) throw new Error("the marker notification did not arrive");
    await sleep(25);
  }
}

/** Resolves once `changes` listens. */
async function live(target: ScreenChanges) {
  for (let tries = 0; !target.isLive(); tries++) {
    if (tries > 200) throw new Error("the listener did not connect");
    await sleep(50);
  }
}

/** Milliseconds `promise` took. */
async function timed<T>(promise: Promise<T>): Promise<[T, number]> {
  const start = Date.now();
  const value = await promise;
  return [value, Date.now() - start];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  const testDb = await createTestDatabase();
  const config = loadConfig({
    DATABASE_URL: testDb.appUrl,
    LOG_LEVEL: "silent",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
  });
  db = createDatabase(testDb.appUrl);
  tinyDb = createDatabase(testDb.appUrl, { max: 1 });
  const authService = createAuthService(config, db, {
    logger: pino({ level: "silent" }),
  });
  changes = createScreenChanges(postgresScreenChangeSource(testDb.appUrl));
  tinyChanges = createScreenChanges(postgresScreenChangeSource(testDb.appUrl));
  // The default payload memo (30 s): a notified change must bypass it.
  app = await buildApp(config, {
    db,
    authService,
    checkDb: async () => true,
    screenChanges: changes,
  });
  pollingApp = await buildApp(config, {
    db,
    authService,
    checkDb: async () => true,
  });
  tinyApp = await buildApp(config, {
    db: tinyDb,
    authService,
    checkDb: async () => true,
    screenChanges: tinyChanges,
  });
  admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  owner = await signUp("live-owner@example.com");
  stranger = await signUp("live-stranger@example.com");
  workspaceId = await newWorkspace(owner);
  otherWorkspaceId = await newWorkspace(stranger);
  await live(changes);
  await live(tinyChanges);
  const tracedInner = createScreenChanges(
    postgresScreenChangeSource(testDb.appUrl),
  );
  const traced: ScreenChanges = {
    isLive: () => tracedInner.isLive(),
    generation: (id) => {
      trace.push("generation");
      return tracedInner.generation(id);
    },
    wait: (...args) => {
      trace.push("wait");
      return tracedInner.wait(...args);
    },
    close: () => tracedInner.close(),
  };
  tracedDb = createDatabase(testDb.appUrl, {
    onQuery: (query) => trace.push(`sql:${query}`),
  });
  tracedApp = await buildApp(config, {
    db: tracedDb,
    authService,
    checkDb: async () => true,
    screenChanges: traced,
  });
  await live(tracedInner);
  tracedUrl = await tracedApp.listen({ port: 0, host: "127.0.0.1" });
  const gatedSource: ScreenChangeSource = {
    start({ onChange, onUp }) {
      notifyGated = onChange;
      onUp();
      return async () => undefined;
    },
  };
  gatedApp = await buildApp(config, {
    db,
    authService,
    checkDb: async () => true,
    screenChanges: ((): ScreenChanges => {
      const hub = createScreenChanges(gatedSource, { settleMs: 0 });
      return {
        isLive: () => hub.isLive(),
        generation: (id) => hub.generation(id),
        wait: (...args) => {
          for (const started of gatedWaits.splice(0)) started();
          return hub.wait(...args);
        },
        close: () => hub.close(),
      };
    })(),
  });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.close();
  await pollingApp?.close();
  await tinyApp?.close();
  await tracedApp?.close();
  await gatedApp?.close();
  await tracedDb?.$client.end({ timeout: 5 }).catch(() => undefined);
  await db?.$client.end({ timeout: 5 }).catch(() => undefined);
  await tinyDb?.$client.end({ timeout: 5 }).catch(() => undefined);
  await admin?.end({ timeout: 5 }).catch(() => undefined);
});

describe("live screens", () => {
  it("keeps the plain poll for clients that do not ask to wait", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Plain wall");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    const [response, ms] = await timed(getDashboard(app, token, { etag }));
    expect(response.statusCode).toBe(304);
    expect(ms).toBeLessThan(2000);
    expect(response.headers["netrics-wait"]).toBeUndefined();
    expect(response.headers.etag).toBe(etag);
    // wait=0 is no wait either.
    const zero = await getDashboard(app, token, { etag, wait: 0 });
    expect(zero.statusCode).toBe(304);
    expect(zero.headers["netrics-wait"]).toBeUndefined();
  });

  it("answers at once when the ETag is not current, confirming the wait", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Fresh wall");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const [response, ms] = await timed(
      getDashboard(app, token, { etag: '"old"', wait: 20 }),
    );
    expect(response.statusCode).toBe(200);
    expect(ms).toBeLessThan(2000);
    expect(response.headers["netrics-wait"]).toBe("20");
    expect(
      deviceDashboardResponseSchema.parse(response.json()).dashboard,
    ).toEqual({ id: dashboard.id, name: "Fresh wall" });
  });

  it("caps the wait and answers 304 when nothing changed", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Quiet wall");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    await untilHeard(changes);
    const [response, ms] = await timed(
      getDashboard(app, token, { etag, wait: 1 }),
    );
    expect(response.statusCode).toBe(304);
    expect(response.headers["netrics-wait"]).toBe("1");
    expect(ms).toBeGreaterThanOrEqual(900);
    expect(ms).toBeLessThan(5000);
    // More than the cap is granted as the cap.
    const capped = getDashboard(app, token, { etag, wait: 9999 });
    await sleep(100);
    await rename(owner, workspaceId, dashboard, "Quiet wall, renamed");
    const answered = await capped;
    expect(answered.headers["netrics-wait"]).toBe("25");
  });

  it("answers a waiting screen within a moment of a Studio save", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Lobby");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    const waiting = timed(getDashboard(app, token, { etag, wait: 20 }));
    await sleep(300);
    const saved = Date.now();
    await rename(owner, workspaceId, dashboard, "Lobby, live");
    const [response, ms] = await waiting;
    expect(response.statusCode).toBe(200);
    expect(response.headers["netrics-wait"]).toBe("20");
    expect(response.headers.etag).not.toBe(etag);
    expect(
      deviceDashboardResponseSchema.parse(response.json()).dashboard,
    ).toEqual({ id: dashboard.id, name: "Lobby, live" });
    // Within a few seconds of the save, not at the end of the wait.
    expect(Date.now() - saved).toBeLessThan(3000);
    expect(ms).toBeLessThan(10_000);
  });

  it("answers a reassignment and a revocation", async () => {
    const first = await newDashboard(owner, workspaceId, "First");
    const second = await newDashboard(owner, workspaceId, "Second");
    const { device, token } = await pair(owner, workspaceId, first.id);
    const etag = await current(token);
    const waiting = getDashboard(app, token, { etag, wait: 20 });
    await sleep(300);
    const moved = await call(
      app,
      "PATCH",
      `/v1/workspaces/${workspaceId}/devices/${device.id}`,
      { cookie: owner, payload: { dashboardId: second.id } },
    );
    expect(moved.statusCode).toBe(200);
    const response = await waiting;
    expect(response.statusCode).toBe(200);
    expect(
      deviceDashboardResponseSchema.parse(response.json()).dashboard,
    ).toEqual({ id: second.id, name: "Second" });

    const next = response.headers.etag as string;
    const revoking = timed(getDashboard(app, token, { etag: next, wait: 20 }));
    await sleep(300);
    const revoked = await call(
      app,
      "POST",
      `/v1/workspaces/${workspaceId}/devices/${device.id}/revoke`,
      { cookie: owner },
    );
    expect(revoked.statusCode).toBe(200);
    const [gone, ms] = await revoking;
    expect(gone.statusCode).toBe(401);
    expect(ms).toBeLessThan(10_000);
  });

  it("answers new data a finished sync recorded, past the payload memo", async () => {
    const [connection] = await admin`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'demo', 'Demo') returning id`;
    const connectionId = connection!.id as string;
    await admin`
      insert into connection_state (connection_id, workspace_id,
        last_success_at, auth_state)
      values (${connectionId}, ${workspaceId}, now() - interval '1 hour', 'ok')`;
    const created = await call(
      app,
      "POST",
      `/v1/workspaces/${workspaceId}/dashboards`,
      {
        cookie: owner,
        payload: {
          name: "Sign-ups",
          tiles: [
            {
              connectionId,
              metricKey: "demo.signups",
              period: "last_7_days",
              title: "Sign-ups",
            },
          ],
        },
      },
    );
    expect(created.statusCode).toBe(200);
    const dashboardId = dashboardResponseSchema.parse(created.json()).dashboard
      .id;
    const { token } = await pair(owner, workspaceId, dashboardId);
    const etag = await current(token);

    const waiting = getDashboard(app, token, { etag, wait: 20 });
    await sleep(300);
    // What a sync writes: observations (no trigger), then its success on
    // the connection's state, in one transaction.
    await admin.begin(async (tx) => {
      await tx`
        insert into observations (workspace_id, connection_id,
          metric_definition_id, dimensions, source_timestamp, value)
        select ${workspaceId}, ${connectionId}, m.id,
               ${tx.json({ resource: "site-1" })}, date_trunc('day', now()), 42
        from metric_definitions m
        where m.connector_id = 'demo' and m.key = 'demo.signups'`;
      await tx`
        update connection_state set last_success_at = now()
        where connection_id = ${connectionId}`;
    });
    const response = await waiting;
    expect(response.statusCode).toBe(200);
    const body = deviceDashboardResponseSchema.parse(response.json());
    expect(body.tiles[0]!.value).toBe(42);
  });

  it("never wakes a screen for another workspace's changes", async () => {
    const mine = await newDashboard(owner, workspaceId, "Mine");
    const theirs = await newDashboard(stranger, otherWorkspaceId, "Theirs");
    const { token } = await pair(owner, workspaceId, mine.id);
    const etag = await current(token);
    await untilHeard(changes);
    const waiting = timed(getDashboard(app, token, { etag, wait: 2 }));
    await sleep(300);
    await rename(stranger, otherWorkspaceId, theirs, "Theirs, renamed");
    const [response, ms] = await waiting;
    expect(response.statusCode).toBe(304);
    expect(ms).toBeGreaterThanOrEqual(1900);
  });

  it("holds no pool connection while waiting", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Pool wall");
    const screens = await Promise.all(
      [1, 2, 3].map(() => pair(owner, workspaceId, dashboard.id)),
    );
    const etags = await Promise.all(screens.map(({ token }) => current(token)));
    // Three screens wait on a pool of one connection…
    const waiting = screens.map(({ token }, index) =>
      getDashboard(tinyApp, token, { etag: etags[index]!, wait: 20 }),
    );
    await sleep(500);
    // …and a plain poll still gets through at once.
    const [plain, ms] = await timed(
      getDashboard(tinyApp, screens[0]!.token, { etag: '"old"' }),
    );
    expect(plain.statusCode).toBe(200);
    expect(ms).toBeLessThan(2000);
    await rename(owner, workspaceId, dashboard, "Pool wall, renamed");
    for (const response of await Promise.all(waiting)) {
      expect(response.statusCode).toBe(200);
    }
  });

  it("does not wait without a listener", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "No listener");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    const [response, ms] = await timed(
      getDashboard(pollingApp, token, { etag, wait: 20 }),
    );
    expect(response.statusCode).toBe(304);
    expect(response.headers["netrics-wait"]).toBeUndefined();
    expect(ms).toBeLessThan(2000);
  });
});

describe("live screens: timing and generations (#789 review)", () => {
  /** Holds every build of the payload for `ms`: the dashboards table locked. */
  async function slowBuilds(ms: number) {
    let resolveLocked = () => {};
    const locked = new Promise<void>((resolve) => {
      resolveLocked = resolve;
    });
    const held = admin.begin(async (tx) => {
      await tx`lock table dashboards in access exclusive mode`;
      resolveLocked();
      await sleep(ms);
    });
    await locked;
    // In an object: awaiting the function must not wait for the lock's end.
    return { released: held };
  }

  it("takes the generation before the payload's transaction, never inside it", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Snapshot wall");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    trace.length = 0;
    const response = await getDashboard(tracedApp, token);
    expect(response.statusCode).toBe(200);
    // The payload is built in a repeatable read transaction: its snapshot
    // is taken inside. A generation read there could postdate a change
    // the snapshot does not see, and key old data as current.
    const begin = trace.findIndex((entry) =>
      /^sql:set transaction isolation level repeatable read/i.test(entry),
    );
    expect(begin).toBeGreaterThan(0);
    const end = trace.findIndex(
      (entry, index) => index > begin && /^sql:(commit|rollback)/i.test(entry),
    );
    expect(end).toBeGreaterThan(begin);
    expect(trace.slice(0, begin)).toContain("generation");
    expect(trace.slice(begin, end)).not.toContain("generation");
  });

  it("counts the wait from the request's arrival, not from the end of a slow build", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Slow wall");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    const { released } = await slowBuilds(1500);
    const [response, ms] = await timed(
      getDashboard(app, token, { etag, wait: 2 }),
    );
    await released;
    expect(response.statusCode).toBe(304);
    // 2 s from arrival; the old code waited 2 s after a 1.5 s build.
    expect(ms).toBeLessThan(2800);
  });

  it("ends the hold with 304 when a change comes too late to rebuild within the wait", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Late wall");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    const waiting = timed(getDashboard(app, token, { etag, wait: 3 }));
    // Woken with about 0.5 s left (the change settles for 0.2 s).
    await sleep(2300);
    await rename(owner, workspaceId, dashboard, "Late wall, renamed");
    const [response, ms] = await waiting;
    expect(response.statusCode).toBe(304);
    expect(ms).toBeLessThan(3200);
    // The next request (the client asks again at once) has the change.
    const next = await getDashboard(app, token, { etag, wait: 3 });
    expect(next.statusCode).toBe(200);
  });

  it("answers 304 within the wait when a rebuild runs late (#988)", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Slow rebuild");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    // The change feed is the test's: the database is stalled first, then
    // the change is notified, so the rebuild surely runs into the stall.
    const waited = nextGatedWait();
    const waiting = timed(getDashboard(gatedApp, token, { etag, wait: 3 }));
    // Its first build done and its wait begun: only now stall the database.
    await waited;
    const { released } = await slowBuilds(5000);
    notifyGated(workspaceId);
    const [response, ms] = await waiting;
    await released;
    expect(response.statusCode).toBe(304);
    expect(ms).toBeLessThan(3600);
  }, 15_000);

  it("does not end a device's held request for one that does not wait (#990)", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Kept wait");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    let answered = false;
    const held = getDashboard(app, token, { etag, wait: 20 }).then(
      (response) => {
        answered = true;
        return response;
      },
    );
    await sleep(300);
    // The same device asks with an old ETag: answered at once, no wait.
    const other = await getDashboard(app, token, { etag: '"old"', wait: 20 });
    expect(other.statusCode).toBe(200);
    await sleep(500);
    expect(answered).toBe(false);
    await rename(owner, workspaceId, dashboard, "Kept wait, renamed");
    expect((await held).statusCode).toBe(200);
  });

  it("answers a displaced request without netrics-wait (#990)", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Two tabs");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    const first = getDashboard(app, token, { etag, wait: 20 });
    await sleep(300);
    const second = getDashboard(app, token, { etag, wait: 20 });
    const ended = await first;
    expect(ended.statusCode).toBe(304);
    // The displaced client polls at its usual interval, so two clients
    // of one device do not evict each other on every live cycle.
    expect(ended.headers["netrics-wait"]).toBeUndefined();
    await rename(owner, workspaceId, dashboard, "Two tabs, renamed");
    const answered = await second;
    expect(answered.statusCode).toBe(200);
    expect(answered.headers["netrics-wait"]).toBe("20");
  });

  it("holds one wait per device: a new one ends the one before (#988)", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "One wait");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    let firstAt = 0;
    const first = getDashboard(app, token, { etag, wait: 20 }).then(
      (response) => {
        firstAt = Date.now();
        return response;
      },
    );
    await sleep(300);
    const secondAt = Date.now();
    const second = getDashboard(app, token, { etag, wait: 20 });
    const ended = await first;
    expect(ended.statusCode).toBe(304);
    expect(firstAt - secondAt).toBeLessThan(1500);
    // The newer one still waits, and answers the change.
    await rename(owner, workspaceId, dashboard, "One wait, renamed");
    expect((await second).statusCode).toBe(200);
  });

  it("never waits for a client that left during the first build", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Gone wall");
    const { token } = await pair(owner, workspaceId, dashboard.id);
    const etag = await current(token);
    trace.length = 0;
    const { released } = await slowBuilds(1000);
    // A client (or the proxy before it) that closes its connection.
    const request = httpRequest(`${tracedUrl}/v1/device/dashboard?wait=20`, {
      headers: { authorization: `Bearer ${token}`, "if-none-match": etag },
    });
    request.on("error", () => undefined);
    request.end();
    await sleep(300);
    request.destroy();
    await released;
    // The build ends after the client left: no wait follows it.
    await sleep(500);
    expect(trace.filter((entry) => entry === "wait")).toEqual([]);
  });
});

describe("held request helpers (#990)", () => {
  it("ends a rebuild's wait when the request is ended", async () => {
    const end = new AbortController();
    const never = new Promise<string>(() => undefined);
    const started = Date.now();
    const answer = beforeDeadline(never, Date.now() + 5_000, end.signal);
    setTimeout(() => end.abort(), 50);
    expect(await answer).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(1_000);
    // Already ended: at once.
    expect(
      await beforeDeadline(never, Date.now() + 5_000, end.signal),
    ).toBeUndefined();
  });

  it("ignores a rebuild that settles after the deadline (#990)", async () => {
    // Settled already, but the deadline has passed: too late all the same.
    expect(
      await beforeDeadline(Promise.resolve("late"), Date.now() - 1),
    ).toBeUndefined();
    expect(
      await beforeDeadline(Promise.resolve("in time"), Date.now() + 1_000),
    ).toBe("in time");
  });

  it("answers a rebuild that fails after the deadline as late, not as an error (#990)", async () => {
    const failed = Promise.reject(new Error("the pool is gone"));
    await expect(
      beforeDeadline(failed, Date.now() - 1),
    ).resolves.toBeUndefined();
    // In time, a failure is the request's failure as before.
    await expect(
      beforeDeadline(Promise.reject(new Error("bad")), Date.now() + 1_000),
    ).rejects.toThrow("bad");
  });

  it("gives a device's hold to the latest arrival only, by arrival order", () => {
    const holds = new Map<string, DeviceHold>();
    // The same clock reading (the old estimate of arrival): only the
    // order of arrival tells them apart.
    const newer = { sequence: 2, arrivedAt: 1_000, end: new AbortController() };
    const older = { sequence: 1, arrivedAt: 1_000, end: new AbortController() };
    expect(claimHold(holds, "d", newer)).toBe(true);
    // An older request, whatever its build's finishing order, never ends
    // a newer one.
    expect(claimHold(holds, "d", older)).toBe(false);
    expect(newer.end.signal.aborted).toBe(false);
    expect(holds.get("d")).toBe(newer);
    const latest = { sequence: 3, arrivedAt: 900, end: new AbortController() };
    expect(claimHold(holds, "d", latest)).toBe(true);
    expect(newer.end.signal.aborted).toBe(true);
    // Holding again is fine.
    expect(claimHold(holds, "d", latest)).toBe(true);
  });
});

describe("change notifications (migration 0100)", () => {
  async function notified(
    write: () => Promise<unknown>,
    workspace = workspaceId,
  ): Promise<boolean> {
    const seen: string[] = [];
    const listener = await admin.listen(SCREENS_CHANNEL, (payload) =>
      seen.push(payload),
    );
    try {
      await write();
      await sleep(200);
      return seen.includes(workspace);
    } finally {
      await listener.unlisten();
    }
  }

  it("notifies settings, assignment and revocation of a device, not its heartbeat", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Signals");
    const { device } = await pair(owner, workspaceId, dashboard.id);
    expect(
      await notified(
        () => admin`
          update devices set last_seen_at = now(), last_heartbeat_at = now(),
            app_version = 'tvos 1.0', uptime_seconds = 10, last_error = null
          where id = ${device.id}`,
      ),
    ).toBe(false);
    expect(
      await notified(
        () => admin`update devices set rotation = 90 where id = ${device.id}`,
      ),
    ).toBe(true);
    expect(
      await notified(
        () =>
          admin`update devices set dashboard_id = null where id = ${device.id}`,
      ),
    ).toBe(true);
  });

  it("notifies a sync's end but not the scheduler's planning", async () => {
    const [connection] = await admin`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'demo', 'Planned') returning id`;
    const connectionId = connection!.id as string;
    await admin`
      insert into connection_state (connection_id, workspace_id, auth_state)
      values (${connectionId}, ${workspaceId}, 'ok')`;
    expect(
      await notified(
        () => admin`
          update connection_state set next_due_at = now() + interval '5 minutes'
          where connection_id = ${connectionId}`,
      ),
    ).toBe(false);
    expect(
      await notified(
        () => admin`
          update connection_state set last_success_at = now()
          where connection_id = ${connectionId}`,
      ),
    ).toBe(true);
  });

  it("notifies a backfill queued and ended, not the worker's claims (#789 review)", async () => {
    const [connection] = await admin`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'demo', 'Backfilled') returning id`;
    const connectionId = connection!.id as string;
    let jobId = "";
    expect(
      await notified(async () => {
        const [job] = await admin`
          insert into jobs (kind, workspace_id, connection_id, payload)
          values ('connection.backfill', ${workspaceId}, ${connectionId}, '{}')
          returning id`;
        jobId = job!.id as string;
      }),
    ).toBe(true);
    expect(
      await notified(
        () => admin`update jobs set status = 'running', locked_by = 'w1',
          locked_at = now(), attempts = attempts + 1 where id = ${jobId}`,
      ),
    ).toBe(false);
    expect(
      await notified(
        () => admin`update jobs set status = 'succeeded', locked_by = null
          where id = ${jobId}`,
      ),
    ).toBe(true);
    // Other kinds of job stay quiet.
    expect(
      await notified(
        () => admin`insert into jobs (kind, workspace_id, connection_id, payload)
          values ('connection.sync', ${workspaceId}, ${connectionId}, '{}')`,
      ),
    ).toBe(false);
    // An installation job names no workspace: no notification, no error.
    await admin`insert into jobs (kind, payload) values ('exchange_rates.refresh', '{}')`;
  });

  it("notifies the state a source widget shows: read history and interval", async () => {
    const [connection] = await admin`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'demo', 'History') returning id`;
    const connectionId = connection!.id as string;
    await admin`
      insert into connection_state (connection_id, workspace_id, auth_state)
      values (${connectionId}, ${workspaceId}, 'ok')`;
    for (const change of [
      () => admin`update connection_state set history_from = now()
        where connection_id = ${connectionId}`,
      () => admin`update connection_state set poll_interval_seconds = 900
        where connection_id = ${connectionId}`,
    ])
      expect(await notified(change)).toBe(true);
  });

  it("notifies resource names and item image mappings written after a sync's end", async () => {
    const [connection] = await admin`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'demo', 'Named') returning id`;
    const connectionId = connection!.id as string;
    expect(
      await notified(
        () => admin`insert into connection_resources (connection_id,
            workspace_id, resource_id, name, kind)
          values (${connectionId}, ${workspaceId}, 'app-1', 'Wurfel', 'app')`,
      ),
    ).toBe(true);
    expect(
      await notified(
        () => admin`update connection_resources set discovered_at = now()
          where connection_id = ${connectionId}`,
      ),
    ).toBe(false);
    expect(
      await notified(
        () => admin`update connection_resources set name = 'Wurfel Pro'
          where connection_id = ${connectionId}`,
      ),
    ).toBe(true);

    const png = Buffer.from("png");
    const [image] = await admin`
      insert into workspace_images (workspace_id, name, content_type, bytes,
        width, height, sha256, content, origin)
      values (${workspaceId}, 'item', 'image/png', ${png.length}, 1, 1,
        ${"a".repeat(64)}, ${png}, 'custom_api')
      returning id`;
    const urlHash = "b".repeat(64);
    expect(
      await notified(
        () => admin`insert into custom_api_item_images (workspace_id,
            url_sha256, image_id, last_seen_at)
          values (${workspaceId}, ${urlHash}, ${image!.id as string}, now())`,
      ),
    ).toBe(true);
    expect(
      await notified(
        () => admin`update custom_api_item_images set last_seen_at = now()
          where url_sha256 = ${urlHash}`,
      ),
    ).toBe(false);
  });

  it("notifies a stream's covered day, not each check", async () => {
    const [connection] = await admin`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'demo', 'Fresh') returning id`;
    const connectionId = connection!.id as string;
    expect(
      await notified(
        () => admin`insert into connection_freshness (workspace_id,
            connection_id, stream, resource, data_through, time_zone, checked_at)
          values (${workspaceId}, ${connectionId}, 'daily', '', '2026-12-01',
            'UTC', now())`,
      ),
    ).toBe(true);
    expect(
      await notified(
        () => admin`update connection_freshness set checked_at = now()
          where connection_id = ${connectionId}`,
      ),
    ).toBe(false);
    expect(
      await notified(
        () => admin`update connection_freshness set data_through = '2026-12-02'
          where connection_id = ${connectionId}`,
      ),
    ).toBe(true);
  });

  it("notifies the workspace's own settings and a dashboard's deletion", async () => {
    const dashboard = await newDashboard(owner, workspaceId, "Short-lived");
    expect(
      await notified(
        () => admin`
          update workspaces set time_zone = 'Europe/Berlin'
          where id = ${workspaceId}`,
      ),
    ).toBe(true);
    expect(
      await notified(
        () => admin`delete from dashboards where id = ${dashboard.id}`,
      ),
    ).toBe(true);
  });
});
