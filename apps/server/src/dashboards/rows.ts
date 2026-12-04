import { and, eq, sql } from "drizzle-orm";
import {
  sourceDatasetSchema,
  type RowsWidgetData,
  type RowsWidgetOptions,
} from "@netrics/contracts";
import {
  isTableRowsSource,
  querySemanticModel,
  rowsCell,
  rowsGroupBy,
  rowsModelQuery,
  rowsQueryModel,
  tableBindingDependencies,
  tableBindingFieldTypes,
  tableBindingRefKind,
  tableModelDefinition,
  tableRefKey,
  DEFAULT_DATA_POLICY,
  ROWS_COUNT_MEASURE_ID,
  type BindableTable,
  type DashboardDataFilter,
  type DashboardFilterValue,
  type DataField,
  type DataPolicy,
  type DataType,
  type DeviceFilterScope,
  type FieldFormat,
  type ModelQuery,
  type RowsWidgetBinding,
  type SemanticModelDefinition,
  type SlideFilterScope,
  type TableBindingRef,
} from "@netrics/domain";
import {
  resolveDataPolicy,
  rethrowWorkspaceGone,
  schema,
  type Transaction,
} from "@netrics/database";
import {
  createTableLoader,
  DataServiceError,
  queryDataModel,
  queryDataTable,
  type DataLoader,
  type DataModelQueryResult,
} from "../data/service.js";
import {
  activeExclusions,
  checkFilterMappings,
  publishedModel,
  safeDataError,
  type ProductScopeInputs,
} from "./data.js";
import {
  sourceFreshnessDependencies,
  type FreshnessReader,
  type WidgetFreshnessResult,
} from "./freshness.js";
import { modelSourceDatasets, type ModelRelease } from "./model-sources.js";
import { tableSourceRelease, withQueryTimeout } from "./table-measure.js";

/** A column as a rows query reads and shows it. */
interface RowsColumn {
  id: string;
  name: string;
  type: DataType;
  format: FieldFormat | null;
  unit?: string;
  /** The grouped field or dimension holding an amount's currency. */
  currencyId?: string;
}

/**
 * A rows widget checked against its source (#948): the binding as it is
 * stored, its columns, how its query groups, and how it runs.
 */
interface PreparedRows {
  binding: RowsWidgetBinding;
  columns: RowsColumn[];
  groupBy: string[];
  distinct: boolean;
  measureId: string;
  /** The definition the query runs on, for the shape check. */
  definition: SemanticModelDefinition;
  /** The source's fields without rows, for the shape check. */
  schemas: Map<string, { fields: DataField[]; rows: [] }>;
  run: (
    query: Omit<ModelQuery, "now">,
    policy: DataPolicy,
  ) => Promise<DataModelQueryResult>;
}

/** Whether a field is classified personal (ADR 0026 §1), as its schema says. */
function isPersonal(field: DataField): boolean {
  return (
    (field as DataField & { classification?: string }).classification ===
    "personal"
  );
}

/** A field's presentation format (#959), when its schema carries one. */
function fieldFormatOf(field: DataField): FieldFormat | null {
  return (field as DataField & { format?: FieldFormat }).format ?? null;
}

/**
 * Columns may show personal fields on screens only with the Studio's
 * explicit confirmation (ADR 0032 §7, owner decision).
 */
function checkPersonal(
  binding: RowsWidgetBinding,
  fields: ReadonlyArray<DataField>,
): void {
  if (binding.allowPersonal !== true && fields.some(isPersonal))
    throw new DataServiceError("rows_personal_field_unconfirmed");
}

/**
 * The key fields a connector dataset or manual table declares, at the
 * schema version the loader read; none for a preparation's output, whose
 * rows have no declared key (the widget shows distinct combinations).
 */
async function tableKeyFields(
  tx: Transaction,
  workspaceId: string,
  loader: DataLoader,
  ref: string,
): Promise<string[]> {
  if (tableBindingRefKind(ref) !== "dataset") return [];
  const view = loader.views.get(ref);
  if (!view || (view.kind !== "source" && view.kind !== "manual")) return [];
  const [version] = await tx
    .select({ definition: schema.dataSchemaVersions.definition })
    .from(schema.dataSchemaVersions)
    .where(
      and(
        eq(schema.dataSchemaVersions.workspaceId, workspaceId),
        eq(schema.dataSchemaVersions.datasetId, ref),
        eq(schema.dataSchemaVersions.version, view.schemaVersion),
      ),
    );
  const parsed = sourceDatasetSchema.safeParse(version?.definition);
  return parsed.success ? parsed.data.keyFields : [];
}

/**
 * A rows widget on a table (#948): the table's current fields (at its
 * pinned preparation version), its key fields, the columns (no JSON, no
 * personal field without confirmation), the binding's saved field types
 * (`table_field_changed`) and the dashboard's mappings to the table.
 */
