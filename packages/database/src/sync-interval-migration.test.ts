import postgres from "postgres";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Migration 0103 (#962): a connection's own sync interval, nullable.
// Connections stored before it keep every column and their effective
// interval, and follow their default (no interval of their own).

let test: TestDatabase, owner: postgres.Sql, connectionId: string;

beforeAll(async () => {
  test = await createTestDatabase({
    upTo: "0102_device_sibling_refresh_tokens",
  });
  owner = postgres(test.adminUrl, { max: 1 });
  const [workspace] =
    await owner`insert into workspaces(name) values ('Existing') returning id`;
  await owner`insert into connectors(id,version,manifest) values ('migration-interval','1.0.0','{}')`;
  const [connection] =
    await owner`insert into connections(workspace_id,connector_id,name) values (${workspace!.id as string},'migration-interval','Shop') returning id, workspace_id`;
  connectionId = connection!.id as string;
  await owner`insert into connection_state(connection_id,workspace_id,poll_interval_seconds,next_due_at,last_success_at)
    values (${connectionId},${connection!.workspace_id as string},7200,'2026-12-01T12:00:00Z','2026-12-01T10:00:00Z')`;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

// The test applies the remaining migrations.
vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });
afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

it("keeps existing connections and their schedule, following their default", async () => {
  const before = await owner`select * from connections`;
  const state = await owner`select * from connection_state`;
  await test.migrate();
  const after = await owner`select * from connections`;
  expect(
    after.map(({ sync_interval_seconds: _interval, ...row }) => row),
  ).toEqual(before);
  expect(after.map((row) => row.sync_interval_seconds)).toEqual([null]);
  expect(await owner`select * from connection_state`).toEqual(state);
  // An interval of its own is positive.
  await owner`update connections set sync_interval_seconds = 1800 where id = ${connectionId}`;
  await expect(
    owner`update connections set sync_interval_seconds = 0 where id = ${connectionId}`,
  ).rejects.toThrow(/connections_sync_interval_positive/);
});
