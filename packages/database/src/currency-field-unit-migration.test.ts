import { readFileSync } from "node:fs";
import path from "node:path";

import postgres from "postgres";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { migrationsFolder } from "./index.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
  type TestDatabase,
} from "./test-db.js";

// Migration 0108 (#1024) on field schemas in the previous shape: an amount
// with a currency field and no unit gets unit "currency" wherever a field
// schema is stored. Fields with a unit, fields without a currency field,
// everything else in the documents and the order of fields stay.

const LAST_BEFORE = "0107_connection_disabled_datasets";
const MIGRATION = "0108_currency_field_unit";

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: LAST_BEFORE });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

/** The previous shape: `cost` has a currency field and no unit. */
const OLD_FIELDS = [
  { id: "id", name: "ID", type: "string", nullable: false },
  {
    id: "cost",
    name: "Cost",
    type: "decimal",
    nullable: false,
    scale: 4,
    currencyField: "currency",
  },
  {
    id: "cents",
    name: "Cents",
    type: "integer",
    nullable: true,
    unit: "currency_minor",
    currencyField: "currency",
  },
  {
    id: "price",
    name: "Price",
    type: "decimal",
    nullable: true,
    unit: "currency",
    currencyField: "currency",
  },
  {
    id: "minutes",
    name: "Minutes",
    type: "number",
    nullable: true,
    unit: "min",
  },
  { id: "currency", name: "Currency", type: "string", nullable: false },
];
const NEW_FIELDS = OLD_FIELDS.map((field) =>
  field.id === "cost" ? { ...field, unit: "currency" } : field,
);
const SHA = "0".repeat(64);