async function prepareTableRows(
  tx: Transaction,
  workspaceId: string,
  input: RowsWidgetBinding & { source: { table: TableBindingRef } },
  filters: readonly DashboardDataFilter[],
  now: Date,
  policy: DataPolicy,
): Promise<PreparedRows> {
  const tableRef = input.source.table;
  const ref = tableRefKey(tableRef.ref);
  if (!tableBindingRefKind(ref))
    throw new DataServiceError("table_binding_source_unsupported");
  const loader = createTableLoader(
    tx,
    workspaceId,
    now,
    policy,
    tableBindingDependencies(tableRef),
  );
  const loaded = await loader.load(ref);
  const reportingFieldId = loader.reportingFields.get(ref);
  const table: BindableTable = {
    id: ref,
    name: loader.views.get(ref)?.name ?? ref,
    fields: loaded.fields,
    ...(reportingFieldId ? { reportingFieldId } : {}),
  };
  const fieldOf = (id: string) => {
    const field = loaded.fields.find((field) => field.id === id);
    if (!field) throw new DataServiceError("table_field_not_found");
    return field;
  };
  const fields = input.columns.map((column) => fieldOf(column.id));
  if (fields.some((field) => field.type === "json"))
    throw new DataServiceError("rows_column_invalid");
  checkPersonal(input, fields);
  const { groupBy, distinct } = rowsGroupBy(input, {
    currencies: fields.flatMap((field) =>
      field.currencyField ? [field.currencyField] : [],
    ),
    keys: await tableKeyFields(tx, workspaceId, loader, ref),
  });
  // The fields it was saved against must still hold, or the build says
  // table_field_changed, as a query does (ADR 0032 §3).
  const count = [{ op: "count" as const }];
  const built = tableModelDefinition(table, {
    table: tableRef,
    values: count,
    groupBy,
    ...(input.fieldTypes ? { fieldTypes: input.fieldTypes } : {}),
    ...(input.filter ? { filter: input.filter } : {}),
  });
  for (const filter of filters)
    for (const mapping of filter.mappings)
      if (
        "table" in mapping &&
        tableRefKey(mapping.table) === ref &&
        loaded.fields.find((field) => field.id === mapping.fieldId)?.type !==
          filter.type
      )
        throw new DataServiceError("dashboard_filter_type_changed");
  const { fieldTypes: _saved, ...edited } = input;
  const fieldTypes = tableBindingFieldTypes(table, {
    values: count,
    groupBy,
    ...(input.filter ? { filter: input.filter } : {}),
  });
  return {
    binding: { ...edited, fieldTypes },
    columns: input.columns.map((column, index) => {
      const field = fields[index]!;
      return {
        id: column.id,
        name: column.label ?? field.name,
        type: field.type,
        format: column.format ?? fieldFormatOf(field),
        ...(field.unit ? { unit: field.unit } : {}),
        ...(field.currencyField ? { currencyId: field.currencyField } : {}),
      };
    }),
    groupBy,
    distinct,
    measureId: built.measureIds[0]!,
    definition: built.definition,
    schemas: new Map([[ref, { fields: [...loaded.fields], rows: [] }]]),
    run: (query) =>
      queryDataTable(tx, workspaceId, loader, built.definition, query, now),
  };
}

/**
 * A rows widget on a published model (#948): distinct combinations of its
 * dimensions (a model declares no row key), counted on the first column's
 * dataset from which every column is reached through the model's
 * relationships.
 */
