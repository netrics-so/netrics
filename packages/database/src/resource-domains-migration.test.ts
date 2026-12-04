import postgres from "postgres";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Migration 0101 (#987): connection resources get nullable domains. Rows
// stored before it keep every column and have no domains; new rows may name
// some or none.

let test: TestDatabase, owner: postgres.Sql, connectionId: string;

beforeAll(async () => {
  test = await createTestDatabase({ upTo: "0100_screen_change_notify" });
  owner = postgres(test.adminUrl, { max: 1 });
  const [workspace] =
    await owner`insert into workspaces(name) values ('Existing') returning id`;
  await owner`insert into connectors(id,version,manifest) values ('migration-domains','1.0.0','{}')`;
  const [connection] =
    await owner`insert into connections(workspace_id,connector_id,name) values (${workspace!.id as string},'migration-domains','Sites') returning id, workspace_id`;
  connectionId = connection!.id as string;
  await owner`insert into connection_resources(connection_id,workspace_id,resource_id,name,kind,discovered_at)
    values (${connectionId},${connection!.workspace_id as string},'prj_1','focus-site','project','2026-11-01T00:00:00Z'),
           (${connectionId},${connection!.workspace_id as string},'prj_2','other-site','project','2026-11-02T00:00:00Z')`;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

// The test applies the remaining migrations.
vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });
afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

it("keeps existing resources as they were, without domains", async () => {
  const before =
    await owner`select * from connection_resources order by resource_id`;
  await test.migrate();
  const after =
    await owner`select * from connection_resources order by resource_id`;
  expect(after.map(({ domains: _domains, ...row }) => row)).toEqual(before);
  expect(after.map((row) => row.domains)).toEqual([null, null]);
  // A discovery may name domains, or none.
  await owner`update connection_resources set domains = ${["focus.app"]} where resource_id = 'prj_1'`;
  await owner`update connection_resources set domains = ${[]} where resource_id = 'prj_2'`;
  expect(
    (
      await owner`select domains from connection_resources where connection_id = ${connectionId} order by resource_id`
    ).map((row) => row.domains),
  ).toEqual([["focus.app"], []]);
});
