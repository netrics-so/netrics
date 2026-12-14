import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createWorkspace, withWorkspace } from "./context.js";
import { runMigrations } from "./index.js";
import { listWorkspaceSyncRuns, summarizeSyncRuns } from "./connections.js";
import * as authSchema from "./auth-schema.js";
import * as schema from "./schema.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

function errorChain(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  while (current instanceof Error) {
    messages.push(current.message);
    current = current.cause;
  }
  return messages.join("\n");
}

// drizzle wraps driver errors ("Failed query: ..."); the PostgreSQL message
// lives in the cause chain.
async function expectDbError(
  promise: Promise<unknown>,
  pattern: RegExp,
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(errorChain(error)).toMatch(pattern);
    return;
  }
  expect.unreachable("expected the query to fail");
}

let testDb: TestDatabase;
let appClient: postgres.Sql;
let db: PostgresJsDatabase<typeof schema & typeof authSchema>;

let ownerA: string;
let ownerB: string;
let workspaceA: string;
let workspaceB: string;
let metricId: string;
let connectionA: string;
let connectionB: string;

const sourceTime = new Date("2026-01-01T00:00:00Z");

function observationRows(connectionId: string, workspaceId: string) {
  return [
    {
      workspaceId,
      connectionId,
      metricDefinitionId: metricId,
      sourceTimestamp: sourceTime,
      value: 1,
      dimensions: { route: "/", method: "GET" },
    },
    {
      workspaceId,
      connectionId,
      metricDefinitionId: metricId,
      sourceTimestamp: new Date("2026-01-01T01:00:00Z"),
      value: 2,
      dimensions: { route: "/", method: "GET" },
    },
  ];
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  appClient = postgres(testDb.appUrl);
  db = drizzle(appClient, { schema: { ...schema, ...authSchema } });

  const [userA, userB] = await db
    .insert(schema.users)
    .values([
      { email: "conn-a@example.com", displayName: "Owner A" },
      { email: "conn-b@example.com", displayName: "Owner B" },
    ])
    .returning({ id: schema.users.id });
  ownerA = userA!.id;
  ownerB = userB!.id;

  workspaceA = await createWorkspace(db, {
    name: "Workspace A",
    ownerUserId: ownerA,
  });
  workspaceB = await createWorkspace(db, {
    name: "Workspace B",
    ownerUserId: ownerB,
  });

  // Installation-level catalog rows: owner-written, read-only for the app
  // role (#36).
  const ownerClient = postgres(testDb.adminUrl, { max: 1 });
  const owner = drizzle(ownerClient, { schema: { ...schema, ...authSchema } });
  await owner.insert(schema.connectors).values({
    id: "demo",
    version: "1.0.0",
    manifest: { id: "demo" },
  });
  const [metric] = await owner
    .insert(schema.metricDefinitions)
    .values({
      connectorId: "demo",
      key: "requests",
      name: "Requests",
      description: "Request count",
      kind: "counter",
      unit: "count",
      granularity: "hour",
      dimensions: ["route", "method"],
      aggregations: ["sum"],
    })
    .returning({ id: schema.metricDefinitions.id });
  await ownerClient.end({ timeout: 5 });
  metricId = metric!.id;

  connectionA = await withWorkspace(db, { workspaceId: workspaceA }, (tx) =>
    tx
      .insert(schema.connections)
      .values({ workspaceId: workspaceA, connectorId: "demo", name: "A conn" })
      .returning({ id: schema.connections.id })
      .then((rows) => rows[0]!.id),
  );
  connectionB = await withWorkspace(db, { workspaceId: workspaceB }, (tx) =>
    tx
      .insert(schema.connections)
      .values({ workspaceId: workspaceB, connectorId: "demo", name: "B conn" })
      .returning({ id: schema.connections.id })
      .then((rows) => rows[0]!.id),
  );

  await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
    await tx.insert(schema.connectionState).values({
      connectionId: connectionA,
      workspaceId: workspaceA,
      nextDueAt: new Date("2026-01-02T00:00:00Z"),
    });
    await tx
      .insert(schema.observations)
      .values(observationRows(connectionA, workspaceA));
    await tx.insert(schema.syncRuns).values({
      workspaceId: workspaceA,
      connectionId: connectionA,
      mode: "incremental",
      requestedFrom: sourceTime,
      requestedTo: new Date("2026-01-02T00:00:00Z"),
      attempt: 1,
      status: "succeeded",
      startedAt: sourceTime,
      finishedAt: new Date("2026-01-01T00:01:00Z"),
      observationsWritten: 2,
    });
  });
  await withWorkspace(db, { workspaceId: workspaceB }, async (tx) => {
    await tx.insert(schema.connectionState).values({
      connectionId: connectionB,
      workspaceId: workspaceB,
    });
    await tx
      .insert(schema.observations)
      .values(observationRows(connectionB, workspaceB));
  });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await appClient.end({ timeout: 5 }).catch(() => undefined);
});