async function prepareModelRows(
  tx: Transaction,
  workspaceId: string,
  input: RowsWidgetBinding & { source: { modelId: string } },
  filters: readonly DashboardDataFilter[],
  slideScope: SlideFilterScope,
  now: Date,
): Promise<PreparedRows & { release: ModelRelease }> {
  const modelId = input.source.modelId;
  const model = await publishedModel(tx, workspaceId, modelId);
  const dimensionOf = (id: string) => {
    const dimension = model.definition.dimensions.find(
      (dimension) => dimension.id === id,
    );
    if (!dimension) throw new DataServiceError("model_dimension_not_found");
    return dimension;
  };
  const fieldOf = (datasetId: string, fieldId: string) =>
    model.bindings[datasetId]?.find((field) => field.id === fieldId);
  const columns = input.columns.map((column) => {
    const dimension = dimensionOf(column.id);
    const field = fieldOf(dimension.datasetId, dimension.fieldId);
    if (!field) throw new DataServiceError("data_model_schema_changed", 409);
    if (field.type === "json")
      throw new DataServiceError("rows_column_invalid");
    // An amount's currency, when the model has a dimension on that field.
    const currency = field.currencyField
      ? model.definition.dimensions.find(
          (candidate) =>
            candidate.datasetId === dimension.datasetId &&
            candidate.fieldId === field.currencyField,
        )
      : undefined;
    return { column, dimension, field, currency };
  });
  checkPersonal(
    input,
    columns.map(({ field }) => field),
  );
  checkFilterMappings(filters, input.source, model.metadata.dimensions);
  const { groupBy, distinct } = rowsGroupBy(input, {
    currencies: columns.flatMap(({ currency }) =>
      currency ? [currency.id] : [],
    ),
  });
  const schemas = new Map(
    Object.entries(model.bindings).map(([id, fields]) => [
      id,
      { fields, rows: [] as [] },
    ]),
  );
  const { fieldTypes: _types, ...binding } = input;
  // The dataset the rows are counted on: the first column's from which
  // every grouped dimension is reached; the shape and filter paths are
  // checked against the published schema, without rows.
  const query = rowsModelQuery(
    filters,
    {},
    binding,
    groupBy,
    ROWS_COUNT_MEASURE_ID,
    {},
    slideScope,
  );
  let datasetId: string | undefined;
  let first: unknown;
  for (const candidate of new Set(
    columns.map(({ dimension }) => dimension.datasetId),
  )) {
    try {
      querySemanticModel(
        rowsQueryModel(model.definition, candidate),
        schemas,
        query,
      );
      datasetId = candidate;
      break;
    } catch (error) {
      rethrowWorkspaceGone(error);
      first ??= error;
    }
  }
  if (datasetId === undefined) throw first;
  const counted = datasetId;
  const definition = rowsQueryModel(model.definition, counted);
  return {
    release: model,
    binding,
    columns: columns.map(({ column, dimension, field, currency }) => ({
      id: column.id,
      name: column.label ?? dimension.name,
      type: field.type,
      format: column.format ?? fieldFormatOf(field),
      ...(field.unit ? { unit: field.unit } : {}),
      ...(currency ? { currencyId: currency.id } : {}),
    })),
    groupBy,
    distinct,
    measureId: ROWS_COUNT_MEASURE_ID,
    definition,
    schemas,
    run: (query, policy) =>
      queryDataModel(
        tx,
        workspaceId,
        modelId,
        query,
        now,
        policy,
        false,
        undefined,
        true,
        (published) => rowsQueryModel(published, counted),
      ),
  };
}

/** Checks a rows widget against its source and the dashboard (#948). */
async function prepareRows(
  tx: Transaction,
  workspaceId: string,
  input: RowsWidgetBinding,
  filters: readonly DashboardDataFilter[],
  slideScope: SlideFilterScope,
  now: Date,
  policy: DataPolicy,
): Promise<PreparedRows> {
  const prepared = isTableRowsSource(input.source)
    ? await prepareTableRows(
        tx,
        workspaceId,
        { ...input, source: input.source },
        filters,
        now,
        policy,
      )
    : await prepareModelRows(
        tx,
        workspaceId,
        { ...input, source: input.source },
        filters,
        slideScope,
        now,
      );
  // The shape and filter paths over the source's fields, without rows.
  querySemanticModel(
    prepared.definition,
    prepared.schemas,
    rowsModelQuery(
      filters,
      {},
      prepared.binding,
      prepared.groupBy,
      prepared.measureId,
      {},
      slideScope,
    ),
  );
  return prepared;
}

/**
 * A rows widget's binding checked on save (#948): its source (a published
 * model, or a table loaded under the query timeout), columns, sort, limit,
 * filter, the personal-field confirmation and the dashboard's mappings.
 * Returns the binding as it is stored: a table source with the types of
 * the fields it reads. Throws DataServiceError (or the engine's
 * DataProcessingError) with the code a save answers.
 */
export async function validateDashboardRows(
  tx: Transaction,
  workspaceId: string,
  filters: DashboardDataFilter[],
  binding: RowsWidgetBinding,
  slideScope: SlideFilterScope = {},
  inputs: ProductScopeInputs = {},
): Promise<RowsWidgetBinding> {
  const { policy } = await resolveDataPolicy(
    tx,
    workspaceId,
    inputs.policy ?? DEFAULT_DATA_POLICY,
  );
  return (
    await withQueryTimeout(tx, policy, (savepoint) =>
      prepareRows(
        savepoint,
        workspaceId,
        binding,
        filters,
        slideScope,
        inputs.now?.() ?? new Date(),
        policy,
      ),
    )
  ).binding;
}

/**
 * The rows of a rows widget (#948, ADR 0032 §7): grouped by its columns
 * (and a table's keys, else distinct combinations), sorted by its sort
 * column before its limit, under its filter, the dashboard's filters, the
 * screen's and the slide's scopes. Each cell is a measure cell. A failure
 * answers `outage` with its code: a table has no last valid result
 * (ADR 0032 §6); a model's last valid snapshot answers `stale`.
 */
