import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import {
  sourceDatasetSchema,
  type measureWidgetOptionsSchema,
} from "@netrics/contracts";
import {
  dashboardModelQuery,
  measureBindingGrains,
  measureInteractionDimension,
  measureQueryBinding,
  measureQueryOrder,
  measureTypeProbe,
  modelMeasureFormat,
  querySemanticModel,
  tableBindingDependencies,
  tableBindingRefKind,
  tableModelDefinition,
  tableRefKey,
  validateMeasureView,
  type BindableTable,
  type DashboardDataFilter,
  type DataCell,
  type DataField,
  type DataPolicy,
  type DataType,
  type SlideFilterScope,
  type TableBindingRef,
  type TableMeasureWidgetBinding,
} from "@netrics/domain";
import { schema, type Transaction } from "@netrics/database";
import {
  currentGeneration,
  DataServiceError,
  type DataLoader,
} from "../data/service.js";
import type { ModelRelease } from "./model-sources.js";

/**
 * The UUIDv5 namespace of table-bound widgets' model ids (#947). Never
 * change it: screens may key cached payloads by the id.
 */
const TABLE_MODEL_NAMESPACE = "1bbc0a77-3e2a-495b-81a6-0bbb93cf7191";

/**
 * The `modelId` a table-bound widget's metadata carries (ADR 0032 §5): a
 * UUIDv5 of the table's ref, the same for every widget on that table.
 * Released TV builds require a model id to decode a measure widget.
 */
