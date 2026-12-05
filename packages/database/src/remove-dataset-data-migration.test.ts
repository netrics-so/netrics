import { readFileSync } from "node:fs";
import path from "node:path";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sourceDatasetSchema } from "@netrics/contracts";

import * as auth from "./auth-schema.js";
import { removeConnectionDatasetData } from "./connections.js";
import { withWorkspace } from "./context.js";
import { ingestDatasetPage } from "./datasets.js";
import { migrationsFolder } from "./index.js";
import * as schema from "./schema.js";
import {
  createTestDatabase,
  provisionTestRoles,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// The remove-dataset-data migration (#1023) on data in the previous shape:
// it only adds a function, so stored datasets, generations and records are
// untouched until someone removes a turned-off dataset's data, which then
// goes in the caller's workspace only. Found by its name, not its number.

const TAG_SUFFIX = "_remove_dataset_data";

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

const costs = sourceDatasetSchema.parse({
  key: "costs",
  name: "Costs",
  version: 1,
  keyFields: ["id"],
  grain: "one row",
  mode: "upsert",
  retentionDays: null,
  fields: [
    {
      id: "id",
      name: "ID",
      type: "string",
      nullable: false,
      classification: "internal",
    },
  ],
});

let test: TestDatabase;
let owner: postgres.Sql;
let app: postgres.Sql;
let db: ReturnType<typeof drizzle<typeof schema & typeof auth>>;
const workspaces: string[] = [];
const connections: string[] = [];

beforeAll(async () => {
  test = await createTestDatabase({ upTo: lastBefore() });
  // The seed writes as the app role: it can log in on a fresh cluster too.
  await provisionTestRoles();
  owner = postgres(test.adminUrl, { max: 1, onnotice: () => undefined });
  app = postgres(test.appUrl, { max: 2, onnotice: () => undefined });
  db = drizzle(app, { schema: { ...schema, ...auth } });
  await owner`insert into connectors(id,version,manifest) values ('migration-remove','1.0.0','{}')`;
  for (const name of ["Mine", "Other"]) {
    const [workspace] =
      await owner`insert into workspaces(name) values (${name}) returning id`;
    const workspaceId = workspace!.id as string;
    // Turned off on both connections, with rows stored before (#964).
    const [connection] = await owner`
      insert into connections (workspace_id, connector_id, name, disabled_datasets)
      values (${workspaceId}, 'migration-remove', ${name}, '{costs}')
      returning id`;
    const connectionId = connection!.id as string;
    await withWorkspace(db, { workspaceId }, (tx) =>
      ingestDatasetPage(tx, {
        workspaceId,
        connectionId,
        definition: costs,
        page: {
          datasetKey: "costs",
          schemaVersion: 1,
          refreshKey: "r1",
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: ["a", "b"].map((id) => ({ values: { id } })),
        },
        now: new Date(),
      }),
    );
    workspaces.push(workspaceId);
    connections.push(connectionId);
  }
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

// The test applies the remaining migrations.
vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });
afterAll(async () => {
  await app?.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
});

const stored = () => owner`
  select d.workspace_id, d.has_published_data,
    (select count(*)::int from data_generations g where g.dataset_id = d.id) as generations,
    (select count(*)::int from data_records r join data_generations g
      on g.id = r.generation_id where g.dataset_id = d.id) as records,
    (select count(*)::int from data_refreshes f where f.dataset_id = d.id) as refreshes
  from data_datasets d order by d.workspace_id`;

it("keeps stored data, and removes a turned-off dataset's in its own workspace only", async () => {
  const before = await stored();
  expect(before.map((row) => row.generations)).toEqual([1, 1]);
  await test.migrate();
  expect(await stored()).toEqual(before);

  const [mine, other] = workspaces as [string, string];
  const [mineConnection, otherConnection] = connections as [string, string];
  // Another workspace's connection, named from this one: nothing happens.
  await expect(
    withWorkspace(db, { workspaceId: mine }, (tx) =>
      removeConnectionDatasetData(tx, {
        workspaceId: mine,
        connectionId: otherConnection,
        key: "costs",
      }),
    ),
  ).resolves.toBe(false);
  // Another workspace named outright: refused.
  await expect(
    withWorkspace(db, { workspaceId: mine }, (tx) =>
      removeConnectionDatasetData(tx, {
        workspaceId: other,
        connectionId: otherConnection,
        key: "costs",
      }),
    ),
  ).rejects.toThrow();
  // A dataset that is on: refused.
  await expect(
    withWorkspace(db, { workspaceId: mine }, (tx) =>
      removeConnectionDatasetData(tx, {
        workspaceId: mine,
        connectionId: mineConnection,
        key: "orders",
      }),
    ),
  ).resolves.toBe(false);
  expect(await stored()).toEqual(before);

  await expect(
    withWorkspace(db, { workspaceId: mine }, (tx) =>
      removeConnectionDatasetData(tx, {
        workspaceId: mine,
        connectionId: mineConnection,
        key: "costs",
      }),
    ),
  ).resolves.toBe(true);
  const after = await stored();
  const index = before.findIndex((row) => row.workspace_id === mine);
  expect(after[index]).toEqual({
    workspace_id: mine,
    has_published_data: false,
    generations: 0,
    records: 0,
    refreshes: 0,
  });
  expect(after[1 - index]).toEqual(before[1 - index]);
});
