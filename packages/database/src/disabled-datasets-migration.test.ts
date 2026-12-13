import { readFileSync } from "node:fs";
import path from "node:path";

import postgres from "postgres";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { migrationsFolder } from "./index.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// The disabled datasets migration (#964) on data in the previous shape:
// connections keep every column, and every existing connection syncs every
// dataset (nothing turned off). Found by its name, not its number.

const TAG_SUFFIX = "_connection_disabled_datasets";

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

let test: TestDatabase;
let owner: postgres.Sql;

beforeAll(async () => {
  test = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(test.adminUrl, { max: 1, onnotice: () => undefined });
  const [workspace] =
    await owner`insert into workspaces(name) values ('Existing') returning id`;
  const workspaceId = workspace!.id as string;
  await owner`insert into connectors(id,version,manifest) values ('migration-datasets','1.0.0','{}')
    on conflict do nothing`;
  for (const name of ["Billing", "Usage"]) {
    const [row] = await owner`
      insert into connections (workspace_id, connector_id, name, config,
        retention_choice, sync_interval_seconds)
      values (${workspaceId}, 'migration-datasets', ${name},
        ${owner.json({ project: name })}, ${owner.json({ costs: 30 })}, 3600)
      returning id`;
    await owner`
      insert into connection_state (connection_id, workspace_id,
        poll_interval_seconds, next_due_at, last_success_at,
        backfilled_datasets)
      values (${row!.id as string}, ${workspaceId}, 3600,
        '2026-12-01T12:00:00Z', '2026-12-01T10:00:00Z',
        ${owner.json({ costs: 1 })})`;
  }
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

// The test applies the remaining migrations.
vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });
afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

it("keeps connections and their state, with nothing turned off", async () => {
  const before = await owner`select * from connections order by id`;
  const state =
    await owner`select * from connection_state order by connection_id`;
  await test.migrate();
  const after = await owner`select * from connections order by id`;
  expect(after.map(({ disabled_datasets: _d, ...row }) => row)).toEqual(before);
  expect(after.map((row) => row.disabled_datasets)).toEqual([[], []]);
  const stateAfter =
    await owner`select * from connection_state order by connection_id`;
  expect(
    stateAfter.map(
      ({
        dataset_catch_up: _c,
        interrupted_refreshes: _i,
        // Added by a later migration (#1193).
        failed_syncs: _f,
        failed_sync_job_id: _j,
        ...row
      }) => row,
    ),
  ).toEqual(state);
  expect(stateAfter.every((row) => row.dataset_catch_up.length === 0)).toBe(
    true,
  );
  // A new connection starts with nothing turned off.
  const [created] = await owner`
    insert into connections (workspace_id, connector_id, name)
    select workspace_id, connector_id, 'New' from connections limit 1
    returning disabled_datasets`;
  expect(created!.disabled_datasets).toEqual([]);
});

it("gives up after 5 s instead of queueing requests behind a lock on connections", async () => {
  const waiting = await createTestDatabase({ upTo: lastBefore() });
  const reader = postgres(waiting.adminUrl, {
    max: 1,
    onnotice: () => undefined,
  });
  try {
    const started = Date.now();
    await reader.begin(async (tx) => {
      // A long request holding connections: ALTER TABLE has to wait for it.
      await tx`select count(*) from connections`;
      // 55P03 lock_not_available: the lock timeout, not a hang.
      await expect(waiting.migrate()).rejects.toMatchObject({
        cause: { code: "55P03" },
      });
    });
    expect(Date.now() - started).toBeLessThan(30_000);
  } finally {
    await reader.end({ timeout: 5 });
  }
});