describe("tenant RLS on the connector/metrics tables", () => {
  it("scopes every tenant table to the current workspace", async () => {
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const connections = await tx.select().from(schema.connections);
      expect(connections.map((c) => c.id)).toEqual([connectionA]);

      const states = await tx.select().from(schema.connectionState);
      expect(states.map((s) => s.connectionId)).toEqual([connectionA]);

      const observations = await tx.select().from(schema.observations);
      expect(observations).toHaveLength(2);
      expect(observations.every((o) => o.workspaceId === workspaceA)).toBe(
        true,
      );

      const syncRuns = await tx.select().from(schema.syncRuns);
      expect(syncRuns).toHaveLength(1);
      expect(syncRuns[0]!.connectionId).toBe(connectionA);
    });

    await withWorkspace(db, { workspaceId: workspaceB }, async (tx) => {
      expect(await tx.select().from(schema.syncRuns)).toHaveLength(0);
      const observations = await tx.select().from(schema.observations);
      expect(observations.every((o) => o.connectionId === connectionB)).toBe(
        true,
      );
    });
  });

  it("returns zero rows on tenant tables with no context at all", async () => {
    expect(await db.select().from(schema.connections)).toHaveLength(0);
    expect(await db.select().from(schema.connectionState)).toHaveLength(0);
    expect(await db.select().from(schema.observations)).toHaveLength(0);
    expect(await db.select().from(schema.syncRuns)).toHaveLength(0);
  });

  it("rejects inserts carrying a foreign workspace_id", async () => {
    await expectDbError(
      withWorkspace(db, { workspaceId: workspaceA }, (tx) =>
        tx.insert(schema.connections).values({
          workspaceId: workspaceB,
          connectorId: "demo",
          name: "smuggled",
        }),
      ),
      /row-level security/,
    );
    await expectDbError(
      withWorkspace(db, { workspaceId: workspaceA }, (tx) =>
        tx.insert(schema.connectionState).values({
          connectionId: connectionA,
          workspaceId: workspaceB,
        }),
      ),
      /row-level security/,
    );
    await expectDbError(
      withWorkspace(db, { workspaceId: workspaceA }, (tx) =>
        tx.insert(schema.observations).values({
          workspaceId: workspaceB,
          connectionId: connectionA,
          metricDefinitionId: metricId,
          sourceTimestamp: sourceTime,
          value: 9,
        }),
      ),
      /row-level security/,
    );
  });

  it("keeps installation-level catalogs visible without a tenant context", async () => {
    const connectors = await db.select().from(schema.connectors);
    // custom-api: the catalog row migration 0085 inserts.
    expect(connectors.map((c) => c.id).sort()).toEqual(["custom-api", "demo"]);
    const metrics = await db.select().from(schema.metricDefinitions);
    expect(metrics.map((m) => m.key)).toEqual(["requests"]);
  });

  it("gives the app role no write access to the catalog", async () => {
    for (const statement of [
      sql`insert into connectors (id, version, manifest) values ('x', '1.0.0', '{}')`,
      sql`update connectors set version = '9.9.9'`,
      sql`delete from metric_definitions`,
      sql`update metric_definitions set unit = 'forged'`,
    ]) {
      await expectDbError(db.execute(statement), /permission denied/);
    }
  });

  it("defaults auth_state and consecutive_failures on connection_state", async () => {
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const states = await tx.select().from(schema.connectionState);
      expect(states[0]!.authState).toBe("ok");
      expect(states[0]!.consecutiveFailures).toBe(0);
    });
  });
});