export function tableModelId(ref: string): string {
  const hash = createHash("sha1")
    .update(Buffer.from(TABLE_MODEL_NAMESPACE.replaceAll("-", ""), "hex"))
    .update(`table:${tableRefKey(ref)}`, "utf8")
    .digest()
    .subarray(0, 16);
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * What a table binding reads, as a published release records it, for
 * `modelSourceDatasets` (freshness and source health, #721): the table and
 * the preparation version it reads (pinned, else the latest published)
 * with that version's own pins. Read without loading the table, so a
 * widget whose query fails still names its sources.
 */
export async function tableSourceRelease(
  tx: Transaction,
  workspaceId: string,
  table: TableBindingRef,
): Promise<ModelRelease> {
  const dependencies = tableBindingDependencies(table);
  if (tableBindingRefKind(table.ref) === "prepared") {
    const preparationId = tableRefKey(table.ref).split(":")[1]!;
    let version = table.version;
    if (version === undefined) {
      const [parent] = await tx
        .select({ version: schema.dataPreparations.publishedVersion })
        .from(schema.dataPreparations)
        .where(
          and(
            eq(schema.dataPreparations.workspaceId, workspaceId),
            eq(schema.dataPreparations.id, preparationId),
          ),
        );
      version = parent?.version ?? undefined;
    }
    if (version !== undefined) {
      const [published] = await tx
        .select({ dependencies: schema.dataPreparationVersions.dependencies })
        .from(schema.dataPreparationVersions)
        .where(
          and(
            eq(schema.dataPreparationVersions.workspaceId, workspaceId),
            eq(schema.dataPreparationVersions.preparationId, preparationId),
            eq(schema.dataPreparationVersions.version, version),
          ),
        );
      const nested =
        (published?.dependencies as { prepared?: Record<string, number> })
          ?.prepared ?? {};
      dependencies.prepared = { ...nested, [preparationId]: version };
    }
  }
  return { bindings: { [tableRefKey(table.ref)]: [] }, dependencies };
}

/**
 * A table's fields as its schema declares them, without loading its rows:
 * a dataset's latest schema version, a preparation output's published (or
 * pinned) version. What a shared filter's table mapping is checked
 * against on save (#947).
 */
export async function tableFields(
  tx: Transaction,
  workspaceId: string,
  table: TableBindingRef,
): Promise<DataField[]> {
  const kind = tableBindingRefKind(table.ref);
  if (kind === "dataset") {
    // The schema of the generation widgets read, as the data loader reads
    // it; the latest registered one only while none was published.
    const generation = await currentGeneration(tx, workspaceId, table.ref);
    const [version] = await tx
      .select({ definition: schema.dataSchemaVersions.definition })
      .from(schema.dataSchemaVersions)
      .innerJoin(
        schema.dataDatasets,
        and(
          eq(schema.dataDatasets.workspaceId, workspaceId),
          eq(schema.dataDatasets.id, schema.dataSchemaVersions.datasetId),
        ),
      )
      .where(
        and(
          eq(schema.dataSchemaVersions.workspaceId, workspaceId),
          eq(schema.dataSchemaVersions.datasetId, table.ref),
          ...(generation
            ? [eq(schema.dataSchemaVersions.version, generation.schemaVersion)]
            : []),
        ),
      )
      .orderBy(desc(schema.dataSchemaVersions.version))
      .limit(1);
    if (!version) throw new DataServiceError("data_source_not_found", 404);
    return sourceDatasetSchema.parse(version.definition).fields;
  }
  if (kind === "prepared") {
    const [, preparationId, output] = table.ref.split(":");
    const [row] = await tx
      .select({ outputs: schema.dataPreparationVersions.outputSchemas })
      .from(schema.dataPreparations)
      .innerJoin(
        schema.dataPreparationVersions,
        and(
          eq(schema.dataPreparationVersions.workspaceId, workspaceId),
          eq(
            schema.dataPreparationVersions.preparationId,
            schema.dataPreparations.id,
          ),
          table.version === undefined
            ? eq(
                schema.dataPreparationVersions.version,
                schema.dataPreparations.publishedVersion,
              )
            : eq(schema.dataPreparationVersions.version, table.version),
        ),
      )
      .where(
        and(
          eq(schema.dataPreparations.workspaceId, workspaceId),
          eq(schema.dataPreparations.id, preparationId!),
        ),
      );
    const fields = (
      row?.outputs as Record<string, { fields?: DataField[] }> | undefined
    )?.[output!]?.fields;
    if (!fields) throw new DataServiceError("data_source_not_found", 404);
    return fields;
  }
  throw new DataServiceError("table_binding_source_unsupported");
}

/**
 * Runs `read` in a savepoint under the policy's query timeout
 * (`statement_timeout`, transaction-local), and puts the previous timeout
 * back afterwards, whether `read` succeeded or not: a save reads a bound
 * table as a query does (#947).
 */
export async function withQueryTimeout<T>(
  tx: Transaction,
  policy: Pick<DataPolicy, "queryTimeoutMs">,
  read: (savepoint: Transaction) => Promise<T>,
): Promise<T> {
  const [{ timeout } = { timeout: "0" }] = await tx.execute<{
    timeout: string;
  }>(sql`select current_setting('statement_timeout') as timeout`);
  try {
    return await tx.transaction(async (savepoint) => {
      await savepoint.execute(
        sql`select set_config('statement_timeout', ${String(policy.queryTimeoutMs ?? 0)}, true)`,
      );
      return read(savepoint);
    });
  } finally {
    await tx.execute(
      sql`select set_config('statement_timeout', ${timeout}, true)`,
    );
  }
}

/**
 * Loads a table-bound widget's table and builds its single-table model
 * (`tableModelDefinition`): the table's current fields, its name as listed
 * and its reporting field. Observation and resource catalogues are no
 * tables a widget binds to.
 */
export async function loadBoundTable(
  loader: DataLoader,
  binding: Parameters<typeof tableModelDefinition>[1],
) {
  // The table as the catalogue names it: one spelling of its UUID.
  const ref = tableRefKey(binding.table.ref);
  if (!tableBindingRefKind(ref))
    throw new DataServiceError("table_binding_source_unsupported");
  const loaded = await loader.load(ref);
  const reportingFieldId = loader.reportingFields.get(ref);
  const table: BindableTable = {
    id: ref,
    name: loader.views.get(ref)?.name ?? ref,
    fields: loaded.fields,
    ...(reportingFieldId ? { reportingFieldId } : {}),
  };
  return { table, built: tableModelDefinition(table, binding) };
}

type MeasureWidgetOptions = z.output<typeof measureWidgetOptionsSchema>;

/** A table's fields as a widget's dimensions: every field but JSON. */
export function tableDimensions(table: BindableTable) {
  return table.fields
    .filter((field) => field.type !== "json")
    .map((field) => ({
      id: field.id,
      name: field.name,
      type: field.type,
      ...(field.role === "image" ? { role: "image" as const } : {}),
      ...(field.format ? { format: field.format } : {}),
      ...(field.unit ? { unit: field.unit } : {}),
      // Dimension ids are field ids: its currency column's (review of #1019).
      ...(field.currencyField
        ? { currencyDimensionId: field.currencyField }
        : {}),
    }));
}

/**
 * A table-bound widget's metadata (ADR 0032 §5): a deterministic model id,
 * the table's name, and only the widget's own measures and grouped
 * fields, so the device payload stays small. Units as a model's (#835).
 */
export function tableMeasureMetadata(
  table: BindableTable,
  built: ReturnType<typeof tableModelDefinition>,
  binding: Pick<TableMeasureWidgetBinding, "groupBy">,
  cells: ReadonlyMap<string, DataCell | undefined>,
) {
  const dimensions = tableDimensions(table);
  const fields = { [table.id]: table.fields };
  return {
    modelId: tableModelId(table.id),
    modelName: table.name,
    measures: built.definition.measures.map(({ id, name }) => {
      const cell = cells.get(id);
      const unit =
        cell?.currency || cell?.unit === "currency" ? "currency" : cell?.unit;
      // A sum keeps its field's format, a count is a count (#959).
      const format = modelMeasureFormat(built.definition, fields, id);
      return {
        id,
        name,
        ...(cell ? { type: cell.type } : {}),
        ...(unit ? { unit } : {}),
        ...(format ? { format } : {}),
      };
    }),
    dimensions: binding.groupBy.flatMap((id) =>
      dimensions.filter((dimension) => dimension.id === id),
    ),
  };
}

/**
 * The checks a table-bound widget passes, on save and on every query, as a
 * model-bound widget's (`validateDashboardMeasure`): its view, grains, a
 * click target, a period, its filter mappings and the query's shape over
 * the table's current fields. Returns the binding in its stored form
 * (grains as `measureBindingGrains` keeps them).
 */
export function checkTableMeasure(
  filters: readonly DashboardDataFilter[],
  input: TableMeasureWidgetBinding,
  options: MeasureWidgetOptions,
  slideScope: SlideFilterScope,
  table: BindableTable,
  built: ReturnType<typeof tableModelDefinition>,
): TableMeasureWidgetBinding {
  validateMeasureView(options.view, measureQueryBinding(input));
  const dimensions = tableDimensions(table);
  const binding = measureBindingGrains(input, { dimensions });
  const query = measureQueryBinding(binding);
  if (binding.interaction)
    measureInteractionDimension(filters, query, options.view);
  if (
    options.period &&
    !built.definition.dimensions.some(
      (dimension) => dimension.timeAlignment === "reporting_date",
    )
  )
    throw new DataServiceError("dashboard_measure_period_unsupported");
  for (const filter of filters)
    for (const mapping of filter.mappings)
      if (
        "table" in mapping &&
        tableRefKey(mapping.table) === tableRefKey(table.id) &&
        dimensions.find((dimension) => dimension.id === mapping.fieldId)
          ?.type !== filter.type
      )
        throw new DataServiceError("dashboard_filter_type_changed");
  // The shape and filter paths over the table's fields, without its rows.
  const tables = new Map([[table.id, { fields: [...table.fields], rows: [] }]]);
  querySemanticModel(
    built.definition,
    tables,
    dashboardModelQuery(
      filters,
      {},
      query,
      options.limit,
      "first",
      {},
      slideScope,
      measureQueryOrder(query, options),
    ),
  );
  if (options.view === "bar" || options.view === "line") {
    const measure = measureTypeProbe(built.definition, tables, ["v1"]).get(
      "v1",
    );
    if (measure && !["integer", "number", "decimal"].includes(measure.type))
      throw new DataServiceError("dashboard_measure_numeric_required");
    if (options.view === "line") {
      const type: DataType | undefined = dimensions.find(
        (dimension) => dimension.id === binding.groupBy[0],
      )?.type;
      if (type !== "date" && type !== "timestamp")
        throw new DataServiceError("dashboard_measure_time_required");
    }
  }
  return binding;
}
