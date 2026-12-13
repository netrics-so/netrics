import { readFileSync } from "node:fs";
import path from "node:path";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { migrationsFolder } from "./index.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Failed syncs in a row (#1193) on data in the previous shape: the count
// of failed attempts stands in for the failed syncs, so a connection
// already in an outage stays one and a single failure stays one. A
// failing connection's job that waits to retry (or retries now) is the
// sync already counted, so its next failed attempt does not count again.
// Found by its name, not its number.

const TAG_SUFFIX = "_failed_syncs";

function lastBefore(): string {
  const journal = JSON.parse(
    readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8"),
  ) as { entries: Array<{ tag: string }> };
  const at = journal.entries.findIndex((entry) =>
    entry.tag.endsWith(TAG_SUFFIX),
  );
  expect(at).toBeGreaterThan(0);
  return journal.entries[at - 1]!.tag;
}

let testDb: TestDatabase;
let owner: postgres.Sql;
let workspaceId: string;
const ids: Record<string, string> = {};
const jobs: Record<string, string> = {};

async function job(
  key: string,
  connection: string,
  kind: string,
  status: string,
  attempts: number,
  createdAt = "2026-12-13T10:00:00Z",
): Promise<void> {
  const [row] = await owner`
    insert into jobs (kind, workspace_id, connection_id, status, attempts,
      created_at)
    values (${kind}, ${workspaceId}, ${ids[connection]!}, ${status},
      ${attempts}, ${createdAt})
    returning id`;
  jobs[key] = row!.id as string;
}

async function connection(
  name: string,
  authState: string,
  failures: number,
): Promise<void> {
  const [row] = await owner`
    insert into connections (workspace_id, connector_id, name)
    values (${workspaceId}, 'demo', ${name}) returning id`;
  ids[name] = row!.id as string;
  await owner`
    insert into connection_state
      (connection_id, workspace_id, auth_state, consecutive_failures)
    values (${ids[name]!}, ${workspaceId}, ${authState}, ${failures})`;
}

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });
  const [workspace] = await owner`
    insert into workspaces (name) values ('W') returning id`;
  workspaceId = workspace!.id as string;
  await owner`
    insert into connectors (id, version, manifest)
    values ('demo', '0.1.0', '{}'::jsonb)
    on conflict (id) do nothing`;
  await connection("healthy", "ok", 0);
  await connection("once", "outage", 1);
  await connection("outage", "outage", 6);
  await connection("refused", "auth_failed", 3);
  await connection("retrying", "outage", 1);
  await connection("backfilling", "outage", 2);
  await connection("fresh", "outage", 1);
  // Waiting to retry after its first failed attempt.
  await job("retry", "retrying", "connection.sync", "pending", 1);
  // An older retry that died, then a backfill retrying now.
  await job(
    "dead",
    "backfilling",
    "connection.sync",
    "dead",
    8,
    "2026-12-13T08:00:00Z",
  );
  await job(
    "backfill",
    "backfilling",
    "connection.backfill",
    "running",
    2,
    "2026-12-13T09:00:00Z",
  );
  // A new sync, not tried yet: its failure is a sync of its own.
  await job("new", "fresh", "connection.sync", "pending", 0);
  // A healthy connection's retry is no failed sync.
  await job("healthy", "healthy", "connection.sync", "pending", 1);
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

afterAll(async () => {
  await owner?.end({ timeout: 5 }).catch(() => undefined);
  await testDb?.drop();
});

describe("the failed-syncs migration", () => {
  it("starts each count at the failed attempts, and marks a retrying job as counted", async () => {
    await testDb.migrate();
    const rows = await owner`
      select connection_id, auth_state, consecutive_failures, failed_syncs,
        failed_sync_job_id
      from connection_state`;
    const by = Object.fromEntries(
      rows.map((row) => [row.connection_id as string, row]),
    );
    expect(by[ids.healthy!]).toMatchObject({
      auth_state: "ok",
      consecutive_failures: 0,
      failed_syncs: 0,
      failed_sync_job_id: null,
    });
    expect(by[ids.once!]).toMatchObject({ failed_syncs: 1 });
    expect(by[ids.outage!]).toMatchObject({
      auth_state: "outage",
      consecutive_failures: 6,
      failed_syncs: 6,
    });
    expect(by[ids.refused!]).toMatchObject({ failed_syncs: 3 });
    // The job retrying for a failing connection is the counted sync.
    expect(by[ids.retrying!]).toMatchObject({
      failed_syncs: 1,
      failed_sync_job_id: jobs.retry,
    });
    expect(by[ids.backfilling!]).toMatchObject({
      failed_syncs: 2,
      failed_sync_job_id: jobs.backfill,
    });
    expect(by[ids.fresh!]).toMatchObject({ failed_sync_job_id: null });
    // A new row starts at none.
    const [row] = await owner`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'demo', 'new') returning id`;
    const [state] = await owner`
      insert into connection_state (connection_id, workspace_id)
      values (${row!.id as string}, ${workspaceId})
      returning failed_syncs, failed_sync_job_id`;
    expect(state).toEqual({ failed_syncs: 0, failed_sync_job_id: null });
  });
});