describe("observation identity and revisions", () => {
  it("keys on connection, metric, series and time; a revision replaces the value", async () => {
    // Same data points as the seeded ones, dimensions in another key order.
    const reordered = observationRows(connectionA, workspaceA).map((row) => ({
      ...row,
      dimensions: { method: "GET", route: "/" },
      value: row.value + 100,
    }));
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const count = async () => {
        const [row] = await tx.execute<{ count: string }>(
          sql`select count(*)::text as count from observations where connection_id = ${connectionA}`,
        );
        return Number(row!.count);
      };
      const before = await count();

      // The database derives one series_key regardless of key order, so the
      // primary key rejects a plain insert…
      await expect(
        tx.transaction((nested) =>
          nested.insert(schema.observations).values(reordered),
        ),
      ).rejects.toThrow();

      // …and an upsert revises the existing rows instead of adding new ones.
      const revised = await tx
        .insert(schema.observations)
        .values(reordered)
        .onConflictDoUpdate({
          target: [
            schema.observations.connectionId,
            schema.observations.metricDefinitionId,
            schema.observations.seriesKey,
            schema.observations.sourceTimestamp,
          ],
          set: { value: sql`excluded.value` },
          setWhere: sql`${schema.observations.value} is distinct from excluded.value`,
        })
        .returning({ value: schema.observations.value });
      expect(revised.map((row) => row.value).sort()).toEqual([101, 102]);
      expect(await count()).toBe(before);

      // Re-sending identical values touches nothing.
      const unchanged = await tx
        .insert(schema.observations)
        .values(reordered)
        .onConflictDoUpdate({
          target: [
            schema.observations.connectionId,
            schema.observations.metricDefinitionId,
            schema.observations.seriesKey,
            schema.observations.sourceTimestamp,
          ],
          set: { value: sql`excluded.value` },
          setWhere: sql`${schema.observations.value} is distinct from excluded.value`,
        })
        .returning({ value: schema.observations.value });
      expect(unchanged).toEqual([]);
    });
  });
});

describe("migration idempotency", () => {
  it(
    "applies the full migration chain twice on the same database",
    async () => {
      await expect(runMigrations(testDb.adminUrl)).resolves.toBeUndefined();
    },
    TEST_DATABASE_SETUP_TIMEOUT_MS,
  );
});

