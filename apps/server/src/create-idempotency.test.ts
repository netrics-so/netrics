import { randomUUID } from "node:crypto";

import type { FastifyInstance } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createWorkspaceResponseSchema,
  errorResponseSchema,
  projectResponseSchema,
} from "@netrics/contracts";
import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Idempotency keys of the create routes (#1363 POST /v1/workspaces, #1370
// POST /v1/workspaces/:id/projects): a repeat with the same key and body
// answers the first result, another body under the key 422
// idempotency_key_reused, two requests at once with one key make one
// resource; without the header a create behaves as it always has (the web
// app of the previous release sends none).

let testDb: TestDatabase;
let db: Database;
let admin: Sql;
let app: FastifyInstance;
let alice: string;
let bob: string;

async function signUp(email: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { name: email, email, password: "password-12345" },
  });
  const header = response.headers["set-cookie"];
  const cookies = Array.isArray(header) ? header : [header];
  return cookies
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
}

function createWorkspace(
  session: string,
  body: Record<string, unknown>,
  key?: string,
) {
  return app.inject({
    method: "POST",
    url: "/v1/workspaces",
    headers: {
      cookie: session,
      ...(key === undefined ? {} : { "idempotency-key": key }),
    },
    payload: body,
  });
}

function createProject(
  session: string,
  workspaceId: string,
  body: Record<string, unknown>,
  key?: string,
) {
  return app.inject({
    method: "POST",
    url: `/v1/workspaces/${workspaceId}/projects`,
    headers: {
      cookie: session,
      ...(key === undefined ? {} : { "idempotency-key": key }),
    },
    payload: body,
  });
}

async function workspaceIdsOf(email: string): Promise<string[]> {
  const rows = await admin`
    select m.workspace_id from memberships m
    join users u on u.id = m.user_id
    where u.email = ${email}
    order by m.workspace_id`;
  return rows.map((row) => row.workspace_id as string);
}

async function projectNames(workspaceId: string): Promise<string[]> {
  const rows = await admin`
    select name from projects where workspace_id = ${workspaceId}
    order by name`;
  return rows.map((row) => row.name as string);
}

async function newWorkspace(session: string, name: string): Promise<string> {
  const response = await createWorkspace(session, { name });
  expect(response.statusCode).toBe(200);
  return createWorkspaceResponseSchema.parse(response.json()).workspace.id;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  const config = loadConfig({
    DATABASE_URL: testDb.appUrl,
    LOG_LEVEL: "silent",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
  });
  db = createDatabase(testDb.appUrl);
  const authService = createAuthService(config, db, {
    logger: pino({ level: "silent" }),
  });
  app = await buildApp(config, { db, authService, checkDb: async () => true });
  admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  alice = await signUp("alice@example.com");
  bob = await signUp("bob@example.com");
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.close();
  await db?.$client.end({ timeout: 5 }).catch(() => undefined);
  await admin?.end({ timeout: 5 }).catch(() => undefined);
  await testDb?.drop();
});

describe("POST /v1/workspaces with an Idempotency-Key (#1363)", () => {
  it("a repeat with the same key answers the first result", async () => {
    const key = randomUUID();
    const before = await workspaceIdsOf("alice@example.com");
    const first = await createWorkspace(alice, { name: "Acme" }, key);
    expect(first.statusCode).toBe(200);
    // The same body, sent as JSON text this time.
    const again = await app.inject({
      method: "POST",
      url: "/v1/workspaces",
      headers: {
        cookie: alice,
        "idempotency-key": key,
        "content-type": "application/json",
      },
      payload: JSON.stringify({ name: "Acme" }),
    });
    expect(again.statusCode).toBe(200);
    const made = createWorkspaceResponseSchema.parse(first.json());
    expect(createWorkspaceResponseSchema.parse(again.json())).toEqual(made);
    const after = await workspaceIdsOf("alice@example.com");
    expect(after.filter((id) => !before.includes(id))).toEqual([
      made.workspace.id,
    ]);
  });

  it("another body with the key answers 422 idempotency_key_reused", async () => {
    const key = randomUUID();
    await createWorkspace(alice, { name: "First" }, key);
    const before = await workspaceIdsOf("alice@example.com");
    const other = await createWorkspace(alice, { name: "Second" }, key);
    expect(other.statusCode).toBe(422);
    expect(errorResponseSchema.parse(other.json()).error).toBe(
      "idempotency_key_reused",
    );
    expect(await workspaceIdsOf("alice@example.com")).toEqual(before);
  });

  it("two concurrent requests with one key make one workspace", async () => {
    const key = randomUUID();
    const before = await workspaceIdsOf("alice@example.com");
    const [one, two] = await Promise.all([
      createWorkspace(alice, { name: "Twice" }, key),
      createWorkspace(alice, { name: "Twice" }, key),
    ]);
    expect([one.statusCode, two.statusCode]).toEqual([200, 200]);
    const id = createWorkspaceResponseSchema.parse(one.json()).workspace.id;
    expect(createWorkspaceResponseSchema.parse(two.json()).workspace.id).toBe(
      id,
    );
    const after = await workspaceIdsOf("alice@example.com");
    expect(after.filter((w) => !before.includes(w))).toEqual([id]);
  });

  it("a create without Idempotency-Key behaves as today", async () => {
    const before = await workspaceIdsOf("alice@example.com");
    const one = await createWorkspace(alice, { name: "Plain" });
    const two = await createWorkspace(alice, { name: "Plain" });
    expect([one.statusCode, two.statusCode]).toEqual([200, 200]);
    const ids = [one, two].map(
      (r) => createWorkspaceResponseSchema.parse(r.json()).workspace.id,
    );
    expect(new Set(ids).size).toBe(2);
    const after = await workspaceIdsOf("alice@example.com");
    expect(after.filter((w) => !before.includes(w)).sort()).toEqual(
      [...ids].sort(),
    );
    const [{ n }] = (await admin`
      select count(*)::int as n from idempotency_keys
      where resource_id in ${admin(ids)}`) as unknown as [{ n: number }];
    expect(n).toBe(0);
  });

  it("keys are per user: another user's same key makes their own workspace", async () => {
    const key = randomUUID();
    const mine = await createWorkspace(alice, { name: "Shared key" }, key);
    const theirs = await createWorkspace(bob, { name: "Shared key" }, key);
    expect(theirs.statusCode).toBe(200);
    const theirId = createWorkspaceResponseSchema.parse(theirs.json()).workspace
      .id;
    expect(theirId).not.toBe(
      createWorkspaceResponseSchema.parse(mine.json()).workspace.id,
    );
    expect(await workspaceIdsOf("bob@example.com")).toContain(theirId);
  });

  it("a key older than 24 hours is new again: another workspace is made", async () => {
    const key = randomUUID();
    const first = await createWorkspace(alice, { name: "Day old" }, key);
    const made = createWorkspaceResponseSchema.parse(first.json()).workspace.id;
    await admin`
      update idempotency_keys set created_at = now() - interval '25 hours'
      where resource_id = ${made}`;
    const later = await createWorkspace(alice, { name: "Day old" }, key);
    expect(later.statusCode).toBe(200);
    const again = createWorkspaceResponseSchema.parse(later.json()).workspace
      .id;
    expect(again).not.toBe(made);
    expect(await workspaceIdsOf("alice@example.com")).toEqual(
      expect.arrayContaining([made, again]),
    );
  });

  it("refuses a key that is not a UUID with 400 and makes nothing", async () => {
    const before = await workspaceIdsOf("alice@example.com");
    const response = await createWorkspace(
      alice,
      { name: "Bad key" },
      "not-a-uuid",
    );
    expect(response.statusCode).toBe(400);
    expect(await workspaceIdsOf("alice@example.com")).toEqual(before);
  });
});

