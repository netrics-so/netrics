import { randomUUID } from "node:crypto";

import type { FastifyInstance } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  connectionResponseSchema,
  errorResponseSchema,
  workspaceListResponseSchema,
  workspaceSyncRunsResponseSchema,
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
import { addMemberViaInvitation } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// The workspace's sync runs (stage 2 of the web redesign): one read-only,
// paged list with a 24-hour summary, scoped to the caller's workspace.

let app: FastifyInstance;
let db: Database;
let admin: Sql;
let workspaceId: string;
let otherWorkspaceId: string;
let connectionId: string;
let otherConnectionId: string;
const cookies = { owner: "", viewer: "", other: "" };

const MINUTE = 60_000;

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

async function bootstrap(cookie: string, name: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/v1/bootstrap",
    headers: { cookie },
    payload: { workspaceName: name },
  });
  expect(response.statusCode).toBe(200);
  return workspaceListResponseSchema.parse(
    (
      await app.inject({
        method: "GET",
        url: "/v1/workspaces",
        headers: { cookie },
      })
    ).json(),
  ).workspaces[0]!.id;
}

async function createDemo(
  cookie: string,
  workspace: string,
  name: string,
): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: `/v1/workspaces/${workspace}/connections`,
    headers: { cookie },
    payload: { connectorId: "demo", name, config: { seed: 1, resources: 1 } },
  });
  expect(response.statusCode, response.body).toBe(200);
  return connectionResponseSchema.parse(response.json()).connection.id;
}

async function addRun(
  workspace: string,
  connection: string,
  status: string,
  startedAt: Date,
  errorMessage: string | null = null,
  errorClass: string | null = null,
) {
  await admin`
    insert into sync_runs
      (workspace_id, connection_id, mode, requested_from, requested_to,
       attempt, status, started_at, error_message, error_class)
    values (${workspace}, ${connection}, 'incremental', ${startedAt}, ${startedAt},
       1, ${status}, ${startedAt}, ${errorMessage}, ${errorClass})`;
}

