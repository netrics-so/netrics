import { sql } from "drizzle-orm";

import {
  preparationGraphSchema,
  sourceDatasetSchema,
} from "@netrics/contracts";
import {
  executePreparation,
  preparationFieldReferences,
  type DataField,
  type DataTable,
  type PreparationGraph,
} from "@netrics/domain";

import type { Transaction } from "./context.js";
import type { Database } from "./index.js";

// #1024: an amount with a currency field always has a unit now. Stored
// schemas without one are read with `unit: "currency"`, and the engine
// (DATA_EXECUTION_VERSION 7) computes some prepared outputs differently:
// `cost * 2` over such an amount had no currency and has one now (unit
// `currency`, a `.currency` companion), `cost * hours` had unit `hour` and
// has `currency*hour`, and a quotient whose units cancel lost the currency
// engine 6 gave it. Preparation versions and model releases pin the output
// schemas computed when they were published, so a published model would
// read its own unchanged graph as a changed schema. Migration 0108 asks for
// this reconciliation (`schema_info` key `reconcile_currency_units`); the
// migrate command runs it once, after the migrations, as the owner.
//
// The rule (`reconcilePinnedFields`): a pinned field changes only where the
// upgrade demonstrably caused the change. That is, the field carries a
// currency field without a unit (a shape engine 7 never makes), or it
// depends on an input field that had a currency field and no unit (one the
// readers fill in now). It then takes the unit and currency field computed
// now from its stored graph, but only when they differ from the pinned ones
// by the currency alone. A companion follows: it is added where the
// reconciled field names it and dropped where the field no longer does.
// Every other field stays exactly as published.

export const RECONCILE_CURRENCY_UNITS_KEY = "reconcile_currency_units";

type Fields = DataField[];

/** A unit's factors without `currency` (`currency*hour` → `hour`, `currency` → none). */
export function unitWithoutCurrency(
  unit: string | undefined,
): string | undefined {
  if (unit === undefined) return undefined;
  const parts = unit.split(/([*/])/);
  const over: string[] = [],
    under: string[] = [];
  parts.forEach((part, index) => {
    if (index % 2 === 1 || part === "currency") return;
    if (index === 0 && part === "1") return;
    (index > 0 && parts[index - 1] === "/" ? under : over).push(part);
  });
  if (!over.length && !under.length) return undefined;
  return (
    (over.length ? over.join("*") : "1") + under.map((u) => "/" + u).join("")
  );
}

/** The companion a calculation or aggregate made for `field`. */
function madeCompanionOf(field: DataField, currency: string | undefined) {
  return (
    currency !== undefined &&
    (currency === field.id + ".currency" ||
      currency === field.id.slice(0, 90) + ".currency")
  );
}

/**
 * The pinned fields of one output as the upgrade changes them, or null when
 * nothing changes. `computed`: the output's fields as engine 7 computes
 * them from the stored graph. `upgraded(id)`: the field depends on an input
 * field whose unit the readers fill in.
 */
export function reconcilePinnedFields(
  pinned: Fields,
  computed: Fields | undefined,
  upgraded: (fieldId: string) => boolean,
): Fields | null {
  if (!Array.isArray(pinned)) return null;
  const changed = new Map<string, DataField>();
  const dropped = new Set<string>();
  for (const field of pinned) {
    const legacyShape =
      field.currencyField !== undefined && field.unit === undefined;
    if (!legacyShape && !upgraded(field.id)) continue;
    const now = computed?.find((f) => f.id === field.id);
    if (!now || now.type !== field.type) {
      // Not computable: an amount still gets the unit readers fill in.
      if (legacyShape) changed.set(field.id, { ...field, unit: "currency" });
      continue;
    }
    // Only a difference the currency explains (never currency →
    // currency_minor, never another factor).
    if (unitWithoutCurrency(now.unit) !== unitWithoutCurrency(field.unit))
      continue;
    if (
      field.currencyField !== undefined &&
      now.currencyField !== field.currencyField &&
      !(
        now.currencyField === undefined &&
        madeCompanionOf(field, field.currencyField)
      )
    )
      continue;
    if (now.unit === field.unit && now.currencyField === field.currencyField)
      continue;
    const next: DataField = { ...field };
    if (now.unit === undefined) delete next.unit;
    else next.unit = now.unit;
    if (now.currencyField === undefined) {
      delete next.currencyField;
      // The companion it made goes with the currency it no longer has.
      if (
        madeCompanionOf(field, field.currencyField) &&
        !computed?.some((f) => f.id === field.currencyField)
      )
        dropped.add(field.currencyField!);
    } else next.currencyField = now.currencyField;
    changed.set(field.id, next);
  }
  if (!changed.size) return null;
  const ids = new Set(pinned.map((field) => field.id));
  const result: Fields = [];
  for (const field of pinned) {
    if (dropped.has(field.id)) continue;
    const next = changed.get(field.id) ?? field;
    result.push(next);
    const companion = next.currencyField;
    if (companion !== undefined && !ids.has(companion)) {
      const made = computed?.find((f) => f.id === companion);
      if (made) {
        result.push({ ...made });
        ids.add(companion);
      }
    }
  }
  return result;
}