describe("POST /v1/workspaces/:id/projects with an Idempotency-Key (#1370)", () => {
  let workspaceId: string;
  let otherWorkspaceId: string;

  beforeAll(async () => {
    workspaceId = await newWorkspace(alice, "Projects");
    otherWorkspaceId = await newWorkspace(alice, "Other projects");
  });

  it("a repeat with the same key answers the first result", async () => {
    const key = randomUUID();
    const first = await createProject(alice, workspaceId, { name: "P1" }, key);
    const again = await createProject(alice, workspaceId, { name: "P1" }, key);
    expect([first.statusCode, again.statusCode]).toEqual([200, 200]);
    expect(projectResponseSchema.parse(again.json())).toEqual(
      projectResponseSchema.parse(first.json()),
    );
    expect(await projectNames(workspaceId)).toEqual(["P1"]);
  });

  it("another body with the key answers 422 idempotency_key_reused", async () => {
    const key = randomUUID();
    await createProject(alice, workspaceId, { name: "P2" }, key);
    const other = await createProject(alice, workspaceId, { name: "P3" }, key);
    expect(other.statusCode).toBe(422);
    expect(errorResponseSchema.parse(other.json()).error).toBe(
      "idempotency_key_reused",
    );
    // The key in another workspace is another request too; nothing is made.
    const elsewhere = await createProject(
      alice,
      otherWorkspaceId,
      { name: "P2" },
      key,
    );
    expect(elsewhere.statusCode).toBe(422);
    expect(await projectNames(workspaceId)).toEqual(["P1", "P2"]);
    expect(await projectNames(otherWorkspaceId)).toEqual([]);
  });

  it("two concurrent requests with one key make one project", async () => {
    const key = randomUUID();
    const [one, two] = await Promise.all([
      createProject(alice, workspaceId, { name: "P4" }, key),
      createProject(alice, workspaceId, { name: "P4" }, key),
    ]);
    expect([one.statusCode, two.statusCode]).toEqual([200, 200]);
    expect(projectResponseSchema.parse(two.json()).project.id).toBe(
      projectResponseSchema.parse(one.json()).project.id,
    );
    expect(await projectNames(workspaceId)).toEqual(["P1", "P2", "P4"]);
  });

  it("a create without Idempotency-Key behaves as today", async () => {
    const one = await createProject(alice, workspaceId, { name: "P5" });
    const two = await createProject(alice, workspaceId, { name: "P5" });
    expect([one.statusCode, two.statusCode]).toEqual([200, 200]);
    expect(await projectNames(workspaceId)).toEqual([
      "P1",
      "P2",
      "P4",
      "P5",
      "P5",
    ]);
  });

  it("a repeat after the project was deleted answers 404 project_not_found", async () => {
    const key = randomUUID();
    const first = await createProject(alice, workspaceId, { name: "P6" }, key);
    const { project } = projectResponseSchema.parse(first.json());
    const deleted = await app.inject({
      method: "DELETE",
      url: `/v1/workspaces/${workspaceId}/projects/${project.id}`,
      headers: { cookie: alice },
    });
    expect(deleted.statusCode).toBe(204);
    const again = await createProject(alice, workspaceId, { name: "P6" }, key);
    expect(again.statusCode).toBe(404);
    expect(errorResponseSchema.parse(again.json()).error).toBe(
      "project_not_found",
    );
  });
});