function get(query: string, cookie = cookies.viewer, workspace = workspaceId) {
  return app.inject({
    method: "GET",
    url: `/v1/workspaces/${workspace}/sync-runs${query}`,
    headers: cookie ? { cookie } : {},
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
  admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  app = await buildApp(config, {
    db,
    authService: createAuthService(config, db, {
      logger: pino({ level: "silent" }),
    }),
    registry: createDefaultRegistry(),
    checkDb: async () => true,
  });
  cookies.owner = await signUp("runs-owner@example.com");
  cookies.viewer = await signUp("runs-viewer@example.com");
  cookies.other = await signUp("runs-other@example.com");
  workspaceId = await bootstrap(cookies.owner, "Runs");
  const created = await app.inject({
    method: "POST",
    url: "/v1/workspaces",
    headers: { cookie: cookies.other },
    payload: { name: "Other runs" },
  });
  expect(created.statusCode).toBe(200);
  otherWorkspaceId = (created.json() as { workspace: { id: string } }).workspace
    .id;
  expect(
    (
      await addMemberViaInvitation(
        app,
        db,
        cookies.owner,
        workspaceId,
        "runs-viewer@example.com",
        "viewer",
      )
    ).statusCode,
  ).toBe(200);
  connectionId = await createDemo(cookies.owner, workspaceId, "Mine");
  otherConnectionId = await createDemo(
    cookies.other,
    otherWorkspaceId,
    "Theirs",
  );

  const now = Date.now();
  await addRun(
    workspaceId,
    connectionId,
    "succeeded",
    new Date(now - 5 * MINUTE),
  );
  await addRun(
    workspaceId,
    connectionId,
    "continued",
    new Date(now - 4 * MINUTE),
  );
  await addRun(
    workspaceId,
    connectionId,
    "failed",
    new Date(now - 3 * MINUTE),
    "Provider said no",
  );
  await addRun(
    workspaceId,
    connectionId,
    "running",
    new Date(now - 2 * MINUTE),
  );
  await addRun(
    workspaceId,
    connectionId,
    "succeeded",
    new Date(now - 48 * 60 * MINUTE),
  );
  await addRun(
    otherWorkspaceId,
    otherConnectionId,
    "failed",
    new Date(now - MINUTE),
  );
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.close();
  await db?.$client.end({ timeout: 5 }).catch(() => undefined);
  await admin?.end({ timeout: 5 }).catch(() => undefined);
});

describe("GET /v1/workspaces/:workspaceId/sync-runs", () => {
  it("200 with runs, total and summary for a viewer", async () => {
    const response = await get("");
    expect(response.statusCode).toBe(200);
    const body = workspaceSyncRunsResponseSchema.parse(response.json());
    expect(body.total).toBe(5);
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(25);
    expect(body.runs).toHaveLength(5);
    expect(body.runs[0]).toMatchObject({
      status: "running",
      connectionId,
      connectionName: "Mine",
      connectorId: "demo",
    });
    expect(body.runs[0]!.connectorName.length).toBeGreaterThan(0);
    const failed = body.runs.find((r) => r.status === "failed");
    expect(failed?.errorMessage).toBe("Provider said no");
    expect(body.summary).toMatchObject({
      runs: 4,
      succeeded: 2,
      failed: 1,
      running: 1,
      failingConnections: 1,
    });
    expect(Date.parse(body.summary.since)).toBeLessThan(Date.now());
    expect(response.body).not.toContain(otherConnectionId);
  });

  it("result=succeeded includes continued runs", async () => {
    const body = workspaceSyncRunsResponseSchema.parse(
      (await get("?result=succeeded")).json(),
    );
    expect(body.total).toBe(3);
    expect(body.runs.map((r) => r.status).sort()).toEqual([
      "continued",
      "succeeded",
      "succeeded",
    ]);
    // The summary ignores the filters.
    expect(body.summary.runs).toBe(4);
  });

  it("pages and filters by connection", async () => {
    const body = workspaceSyncRunsResponseSchema.parse(
      (await get(`?pageSize=2&page=2&connectionId=${connectionId}`)).json(),
    );
    expect(body.runs).toHaveLength(2);
    expect(body.total).toBe(5);
    expect(body.page).toBe(2);
  });

  it("page=3 past the end gives 200, no runs, total unchanged", async () => {
    const response = await get("?page=3");
    expect(response.statusCode).toBe(200);
    const body = workspaceSyncRunsResponseSchema.parse(response.json());
    expect(body.runs).toEqual([]);
    expect(body.total).toBe(5);
    const small = workspaceSyncRunsResponseSchema.parse(
      (await get("?pageSize=2&page=3")).json(),
    );
    expect(small.runs).toHaveLength(1);
  });

  it.each([
    "?page=0",
    "?page=-1",
    "?page=abc",
    "?page=1.5",
    "?pageSize=101",
    "?pageSize=0",
    "?result=continued",
    "?result=nope",
    "?connectionId=not-a-uuid",
  ])("%s gives 400", async (query) => {
    const response = await get(query);
    expect(response.statusCode).toBe(400);
    expect(errorResponseSchema.parse(response.json()).error).toBe(
      "invalid_request",
    );
  });

  it("a deleted or foreign connectionId gives 200 with no runs", async () => {
    for (const id of [otherConnectionId, randomUUID()]) {
      const response = await get(`?connectionId=${id}`);
      expect(response.statusCode).toBe(200);
      const body = workspaceSyncRunsResponseSchema.parse(response.json());
      expect(body.runs).toEqual([]);
      expect(body.total).toBe(0);
    }
  });

  it("no session gives 401", async () => {
    const response = await get("", "");
    expect(response.statusCode).toBe(401);
  });
});

// ?range= (stage 2, Sync health fix round): one time range for the list
// and the summary, so the page's tiles and table count the same runs. A
// summary under a range also takes the connection filter; never the
// result filter (the tiles show every result).
describe("GET …/sync-runs?range=", () => {
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  let rangedWorkspace: string;
  let first: string;
  let second: string;

  beforeAll(async () => {
    const created = await app.inject({
      method: "POST",
      url: "/v1/workspaces",
      headers: { cookie: cookies.owner },
      payload: { name: "Ranged runs" },
    });
    expect(created.statusCode).toBe(200);
    rangedWorkspace = (created.json() as { workspace: { id: string } })
      .workspace.id;
    first = await createDemo(cookies.owner, rangedWorkspace, "First");
    second = await createDemo(cookies.owner, rangedWorkspace, "Second");
    const now = Date.now();
    // Each range's edge has a run just inside and just outside it.
    for (const [connection, status, ago] of [
      [first, "running", 1 * MINUTE],
      [first, "failed", 23 * HOUR],
      [second, "succeeded", 25 * HOUR],
      [first, "failed", 6 * DAY + 23 * HOUR],
      [second, "failed", 7 * DAY + HOUR],
      [first, "continued", 29 * DAY],
      [second, "failed", 31 * DAY],
    ] as const)
      await addRun(rangedWorkspace, connection, status, new Date(now - ago));
    // The provider's request limit was used up (#781): the engine records
    // the run as failed with the class rate_limited, and it is no failure.
    // It counts as a run, not under Failed, and does not make Second a
    // failing connection.
    await addRun(
      rangedWorkspace,
      second,
      "failed",
      new Date(now - 2 * HOUR),
      "Too many requests",
      "rate_limited",
    );
    // Another workspace's run inside every range.
    await addRun(
      otherWorkspaceId,
      otherConnectionId,
      "failed",
      new Date(now - HOUR),
    );
  }, TEST_DATABASE_SETUP_TIMEOUT_MS);

  const ranged = async (query: string) => {
    const response = await get(query, cookies.owner, rangedWorkspace);
    expect(response.statusCode, response.body).toBe(200);
    return workspaceSyncRunsResponseSchema.parse(response.json());
  };

  it.each([
    [
      "24h",
      3,
      { runs: 3, succeeded: 0, failed: 1, running: 1, failingConnections: 1 },
      DAY,
    ],
    [
      "7d",
      5,
      { runs: 5, succeeded: 1, failed: 2, running: 1, failingConnections: 1 },
      7 * DAY,
    ],
    [
      "30d",
      7,
      { runs: 7, succeeded: 2, failed: 3, running: 1, failingConnections: 2 },
      30 * DAY,
    ],
  ] as const)(
    "range=%s lists and counts only runs started inside it",
    async (range, total, summary, span) => {
      const body = await ranged(`?range=${range}`);
      expect(body.total).toBe(total);
      expect(body.runs).toHaveLength(total);
      expect(body.summary).toMatchObject(summary);
      const since = Date.parse(body.summary.since);
      expect(Math.abs(Date.now() - span - since)).toBeLessThan(MINUTE);
      for (const run of body.runs)
        expect(Date.parse(run.startedAt)).toBeGreaterThanOrEqual(since);
      expect(JSON.stringify(body)).not.toContain(otherConnectionId);
    },
  );

  it("a result filter narrows the list to what its tile counts", async () => {
    for (const result of ["succeeded", "failed", "running"] as const) {
      const body = await ranged(`?range=30d&result=${result}`);
      expect(body.total).toBe(body.summary[result]);
      // The tiles keep every result.
      expect(body.summary.runs).toBe(7);
    }
    const failed = await ranged("?range=30d&result=failed");
    expect(failed.runs.some((r) => r.errorClass === "rate_limited")).toBe(
      false,
    );
  });

  it("the summary takes the connection filter under a range", async () => {
    const body = await ranged(`?range=30d&connectionId=${second}`);
    expect(body.total).toBe(3);
    expect(body.summary).toMatchObject({
      runs: 3,
      succeeded: 1,
      failed: 1,
      running: 0,
      failingConnections: 1,
    });
    // Within a day Second has only its rate limit: no failure.
    const day = await ranged(`?range=24h&connectionId=${second}`);
    expect(day.summary).toMatchObject({
      runs: 1,
      failed: 0,
      failingConnections: 0,
    });
  });

  it("without a range the list is the whole history and the summary 24 hours", async () => {
    const body = await ranged("");
    expect(body.total).toBe(8);
    expect(body.summary.runs).toBe(3);
    const filtered = await ranged(`?connectionId=${second}`);
    // Unchanged: the summary ignores the filters.
    expect(filtered.summary.runs).toBe(3);
  });

  it.each(["?range=1y", "?range=", "?range=24H"])(
    "%s gives 400",
    async (query) => {
      const response = await get(query, cookies.owner, rangedWorkspace);
      expect(response.statusCode).toBe(400);
    },
  );

  it("another workspace's member gets 404 for this workspace, with a range", async () => {
    const response = await get("?range=30d", cookies.other, rangedWorkspace);
    expect([403, 404]).toContain(response.statusCode);
    expect(response.body).not.toContain(first);
  });
});
