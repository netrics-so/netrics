import { sql } from "drizzle-orm";

import { preparationGraphSchema } from "@netrics/contracts";
import { sourceDatasetSchema } from "@netrics/contracts";
import {
  executePreparation,
  type DataField,
  type PreparationGraph,
} from "@netrics/domain";

import type { Database } from "./index.js";

// #1024: an amount with a currency field always has a unit now, so the
// engine (DATA_EXECUTION_VERSION 7) computes some prepared outputs
// differently: `cost * 2` over an amount stored without a unit had no
// currency, and has one now (unit `currency`, a `.currency` companion);
// `cost * hours` had unit `hour` and has `currency*hour`. A preparation
// version's output schemas and a model release's schema bindings pin what
// was computed when they were published, so a published model would read
// its own unchanged graph as a changed schema. Migration 0108 asks for
// this reconciliation (`schema_info` key `reconcile_currency_units`); the
// migrate command runs it once, after the migrations, as the owner.
//
// It recomputes each pinned output from its stored graph (schema only, no
// rows) and takes the computed unit and currency field of a field that
// keeps its type and now has a currency, adding the companions it names.
// Nothing else changes: a field whose type changed, or that is gone, stays
// as pinned, so a real change still fails as `data_model_schema_changed`.
// A field with a currency field and no unit that cannot be recomputed gets
// `unit: "currency"`, as the dataset readers fill it in.

export const RECONCILE_CURRENCY_UNITS_KEY = "reconcile_currency_units";

type Fields = DataField[];
type Outputs = Record<string, Fields>;
interface VersionRow {
  preparationId: string;
  version: number;
  graph: unknown;
  outputSchemas: unknown;
  dependencies: unknown;
}

/** `unit: "currency"` on an amount with a currency field and no unit. */
function filled(fields: Fields): Fields {
  return fields.map((field) =>
    field.currencyField !== undefined && field.unit === undefined
      ? { ...field, unit: "currency" }
      : field,
  );
}

/**
 * The pinned fields with what the engine computes now: a field of the same
 * type that has a currency now takes its unit and currency field, and the
 * companion it names follows it. Null when nothing changes.
 */
export function reconcileFields(
  pinned: Fields,
  computed: Fields | undefined,
): Fields | null {
  if (!Array.isArray(pinned)) return null;
  const ids = new Set(pinned.map((field) => field.id));
  const next: Fields = [];
  for (const field of pinned) {
    const now = computed?.find((f) => f.id === field.id);
    let result = field;
    if (
      now &&
      now.type === field.type &&
      now.currencyField !== undefined &&
      now.unit !== undefined &&
      (field.currencyField === undefined ||
        field.currencyField === now.currencyField)
    ) {
      if (field.unit !== now.unit || field.currencyField !== now.currencyField)
        result = { ...field, unit: now.unit, currencyField: now.currencyField };
    } else if (field.currencyField !== undefined && field.unit === undefined)
      result = { ...field, unit: "currency" };
    next.push(result);
    const companion = result.currencyField;
    if (companion !== undefined && !ids.has(companion)) {
      const made = computed?.find((f) => f.id === companion);
      if (made) {
        next.push({ ...made });
        ids.add(companion);
      }
    }
  }
  return JSON.stringify(next) === JSON.stringify(pinned) ? null : next;
}

function preparedKey(id: string): { preparationId: string; output: string } {
  const rest = id.slice("prepared:".length);
  const colon = rest.indexOf(":");
  return { preparationId: rest.slice(0, colon), output: rest.slice(colon + 1) };
}

/**
 * Engine-7 output fields of a preparation version, from its stored graph and
 * its inputs' fields (raw datasets from `rawFields`, prepared outputs
 * recomputed in turn at their pinned or published version).
 */
function computeOutputs(
  versions: ReadonlyMap<string, VersionRow>,
  published: ReadonlyMap<string, number>,
  rawFields: (datasetId: string) => Fields | undefined,
  memo: Map<string, Outputs | null>,
  preparationId: string,
  version: number,
  pins: Record<string, number> = {},
  depth = 0,
): Outputs | null {
  const key = `${preparationId}@${version}`;
  if (memo.has(key)) return memo.get(key)!;
  memo.set(key, null); // a cycle reads as not computable
  const row = versions.get(key);
  if (!row || depth > 20) return null;
  let result: Outputs | null;
  try {
    const graph = preparationGraphSchema.parse(row.graph) as PreparationGraph;
    const own =
      (row.dependencies as { prepared?: Record<string, number> } | null)
        ?.prepared ?? {};
    const inputs = new Map<string, { fields: Fields; rows: [] }>();
    for (const node of graph.nodes) {
      if (node.type !== "source") continue;
      let fields: Fields | undefined;
      if (node.datasetId.startsWith("prepared:")) {
        const { preparationId: nested, output } = preparedKey(node.datasetId);
        const pinned =
          own[nested] ?? pins[nested] ?? published.get(nested) ?? undefined;
        if (pinned === undefined) return null;
        fields = computeOutputs(
          versions,
          published,
          rawFields,
          memo,
          nested,
          pinned,
          { ...pins, ...own },
          depth + 1,
        )?.[output];
      } else fields = rawFields(node.datasetId);
      if (!fields) return null;
      inputs.set(node.datasetId, { fields: filled(fields), rows: [] });
    }
    const outputs = executePreparation(graph, inputs).outputs;
    result = Object.fromEntries(
      Object.entries(outputs).map(([id, table]) => [id, table.fields]),
    );
  } catch {
    result = null;
  }
  memo.set(key, result);
  return result;
}