/** An input's fields as read now, and those whose unit is filled in. */
interface Input {
  fields: Fields;
  filled: ReadonlySet<string>;
}
interface Computed {
  fields: Record<string, Fields>;
  upgraded: Record<string, Set<string>>;
}
interface VersionRow {
  preparationId: string;
  version: number;
  graph: unknown;
  outputSchemas: unknown;
  dependencies: unknown;
}
interface Context {
  versions: ReadonlyMap<string, VersionRow>;
  published: ReadonlyMap<string, number>;
  raw: (datasetId: string) => Input | undefined;
  memo: Map<string, Computed | null>;
}

/** Stored fields as read: what they are, and which get a unit filled in. */
function readInput(fields: unknown): Input | undefined {
  if (!Array.isArray(fields)) return undefined;
  const stored = fields as Fields;
  return {
    fields: stored.map((field) =>
      field.currencyField !== undefined && field.unit === undefined
        ? { ...field, unit: "currency" }
        : { ...field },
    ),
    filled: new Set(
      stored
        .filter((f) => f.currencyField !== undefined && f.unit === undefined)
        .map((f) => f.id),
    ),
  };
}

function preparedKey(id: string): { preparationId: string; output: string } {
  const rest = id.slice("prepared:".length);
  const colon = rest.indexOf(":");
  return { preparationId: rest.slice(0, colon), output: rest.slice(colon + 1) };
}

/**
 * A preparation version's outputs as engine 7 computes them from its stored
 * graph (schema only), with the fields of each that the upgrade reaches:
 * those depending on an input field whose unit is filled in, or stored in
 * a shape engine 7 never makes.
 */
function computeVersion(
  ctx: Context,
  preparationId: string,
  version: number,
  pins: Record<string, number>,
  depth = 0,
): Computed | null {
  const key = `${preparationId}@${version}`;
  if (ctx.memo.has(key)) return ctx.memo.get(key)!;
  ctx.memo.set(key, null); // a cycle reads as not computable
  const row = ctx.versions.get(key);
  if (!row || depth > 20) return null;
  let result: Computed | null;
  try {
    const graph = preparationGraphSchema.parse(row.graph) as PreparationGraph;
    const own =
      (row.dependencies as { prepared?: Record<string, number> } | null)
        ?.prepared ?? {};
    const tables = new Map<string, DataTable>();
    const evidence = new Map<string, ReadonlySet<string>>();
    for (const node of graph.nodes) {
      if (node.type !== "source") continue;
      let input: Input | undefined;
      if (node.datasetId.startsWith("prepared:")) {
        const { preparationId: nested, output } = preparedKey(node.datasetId);
        const pinned = own[nested] ?? pins[nested] ?? ctx.published.get(nested);
        const computed =
          pinned === undefined
            ? null
            : computeVersion(
                ctx,
                nested,
                pinned,
                { ...pins, ...own },
                depth + 1,
              );
        const fields = computed?.fields[output];
        input = fields && {
          fields,
          filled: computed.upgraded[output] ?? new Set(),
        };
      } else input = ctx.raw(node.datasetId);
      if (!input) return null;
      tables.set(node.datasetId, { fields: input.fields, rows: [] });
      evidence.set(node.datasetId, input.filled);
    }
    const outputs = executePreparation(graph, tables).outputs;
    const stored = (row.outputSchemas ?? {}) as Record<
      string,
      { fields?: Fields }
    >;
    const fields: Record<string, Fields> = {};
    const upgraded: Record<string, Set<string>> = {};
    for (const [output, table] of Object.entries(outputs)) {
      fields[output] = table.fields;
      const reached = new Set<string>();
      for (const field of table.fields) {
        let references: Map<string, Set<string>>;
        try {
          references = preparationFieldReferences(
            graph,
            tables,
            output,
            new Set([field.id]),
          );
        } catch {
          continue;
        }
        for (const [source, ids] of references)
          if ([...ids].some((id) => evidence.get(source)?.has(id)))
            reached.add(field.id);
      }
      // Stored in a shape engine 7 never makes (a quotient's currency).
      for (const field of stored[output]?.fields ?? [])
        if (field.currencyField !== undefined && field.unit === undefined)
          reached.add(field.id);
      upgraded[output] = reached;
    }
    result = { fields, upgraded };
  } catch {
    result = null;
  }
  ctx.memo.set(key, result);
  return result;
}