describe("workspace sync runs", () => {
  const base = new Date("2030-03-01T12:00:00Z");
  const at = (minutes: number) => new Date(base.getTime() + minutes * 60_000);
  let secondConnectionA: string;

  function run(
    workspaceId: string,
    connectionId: string,
    status: string,
    startedAt: Date,
    id?: string,
    errorClass?: string,
  ) {
    return {
      ...(id ? { id } : {}),
      workspaceId,
      connectionId,
      mode: "incremental",
      requestedFrom: startedAt,
      requestedTo: startedAt,
      attempt: 1,
      status,
      startedAt,
      ...(errorClass ? { errorClass } : {}),
    };
  }

  beforeAll(async () => {
    secondConnectionA = await withWorkspace(
      db,
      { workspaceId: workspaceA },
      (tx) =>
        tx
          .insert(schema.connections)
          .values({
            workspaceId: workspaceA,
            connectorId: "demo",
            name: "A second",
          })
          .returning({ id: schema.connections.id })
          .then((rows) => rows[0]!.id),
    );
    await withWorkspace(db, { workspaceId: workspaceA }, (tx) =>
      tx.insert(schema.syncRuns).values([
        run(workspaceA, connectionA, "succeeded", at(0)),
        run(workspaceA, connectionA, "failed", at(10)),
        run(workspaceA, connectionA, "failed", at(20)),
        run(workspaceA, secondConnectionA, "continued", at(30)),
        run(workspaceA, secondConnectionA, "running", at(40)),
        // A used-up request limit: recorded as failed, but no failure
        // (#781, the engine's rule).
        run(
          workspaceA,
          secondConnectionA,
          "failed",
          at(45),
          undefined,
          "rate_limited",
        ),
        // Same start time: ordered by id, newest first.
        run(
          workspaceA,
          secondConnectionA,
          "succeeded",
          at(50),
          "00000000-0000-4000-8000-0000000000aa",
        ),
        run(
          workspaceA,
          secondConnectionA,
          "succeeded",
          at(50),
          "00000000-0000-4000-8000-0000000000bb",
        ),
      ]),
    );
    await withWorkspace(db, { workspaceId: workspaceB }, (tx) =>
      tx
        .insert(schema.syncRuns)
        .values([
          run(workspaceB, connectionB, "failed", at(5)),
          run(workspaceB, connectionB, "succeeded", at(55)),
        ]),
    );
  });

  const page = { limit: 100, offset: 0 };

  it("returns only the workspace's runs under netrics_app, also when called with another workspace's id in the same transaction context", async () => {
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const own = await listWorkspaceSyncRuns(tx, workspaceA, page);
      expect(own.rows.length).toBeGreaterThan(0);
      expect(own.rows.every((r) => r.workspaceId === workspaceA)).toBe(true);
      const foreign = await listWorkspaceSyncRuns(tx, workspaceB, page);
      expect(foreign).toEqual({ rows: [], total: 0 });
      const foreignFilter = await listWorkspaceSyncRuns(tx, workspaceA, {
        ...page,
        connectionId: connectionB,
      });
      expect(foreignFilter).toEqual({ rows: [], total: 0 });
      const summary = await summarizeSyncRuns(tx, workspaceB, at(-60));
      expect(summary.runs).toBe(0);
    });
  });

  it("orders by startedAt desc, then id, and names the connection", async () => {
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const { rows } = await listWorkspaceSyncRuns(tx, workspaceA, {
        ...page,
        result: "succeeded",
      });
      const recent = rows.filter((r) => r.startedAt >= at(0));
      expect(recent[0]!.id.endsWith("bb")).toBe(true);
      expect(recent[1]!.id.endsWith("aa")).toBe(true);
      expect(recent[0]!.connectionName).toBe("A second");
      expect(recent[0]!.connectorId).toBe("demo");
      const times = rows.map((r) => r.startedAt.getTime());
      expect([...times].sort((x, y) => y - x)).toEqual(times);
    });
  });

  it("offset past the end returns no rows and the full total", async () => {
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const all = await listWorkspaceSyncRuns(tx, workspaceA, page);
      const past = await listWorkspaceSyncRuns(tx, workspaceA, {
        limit: 25,
        offset: 1000,
      });
      expect(past.rows).toEqual([]);
      expect(past.total).toBe(all.total);
      const firstPage = await listWorkspaceSyncRuns(tx, workspaceA, {
        limit: 2,
        offset: 0,
      });
      expect(firstPage.rows).toHaveLength(2);
      expect(firstPage.total).toBe(all.total);
    });
  });

  it("result and connectionId filter together", async () => {
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const failed = await listWorkspaceSyncRuns(tx, workspaceA, {
        ...page,
        connectionId: connectionA,
        result: "failed",
      });
      expect(failed.total).toBe(2);
      expect(failed.rows.every((r) => r.status === "failed")).toBe(true);
      const both = await listWorkspaceSyncRuns(tx, workspaceA, {
        ...page,
        connectionId: secondConnectionA,
        result: "succeeded",
      });
      expect(both.total).toBe(3);
      // Its one failed row is a rate limit: no failure.
      const none = await listWorkspaceSyncRuns(tx, workspaceA, {
        ...page,
        connectionId: secondConnectionA,
        result: "failed",
      });
      expect(none).toEqual({ rows: [], total: 0 });
      const all = await listWorkspaceSyncRuns(tx, workspaceA, {
        ...page,
        connectionId: secondConnectionA,
      });
      expect(all.rows.some((r) => r.errorClass === "rate_limited")).toBe(true);
    });
  });

  it("summarizeSyncRuns counts only runs started since the given time and counts a connection once in failingConnections", async () => {
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      // The rate-limited run counts as a run, not as failed, and does not
      // make its connection a failing one.
      const summary = await summarizeSyncRuns(tx, workspaceA, at(0));
      expect(summary).toEqual({
        runs: 8,
        succeeded: 4,
        failed: 2,
        running: 1,
        failingConnections: 1,
      });
      const later = await summarizeSyncRuns(tx, workspaceA, at(25));
      expect(later).toEqual({
        runs: 5,
        succeeded: 3,
        failed: 0,
        running: 1,
        failingConnections: 0,
      });
    });
  });

  it("does not list or count a run of a draft connection", async () => {
    const ownerClient = postgres(testDb.adminUrl, { max: 1 });
    let draftId: string;
    try {
      await ownerClient`
        insert into connectors (id, version, manifest)
        values ('custom-api', '1.0.0', '{"id":"custom-api"}')
        on conflict (id) do nothing`;
      const [draft] = await ownerClient`
        insert into connections (workspace_id, connector_id, name, status)
        values (${workspaceA}, 'custom-api', 'Builder draft', 'draft')
        returning id`;
      draftId = draft!.id as string;
      await ownerClient`
        insert into sync_runs
          (workspace_id, connection_id, mode, requested_from, requested_to,
           attempt, status, started_at)
        values (${workspaceA}, ${draftId}, 'incremental', ${at(60)}, ${at(60)},
           1, 'failed', ${at(60)})`;
    } finally {
      await ownerClient.end({ timeout: 5 });
    }
    await withWorkspace(db, { workspaceId: workspaceA }, async (tx) => {
      const listed = await listWorkspaceSyncRuns(tx, workspaceA, page);
      expect(listed.rows.some((r) => r.connectionId === draftId)).toBe(false);
      expect(listed.total).toBe(8 + 1);
      const byDraft = await listWorkspaceSyncRuns(tx, workspaceA, {
        ...page,
        connectionId: draftId,
      });
      expect(byDraft).toEqual({ rows: [], total: 0 });
      const summary = await summarizeSyncRuns(tx, workspaceA, at(55));
      expect(summary.runs).toBe(0);
      expect(summary.failed).toBe(0);
    });
  });
});
