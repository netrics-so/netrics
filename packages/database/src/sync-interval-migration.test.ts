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

// The connection sync interval migration (#962) on data in the previous
// shape: connections keep every column and their schedule. A custom API
// connection whose effective interval differs from its pinned definition's
// keeps that interval as its own; every other connection follows its
// default. Found by its name, not its number.

const TAG_SUFFIX = "_connection_sync_interval";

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
const ids: Record<
  "bundled" | "custom" | "customDefault" | "customUnset",
  string
> = { bundled: "", custom: "", customDefault: "", customUnset: "" };

beforeAll(async () => {
  test = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(test.adminUrl, { max: 1, onnotice: () => undefined });
  const [workspace] =
    await owner`insert into workspaces(name) values ('Existing') returning id`;
  const workspaceId = workspace!.id as string;
  await owner`insert into connectors(id,version,manifest) values ('migration-interval','1.0.0','{}')
    on conflict do nothing`;
  await owner`insert into connectors(id,version,manifest) values ('custom-api','1.0.0','{}')
    on conflict do nothing`;
  const [definition] = await owner`
    insert into custom_api_definitions (workspace_id, name, current_version)
    values (${workspaceId}, 'Shop', 2) returning id`;
  const version = async (n: number, document: Record<string, unknown>) => {
    const [row] = await owner`
      insert into custom_api_definition_versions
        (workspace_id, definition_id, version, schema_version, document,
         document_sha256, dataset_versions)
      values (${workspaceId}, ${definition!.id as string}, ${n}, 1,
        ${owner.json(document as never)}, ${"a".repeat(64)}, '{}'::jsonb)
      returning id`;
    return row!.id as string;
  };
  // Refreshes every 2 hours; an older document without defaults (60 min).
  const v1 = await version(1, {
    schemaVersion: 1,
    name: "Shop",
    defaults: { refreshMinutes: 120, timeZone: "UTC" },
  });
  const v2 = await version(2, { schemaVersion: 1, name: "Shop" });
  const connection = async (
    connectorId: string,
    pin: { version: string } | null,
    pollIntervalSeconds: number,
  ) => {
    const [row] = await owner`
      insert into connections (workspace_id, connector_id, name,
        custom_api_definition_version_id, custom_api_environment_id)
      values (${workspaceId}, ${connectorId}, 'Shop',
        ${pin?.version ?? null}, ${pin ? "production" : null})
      returning id`;
    await owner`
      insert into connection_state (connection_id, workspace_id,
        poll_interval_seconds, next_due_at, last_success_at)
      values (${row!.id as string}, ${workspaceId}, ${pollIntervalSeconds},
        '2026-12-01T12:00:00Z', '2026-12-01T10:00:00Z')`;
    return row!.id as string;
  };
  ids.bundled = await connection("migration-interval", null, 7200);
  // Created with refreshMinutes 30 against a 2-hour definition.
  ids.custom = await connection("custom-api", { version: v1 }, 1800);
  ids.customDefault = await connection("custom-api", { version: v1 }, 7200);
  ids.customUnset = await connection("custom-api", { version: v2 }, 3600);
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

// The test applies the remaining migrations.
vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });
afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

it("keeps connections and their schedule, and a custom API's own interval", async () => {
  const before = await owner`select * from connections order by id`;
  const state =
    await owner`select * from connection_state order by connection_id`;
  await test.migrate();
  const after = await owner`select * from connections order by id`;
  // disabled_datasets: added by a later migration (#964).
  expect(
    after.map(
      ({ sync_interval_seconds: _s, disabled_datasets: _d, ...row }) => row,
    ),
  ).toEqual(before);
  // dataset_catch_up: added by a later migration (#964).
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
  const chosen = Object.fromEntries(
    after.map((row) => [row.id as string, row.sync_interval_seconds]),
  );
  expect(chosen).toEqual({
    [ids.bundled]: null,
    [ids.custom]: 1800,
    [ids.customDefault]: null,
    [ids.customUnset]: null,
  });
  // An interval of its own is positive.
  await expect(
    owner`update connections set sync_interval_seconds = 0 where id = ${ids.bundled}`,
  ).rejects.toThrow(/connections_sync_interval_positive/);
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
