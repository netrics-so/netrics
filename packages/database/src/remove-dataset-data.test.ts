import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sourceDatasetSchema } from "@netrics/contracts";

import * as auth from "./auth-schema.js";
import {
  dataCacheAdmissible,
  removeConnectionDatasetData,
} from "./connections.js";
import { withWorkspace } from "./context.js";
import { lockWorkspaceIngestion } from "./connection-retention.js";
import { ingestDatasetPage } from "./datasets.js";
import * as schema from "./schema.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Removing a turned-off dataset's data (#1023) against derived results:
// a prepared generation or snapshot admitted concurrently is either
// deleted with it or not written (data_cache_admissible), and derived
// results of other datasets stay, also when the removal is repeated.

vi.setConfig({ testTimeout: 30_000 });

const definition = (key: string) =>
  sourceDatasetSchema.parse({
    key,
    name: key,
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
let workspaceId: string;
let preparationId: string;

beforeAll(async () => {
  test = await createTestDatabase();
  owner = postgres(test.adminUrl, { max: 1, onnotice: () => undefined });
  app = postgres(test.appUrl, { max: 4, onnotice: () => undefined });
  db = drizzle(app, { schema: { ...schema, ...auth } });
  await owner`insert into connectors(id,version,manifest) values ('remove-cache','1.0.0','{}')`;
  const [workspace] =
    await owner`insert into workspaces(name) values ('Cache') returning id`;
  workspaceId = workspace!.id as string;
  const [preparation] = await owner`
    insert into data_preparations (workspace_id, name, graph)
    values (${workspaceId}, 'Prep', '{}') returning id`;
  preparationId = preparation!.id as string;
  await owner`
    insert into data_preparation_versions
      (preparation_id, workspace_id, version, graph, output_schemas, dependencies)
    values (${preparationId}, ${workspaceId}, 1, '{}', '{}', '{}')`;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
});

/** A connection with costs (turned off) and orders, one generation each. */
async function seed() {
  const [connection] = await owner`
    insert into connections (workspace_id, connector_id, name, disabled_datasets)
    values (${workspaceId}, 'remove-cache', 'C', '{costs}') returning id`;
  const connectionId = connection!.id as string;
  const ids: Record<string, { dataset: string; generation: string }> = {};
  for (const key of ["costs", "orders"]) {
    await withWorkspace(db, { workspaceId }, (tx) =>
      ingestDatasetPage(tx, {
        workspaceId,
        connectionId,
        definition: definition(key),
        page: {
          datasetKey: key,
          schemaVersion: 1,
          refreshKey: "r1",
          pageKey: "p1",
          previousPageKey: null,
          complete: true,
          records: [{ values: { id: "a" } }],
        },
        now: new Date(),
      }),
    );
    const [row] = await owner`
      select d.id as dataset, g.id as generation from data_datasets d
      join data_generations g on g.dataset_id = d.id
      where d.connection_id = ${connectionId} and d.key = ${key}`;
    ids[key] = {
      dataset: row!.dataset as string,
      generation: row!.generation as string,
    };
  }
  return { connectionId, costs: ids.costs!, orders: ids.orders! };
}

/** A prepared generation (cache entry) read from `generations`. */
async function cache(sql: postgres.Sql, generations: Record<string, string>) {
  const [row] = await sql`
    insert into data_prepared_generations (workspace_id, preparation_id,
      version, input_key, generations, outputs, byte_size, expires_at)
    values (${workspaceId}, ${preparationId}, 1, ${crypto.randomUUID()},
      ${JSON.stringify(generations)}::text::jsonb, '{}', 2, now() + interval '1 day')
    returning id`;
  return row!.id as string;
}

const remove = (connectionId: string) =>
  withWorkspace(db, { workspaceId }, async (tx) => {
    await lockWorkspaceIngestion(tx, workspaceId);
    return removeConnectionDatasetData(tx, {
      workspaceId,
      connectionId,
      key: "costs",
    });
  });

/** data_cache_admissible on a raw transaction. */
async function admissible(sql: postgres.Sql, generation: string) {
  const [row] = await sql`
    select data_cache_admissible(${workspaceId}::uuid,
      ${[generation]}::uuid[]) as ok`;
  return row!.ok as boolean;
}

const exists = async (id: string) =>
  (await owner`select 1 from data_prepared_generations where id = ${id}`)
    .length === 1;

describe("derived results and removed dataset data (#1023)", () => {
  it("deletes entries of the dataset and those built on them, keeps others, also on a retry", async () => {
    const { connectionId, costs, orders } = await seed();
    const direct = await cache(owner, { [costs.dataset]: costs.generation });
    // A reference that spells the id in upper case reads the same dataset.
    const upper = await cache(owner, {
      [costs.dataset.toUpperCase()]: costs.generation.toUpperCase(),
    });
    const builtOnUpper = await cache(owner, {
      [`prepared:${preparationId}:o`]: upper.toUpperCase(),
    });
    const built = await cache(owner, {
      [`prepared:${preparationId}:o`]: direct,
    });
    const other = await cache(owner, { [orders.dataset]: orders.generation });
    expect(await remove(connectionId)).toBe(true);
    expect([
      await exists(direct),
      await exists(built),
      await exists(upper),
      await exists(builtOnUpper),
      await exists(other),
    ]).toEqual([false, false, false, false, true]);
  });

  it("waits for an admission that holds the generation, then deletes its entry", async () => {
    const { connectionId, costs } = await seed();
    let removal: Promise<boolean> | undefined;
    let id = "";
    let settled = false;
    await app.begin(async (sql) => {
      await sql`select set_config('app.workspace_id', ${workspaceId}, true)`;
      expect(
        await admissible(sql as unknown as postgres.Sql, costs.generation),
      ).toBe(true);
      removal = remove(connectionId);
      void removal.then(() => (settled = true));
      await new Promise((resolve) => setTimeout(resolve, 300));
      // The removal waits on the generation this admission holds.
      expect(settled).toBe(false);
      id = await cache(sql as unknown as postgres.Sql, {
        [costs.dataset]: costs.generation,
      });
    });
    expect(await removal).toBe(true);
    expect(await exists(id)).toBe(false);
  });

  it("refuses an admission after the removal, also one whose snapshot is older", async () => {
    const plain = await seed();
    expect(await remove(plain.connectionId)).toBe(true);
    expect(
      await withWorkspace(db, { workspaceId }, (tx) =>
        dataCacheAdmissible(tx, workspaceId, {
          [plain.costs.dataset]: plain.costs.generation,
        }),
      ),
    ).toBe(false);

    // A repeatable read transaction whose snapshot predates the removal.
    const raced = await seed();
    await expect(
      app.begin("isolation level repeatable read", async (sql) => {
        await sql`select set_config('app.workspace_id', ${workspaceId}, true)`;
        await sql`select count(*) from data_generations`;
        expect(await remove(raced.connectionId)).toBe(true);
        await admissible(
          sql as unknown as postgres.Sql,
          raced.costs.generation,
        );
      }),
    ).rejects.toMatchObject({ code: "40001" });
  });
});

describe("the write boundary for datasets turned off (#1023)", () => {
  it("refuses a refresh, a generation or a stage of an optional dataset turned off, from any writer", async () => {
    await owner`insert into connectors(id,version,manifest)
      values ('remove-optional','1.0.0','{"optionalDatasets":["costs"]}')`;
    const [connection] = await owner`
      insert into connections (workspace_id, connector_id, name)
      values (${workspaceId}, 'remove-optional', 'Optional') returning id`;
    const connectionId = connection!.id as string;
    const ingest = (key: string, refreshKey: string) =>
      withWorkspace(db, { workspaceId }, (tx) =>
        ingestDatasetPage(tx, {
          workspaceId,
          connectionId,
          definition: definition(key),
          page: {
            datasetKey: key,
            schemaVersion: 1,
            refreshKey,
            pageKey: "p1",
            previousPageKey: null,
            complete: true,
            records: [{ values: { id: "a" } }],
          },
          now: new Date(),
        }),
      );
    // On: a sync stores it.
    await ingest("costs", "r1");
    await ingest("orders", "r1");
    const [costs] = await owner`select id from data_datasets
      where connection_id = ${connectionId} and key = 'costs'`;
    await owner`update connections set disabled_datasets = '{costs,orders}'
      where id = ${connectionId}`;
    // Off: a worker that does not check the choice (an older one) cannot
    // store a page of it; a required dataset named off still stores.
    await expect(ingest("costs", "r2")).rejects.toMatchObject({
      code: "dataset_storage_failed",
    });
    await expect(ingest("orders", "r2")).resolves.toBeTruthy();
    // Direct writes as the app role are refused too.
    const direct = (statement: (sql: postgres.Sql) => Promise<unknown>) =>
      app.begin(async (sql) => {
        await sql`select set_config('app.workspace_id', ${workspaceId}, true)`;
        await statement(sql as unknown as postgres.Sql);
      });
    await expect(
      direct(
        (sql) => sql`insert into data_generations (dataset_id, workspace_id,
          schema_version, refresh_key, source_started_at, sequence, row_count,
          expires_at)
        values (${costs!.id as string}, ${workspaceId}, 1, 'direct', now(), 99, 0,
          now() + interval '1 day')`,
      ),
    ).rejects.toMatchObject({ code: "DS001" });
    await expect(
      direct(
        (sql) => sql`insert into data_connector_stages (workspace_id,
          connection_id, connector_id, key, dataset_key, schema_version,
          metadata, digest, byte_size, source_collected_at, expires_at)
        values (${workspaceId}, ${connectionId}, 'remove-optional', 'k',
          'costs', 1, '{}', '', 0, now(), now() + interval '1 hour')`,
      ),
    ).rejects.toMatchObject({ code: "DS001" });
    // On again: stored as ever.
    await owner`update connections set disabled_datasets = '{}'
      where id = ${connectionId}`;
    await expect(ingest("costs", "r3")).resolves.toBeTruthy();
  });
});
