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
) {
  await admin`
    insert into sync_runs
      (workspace_id, connection_id, mode, requested_from, requested_to,
       attempt, status, started_at, error_message)
    values (${workspace}, ${connection}, 'incremental', ${startedAt}, ${startedAt},
       1, ${status}, ${startedAt}, ${errorMessage})`;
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