export async function queryDashboardRows(
  tx: Transaction,
  workspaceId: string,
  input: {
    id: string;
    binding: RowsWidgetBinding;
    options: RowsWidgetOptions;
  },
  filters: DashboardDataFilter[],
  values: Record<string, DashboardFilterValue>,
  now: Date,
  defaults: DataPolicy = DEFAULT_DATA_POLICY,
  /** A paired screen's fixed scope (#500); browsers have none. */
  deviceScope: DeviceFilterScope = {},
  /** The scope of the widget's slide (#707). */
  slideScope: SlideFilterScope = {},
  /** Reads the source's freshness (ADR 0025); absent: none. */
  freshnessReader?: FreshnessReader,
): Promise<RowsWidgetData> {
  let fresh: WidgetFreshnessResult = { overdue: false };
  const { binding } = input;
  const exclusions = activeExclusions(
    filters,
    values,
    slideScope,
    binding.exclusions,
  );
  try {
    return await tx.transaction(async (savepoint) => {
      const release = isTableRowsSource(binding.source)
        ? await tableSourceRelease(savepoint, workspaceId, binding.source.table)
        : await publishedModel(savepoint, workspaceId, binding.source.modelId);
      if (freshnessReader) {
        const sources = await modelSourceDatasets(
          savepoint,
          workspaceId,
          release,
        );
        fresh = await freshnessReader.read(
          savepoint,
          await sourceFreshnessDependencies(
            savepoint,
            workspaceId,
            sources.all,
            slideScope,
            binding.exclusions,
            deviceScope,
            {
              now,
              defaults,
              cache: freshnessReader.scopeMappings,
              defaultLinks: sources.defaultLinks,
            },
            binding.filter,
            { filters, values },
          ),
        );
      }
      const { policy } = await resolveDataPolicy(
        savepoint,
        workspaceId,
        defaults,
      );
      await savepoint.execute(
        sql`select set_config('statement_timeout', ${String(policy.queryTimeoutMs ?? 0)}, true)`,
      );
      const prepared = await prepareRows(
        savepoint,
        workspaceId,
        binding,
        filters,
        slideScope,
        now,
        policy,
      );
      const result = await prepared.run(
        rowsModelQuery(
          filters,
          values,
          prepared.binding,
          prepared.groupBy,
          prepared.measureId,
          deviceScope,
          slideScope,
        ),
        policy,
      );
      const rows = result.rows.map((row) => ({
        cells: Object.fromEntries(
          prepared.columns.map((column) => [
            column.id,
            rowsCell(
              row.dimensions[column.id],
              column,
              row.dimensionLabels?.[column.id],
              column.currencyId === undefined
                ? undefined
                : row.dimensions[column.currencyId],
            ),
          ]),
        ),
      }));
      return {
        widgetId: input.id,
        status: !rows.length
          ? "no_data"
          : result.stale || fresh.overdue
            ? "stale"
            : "ok",
        columns: prepared.columns.map(({ id, name, type, format }) => ({
          id,
          name,
          type,
          format,
        })),
        rows,
        totalRows: result.totalRows,
        distinct: prepared.distinct,
        error: null,
        exclusions,
        ...(fresh.freshness ? { freshness: fresh.freshness } : {}),
      };
    });
  } catch (error) {
    rethrowWorkspaceGone(error);
    return {
      widgetId: input.id,
      status: "outage",
      columns: [],
      rows: [],
      totalRows: 0,
      distinct: !isTableRowsSource(binding.source),
      error: safeDataError(error),
      exclusions,
      ...(fresh.freshness ? { freshness: fresh.freshness } : {}),
    };
  }
}

/**
 * What a rows widget counts for a filter's values (#1007): its source's
 * rows per value of the mapped dimension, under its own saved query. For
 * a model, the dataset its rows are counted on and the predicate the
 * query reads (its filter, the dashboard's fixed values, the slide's
 * scope; every viewer choice open).
 */
export async function rowsFilterRows(
  tx: Transaction,
  workspaceId: string,
  binding: RowsWidgetBinding & { source: { modelId: string } },
  filters: DashboardDataFilter[],
  open: Record<string, DashboardFilterValue>,
  slideScope: SlideFilterScope,
  now: Date,
) {
  const prepared = await prepareModelRows(
    tx,
    workspaceId,
    binding,
    filters,
    slideScope,
    now,
  );
  const counted = prepared.definition.measures[0]!;
  return {
    datasetId: counted.kind === "aggregate" ? counted.datasetId : "",
    predicate: rowsModelQuery(
      filters,
      open,
      prepared.binding,
      prepared.groupBy,
      prepared.measureId,
      {},
      slideScope,
    ).filter,
  };
}