describe("migration 0108 on stored field schemas", () => {
  it("gives amounts with a currency field a unit, keeps the rest, and is idempotent", async () => {
    const owner = postgres(testDb.adminUrl, {
      max: 1,
      onnotice: () => undefined,
    });
    try {
      const [workspace] = await owner`
        insert into workspaces (name) values ('W') returning id`;
      const ws = workspace!.id as string;
      const json = (value: unknown) => owner.json(value as never);

      // Bundled catalogue and a dataset schema of a manual table.
      await owner`insert into connectors (id, version, manifest) values
        ('test-billing', '1.0.0', ${json({
          id: "test-billing",
          datasets: [
            { key: "billing", fields: OLD_FIELDS },
            { key: "plain", fields: [OLD_FIELDS[0]] },
          ],
        })}),
        ('custom-api', '1.0.0', ${json({ id: "custom-api" })}),
        ('test-plain', '1.0.0', ${json({ id: "test-plain", metrics: [] })})
        on conflict (id) do nothing`;
      const [dataset] = await owner`
        insert into data_datasets (workspace_id, kind, key, name)
        values (${ws}, 'manual', 'costs', 'Costs') returning id`;
      const definition = {
        key: "costs",
        name: "Costs",
        version: 1,
        mode: "snapshot",
        grain: "One cost",
        keyFields: ["id"],
        retentionDays: null,
        fields: OLD_FIELDS,
      };
      await owner`insert into data_schema_versions
        (dataset_id, workspace_id, version, definition) values
        (${dataset!.id}, ${ws}, 1, ${json(definition)}),
        (${dataset!.id}, ${ws}, 2, ${json({ ...definition, version: 2, fields: NEW_FIELDS })})`;

      // A custom API definition version and a builder draft.
      const stream = (fields: unknown) => ({
        key: "costs",
        name: "Costs",
        records: "data",
        fields,
        keyFields: ["id"],
        mode: "upsert",
      });
      const document = {
        schemaVersion: 2,
        name: "Shop",
        streams: [stream(OLD_FIELDS), stream([OLD_FIELDS[0]])],
      };
      const [customApi] = await owner`
        insert into custom_api_definitions (workspace_id, name, current_version)
        values (${ws}, 'Shop', 1) returning id`;
      await owner`insert into custom_api_definition_versions
        (workspace_id, definition_id, version, schema_version, document,
         document_sha256, dataset_versions)
        values (${ws}, ${customApi!.id}, 1, 2, ${json(document)}, ${SHA},
                ${json({ costs: 1 })})`;
      const [draft] = await owner`
        insert into connections (workspace_id, connector_id, name, status, config)
        values (${ws}, 'custom-api', 'Draft', 'draft',
                ${json({ draft: { step: "fields", definition: document } })})
        returning id`;
      const [unrelated] = await owner`
        insert into connections (workspace_id, connector_id, name, config)
        values (${ws}, 'test-plain', 'Plain', ${json({ fields: OLD_FIELDS })})
        returning id`;

      // A preparation version's output schemas and a model release's bindings.
      const [preparation] = await owner`
        insert into data_preparations (workspace_id, name, graph)
        values (${ws}, 'Prep', '{}'::jsonb) returning id`;
      await owner`insert into data_preparation_versions
        (preparation_id, workspace_id, version, graph, output_schemas, dependencies)
        values (${preparation!.id}, ${ws}, 1, '{}'::jsonb,
                ${json({
                  output: {
                    fields: OLD_FIELDS,
                    rowCount: 3,
                    aggregated: false,
                  },
                  other: { fields: [OLD_FIELDS[0]], rowCount: 0 },
                })}, '{}'::jsonb)`;
      const [model] = await owner`
        insert into data_models (workspace_id, name, definition)
        values (${ws}, 'Model', '{}'::jsonb) returning id`;
      const prepared = `prepared:${preparation!.id as string}:output`;
      await owner`insert into data_model_releases
        (model_id, workspace_id, version, definition, dependencies, schema_bindings)
        values (${model!.id}, ${ws}, 1, '{}'::jsonb, '{}'::jsonb,
                ${json({ [dataset!.id as string]: OLD_FIELDS, [prepared]: [OLD_FIELDS[0]] })})`;

      const read = async () => ({
        manifests: Object.fromEntries(
          (await owner`select id, manifest from connectors order by id`).map(
            (row) => [row.id as string, row.manifest as unknown],
          ),
        ),
        schemas: (
          await owner`select definition from data_schema_versions order by version`
        ).map((row) => row.definition as unknown),
        documents: (
          await owner`select document, document_sha256 from custom_api_definition_versions`
        ).map((row) => [row.document, row.document_sha256] as const),
        configs: Object.fromEntries(
          (await owner`select id, config from connections`).map((row) => [
            row.id as string,
            row.config as unknown,
          ]),
        ),
        outputs: (
          await owner`select output_schemas from data_preparation_versions`
        ).map((row) => row.output_schemas as unknown),
        bindings: (
          await owner`select schema_bindings from data_model_releases`
        ).map((row) => row.schema_bindings as unknown),
      });
      const before = await read();

      await testDb.migrate();

      const after = await read();
      expect(after.manifests["test-billing"]).toEqual({
        id: "test-billing",
        datasets: [
          { key: "billing", fields: NEW_FIELDS },
          { key: "plain", fields: [OLD_FIELDS[0]] },
        ],
      });
      expect(after.manifests["custom-api"]).toEqual(
        before.manifests["custom-api"],
      );
      expect(after.manifests["test-plain"]).toEqual(
        before.manifests["test-plain"],
      );
      expect(after.schemas).toEqual([
        { ...definition, fields: NEW_FIELDS },
        { ...definition, version: 2, fields: NEW_FIELDS },
      ]);
      const migrated = {
        ...document,
        streams: [stream(NEW_FIELDS), stream([OLD_FIELDS[0]])],
      };
      expect(after.documents).toEqual([[migrated, SHA]]);
      expect(after.configs[draft!.id as string]).toEqual({
        draft: { step: "fields", definition: migrated },
      });
      // Only drafts hold a definition in their configuration.
      expect(after.configs[unrelated!.id as string]).toEqual(
        before.configs[unrelated!.id as string],
      );
      expect(after.outputs).toEqual([
        {
          output: { fields: NEW_FIELDS, rowCount: 3, aggregated: false },
          other: { fields: [OLD_FIELDS[0]], rowCount: 0 },
        },
      ]);
      expect(after.bindings).toEqual([
        { [dataset!.id as string]: NEW_FIELDS, [prepared]: [OLD_FIELDS[0]] },
      ]);
      // The helper functions are gone.
      expect(
        await owner`select proname from pg_proc where proname like 'netrics_0108_%'`,
      ).toHaveLength(0);

      // A second run changes nothing.
      const statement = readFileSync(
        path.join(migrationsFolder, `${MIGRATION}.sql`),
        "utf8",
      );
      await owner.begin((tx) => tx.unsafe(statement));
      expect(await read()).toEqual(after);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});