/**
 * Runs the reconciliation migration 0108 asked for, once: every
 * workspace's preparation versions and model releases. Returns how many
 * rows changed, or null when nothing was asked for.
 */
export async function reconcileCurrencyUnits(
  db: Database,
): Promise<{ preparationVersions: number; modelReleases: number } | null> {
  const [marker] = await db.execute<{ value: string }>(
    sql`select value from schema_info where key = ${RECONCILE_CURRENCY_UNITS_KEY}`,
  );
  if (marker?.value !== "pending") return null;
  let preparationVersions = 0,
    modelReleases = 0;
  const workspaces = await db.transaction(async (tx) => {
    await tx.execute(sql`set local row_security = off`);
    return tx.execute<{ workspace_id: string }>(
      sql`select workspace_id from data_preparation_versions
          union select workspace_id from data_model_releases`,
    );
  });
  for (const { workspace_id: workspaceId } of workspaces) {
    await db.transaction(async (tx) => {
      // Every workspace, as the owner: row security off fails a role that
      // would silently see no rows.
      await tx.execute(sql`set local row_security = off`);
      const latest = new Map<string, Fields>();
      for (const row of await tx.execute<{
        dataset_id: string;
        definition: unknown;
      }>(sql`select distinct on (dataset_id) dataset_id, definition
             from data_schema_versions where workspace_id = ${workspaceId}
             order by dataset_id, version desc`)) {
        const parsed = sourceDatasetSchema.safeParse(row.definition);
        if (parsed.success)
          latest.set(row.dataset_id, parsed.data.fields as Fields);
      }
      const published = new Map<string, number>();
      for (const row of await tx.execute<{
        id: string;
        published_version: number | null;
      }>(sql`select id, published_version from data_preparations
             where workspace_id = ${workspaceId}`))
        if (row.published_version !== null)
          published.set(row.id, row.published_version);
      const versions = new Map<string, VersionRow>();
      for (const row of await tx.execute<{
        preparation_id: string;
        version: number;
        graph: unknown;
        output_schemas: unknown;
        dependencies: unknown;
      }>(sql`select preparation_id, version, graph, output_schemas, dependencies
             from data_preparation_versions where workspace_id = ${workspaceId}`))
        versions.set(`${row.preparation_id}@${row.version}`, {
          preparationId: row.preparation_id,
          version: row.version,
          graph: row.graph,
          outputSchemas: row.output_schemas,
          dependencies: row.dependencies,
        });

      // Preparation versions: their inputs as they read now.
      const memo = new Map<string, Outputs | null>();
      for (const row of versions.values()) {
        const stored = row.outputSchemas as Record<
          string,
          { fields?: Fields } & Record<string, unknown>
        > | null;
        if (!stored || typeof stored !== "object") continue;
        const computed = computeOutputs(
          versions,
          published,
          (id) => latest.get(id),
          memo,
          row.preparationId,
          row.version,
        );
        let changed = false;
        const next = Object.fromEntries(
          Object.entries(stored).map(([output, schema]) => {
            const fields = Array.isArray(schema?.fields)
              ? reconcileFields(schema.fields, computed?.[output])
              : null;
            if (!fields) return [output, schema];
            changed = true;
            return [output, { ...schema, fields }];
          }),
        );
        if (!changed) continue;
        await tx.execute(sql`update data_preparation_versions
          set output_schemas = ${JSON.stringify(next)}::jsonb
          where workspace_id = ${workspaceId}
            and preparation_id = ${row.preparationId}
            and version = ${row.version}`);
        preparationVersions++;
      }

      // Model releases: their inputs as they pinned them.
      for (const release of await tx.execute<{
        id: string;
        schema_bindings: unknown;
        dependencies: unknown;
      }>(sql`select id, schema_bindings, dependencies from data_model_releases
             where workspace_id = ${workspaceId}`)) {
        const bindings = release.schema_bindings as Record<
          string,
          Fields
        > | null;
        if (!bindings || typeof bindings !== "object") continue;
        const pins =
          (release.dependencies as { prepared?: Record<string, number> } | null)
            ?.prepared ?? {};
        const raw = (id: string) =>
          Array.isArray(bindings[id]) ? filled(bindings[id]) : latest.get(id);
        const releaseMemo = new Map<string, Outputs | null>();
        let changed = false;
        const next = Object.fromEntries(
          Object.entries(bindings).map(([source, fields]) => {
            let computed: Fields | undefined;
            if (source.startsWith("prepared:")) {
              const { preparationId, output } = preparedKey(source);
              const version =
                pins[preparationId] ?? published.get(preparationId);
              computed =
                version === undefined
                  ? undefined
                  : (computeOutputs(
                      versions,
                      published,
                      raw,
                      releaseMemo,
                      preparationId,
                      version,
                      pins,
                    )?.[output] ?? undefined);
            }
            const reconciled = reconcileFields(fields, computed);
            if (!reconciled) return [source, fields];
            changed = true;
            return [source, reconciled];
          }),
        );
        if (!changed) continue;
        await tx.execute(sql`update data_model_releases
          set schema_bindings = ${JSON.stringify(next)}::jsonb
          where workspace_id = ${workspaceId} and id = ${release.id}`);
        modelReleases++;
      }
    });
  }
  await db.execute(
    sql`update schema_info set value = 'done', updated_at = now()
        where key = ${RECONCILE_CURRENCY_UNITS_KEY}`,
  );
  return { preparationVersions, modelReleases };
}