/**
 * Schema-only fields of a virtual source (`resources:`, `observation:`),
 * as the data loader reads it. The server supplies them.
 */
export type VirtualSourceFields = (
  tx: Transaction,
  workspaceId: string,
  datasetId: string,
) => Promise<Fields | undefined>;

/**
 * Runs the reconciliation migration 0108 asked for, once: every
 * workspace's preparation versions and model releases. Returns how many
 * rows changed, or null when nothing was asked for.
 */
export async function reconcileCurrencyUnits(
  db: Database,
  options: { virtualFields?: VirtualSourceFields } = {},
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
      // The latest schema of each dataset as stored, the evidence of which
      // fields get their unit filled in (stored rows are never rewritten).
      const latest = new Map<string, Input>();
      for (const row of await tx.execute<{
        dataset_id: string;
        definition: unknown;
      }>(sql`select distinct on (dataset_id) dataset_id, definition
             from data_schema_versions where workspace_id = ${workspaceId}
             order by dataset_id, version desc`)) {
        if (!sourceDatasetSchema.safeParse(row.definition).success) continue;
        const input = readInput(
          (row.definition as { fields?: unknown } | null)?.fields,
        );
        if (input) latest.set(row.dataset_id, input);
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
      // Virtual sources the graphs read, schema only.
      for (const row of versions.values()) {
        const nodes = (row.graph as { nodes?: unknown } | null)?.nodes;
        if (!Array.isArray(nodes)) continue;
        for (const node of nodes as { type?: unknown; datasetId?: unknown }[])
          if (
            node?.type === "source" &&
            typeof node.datasetId === "string" &&
            /^(resources|observation):/.test(node.datasetId) &&
            !latest.has(node.datasetId)
          ) {
            const fields = await options.virtualFields?.(
              tx,
              workspaceId,
              node.datasetId,
            );
            if (fields)
              latest.set(node.datasetId, { fields, filled: new Set() });
          }
      }

      // Preparation versions: their inputs as stored now (the evidence of
      // publication time is the version's own stored shapes).
      const ctx: Context = {
        versions,
        published,
        raw: (id) => latest.get(id),
        memo: new Map(),
      };
      for (const row of versions.values()) {
        const stored = row.outputSchemas as Record<
          string,
          { fields?: Fields } & Record<string, unknown>
        > | null;
        if (!stored || typeof stored !== "object") continue;
        const computed = computeVersion(
          ctx,
          row.preparationId,
          row.version,
          {},
        );
        let changed = false;
        const next = Object.fromEntries(
          Object.entries(stored).map(([output, schema]) => {
            const fields = Array.isArray(schema?.fields)
              ? reconcilePinnedFields(
                  schema.fields,
                  computed?.fields[output],
                  (id) => computed?.upgraded[output]?.has(id) ?? false,
                )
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

      // Model releases: their inputs as they pinned them at publication.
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
        const releaseCtx: Context = {
          versions,
          published,
          raw: (id) =>
            (id.startsWith("prepared:")
              ? undefined
              : readInput(bindings[id])) ?? latest.get(id),
          memo: new Map(),
        };
        let changed = false;
        const next = Object.fromEntries(
          Object.entries(bindings).map(([source, fields]) => {
            let reconciled: Fields | null;
            if (source.startsWith("prepared:")) {
              const { preparationId, output } = preparedKey(source);
              const version =
                pins[preparationId] ?? published.get(preparationId);
              const computed =
                version === undefined
                  ? null
                  : computeVersion(releaseCtx, preparationId, version, pins);
              reconciled = reconcilePinnedFields(
                fields,
                computed?.fields[output],
                (id) => computed?.upgraded[output]?.has(id) ?? false,
              );
            } else {
              const input = readInput(fields);
              reconciled = input
                ? reconcilePinnedFields(fields, input.fields, (id) =>
                    input.filled.has(id),
                  )
                : null;
            }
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
