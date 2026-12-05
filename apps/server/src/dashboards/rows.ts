import { and, eq } from "drizzle-orm";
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
  DataProcessingError,
  DEFAULT_DATA_POLICY,
  ROWS_COUNT_MEASURE_ID,
  filterMappingDimensions,
  type BindableTable,
  type DataExpression,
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
  readSourceConnections,
  safeDataError,
  sourceHealthOf,
  type ProductScopeInputs,
  type SourceConnectionState,
} from "./data.js";
import {
  sourceFreshnessDependencies,
  type FreshnessReader,
  type WidgetFreshnessResult,
} from "./freshness.js";
import {
  modelSourceDatasets,
  widgetSourceWarnings,
  type ModelRelease,
} from "./model-sources.js";
import { sourceStatesOf, stateSourcesStale } from "./state.js";
import {
  tableFields,
  tableSourceRelease,
  withQueryTimeout,
} from "./table-measure.js";

/** A column as a rows query reads and shows it. */
interface RowsColumn {
  id: string;
  name: string;
  type: DataType;
  format: FieldFormat | null;
  unit?: string;
  /**
   * The internal column holding an amount's currency in the query's rows
   * (`#currency:<dataset>:<field>`, grouped with the amount).
   */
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

/** The internal column an amount's currency is grouped and read in. */
const currencyColumn = (datasetId: string, currencyField: string) =>
  `#currency:${datasetId}:${currencyField}`;

/** Whether a field is classified personal (ADR 0026 §1), as its schema says. */
function isPersonal(field: DataField | undefined): boolean {
  return (
    (field as (DataField & { classification?: string }) | undefined)
      ?.classification === "personal"
  );
}

/** A field's presentation format (#959), when its schema carries one. */
function fieldFormatOf(field: DataField): FieldFormat | null {
  return (field as DataField & { format?: FieldFormat }).format ?? null;
}

/**
 * The fields a column shows on a screen (#948 review): its own, the label
 * field a model dimension shows in its place, and an amount's currency.
 */
function displayedFieldIds(
  field: Pick<DataField, "id" | "currencyField">,
  labelFieldId?: string,
): string[] {
  return [
    field.id,
    ...(labelFieldId ? [labelFieldId] : []),
    ...(field.currencyField ? [field.currencyField] : []),
  ];
}

/**
 * A rows widget shows personal fields without the Studio's confirmation
 * (#948): `columns` are the ids of the columns that show one, so the
 * Studio can name them (a preparation's input classified personal after
 * the widget was saved).
 */
export class RowsPersonalFieldError extends DataServiceError {
  constructor(
    /** Per column id, the personal displayed fields not confirmed. */
    public readonly byColumn: Record<string, string[]>,
  ) {
    super("rows_personal_field_unconfirmed");
  }
  get columns(): string[] {
    return Object.keys(this.byColumn);
  }
  get fields(): string[] {
    return [...new Set(Object.values(this.byColumn).flat())];
  }
  /** What a refusal answers, for a read and for a save. */
  details() {
    return {
      personalColumns: this.columns,
      personalFieldIds: this.fields,
      personalColumnFields: this.byColumn,
    };
  }
}

/**
 * A column and the fields it shows, in each schema given; `datasetId` for
 * a model source, whose confirmed fields are named `<datasetId>:<fieldId>`
 * (a table source has one dataset: its field ids).
 */
interface DisplayedColumn {
  id: string;
  datasetId?: string;
  displayed: ReadonlyArray<DataField | undefined>;
}

/** A displayed field as `personalFields` names it (#948 review). */
export function rowsPersonalFieldKey(
  fieldId: string,
  datasetId?: string,
): string {
  return datasetId === undefined ? fieldId : `${datasetId}:${fieldId}`;
}

/**
 * Columns may show personal fields on screens only with the Studio's
 * explicit confirmation of each (ADR 0032 §7, owner decision; per field,
 * #948 review): every displayed field of every column classified personal
 * in a schema given (the one the query reads, and a model's published
 * one) must be in `personalFields`, qualified by its dataset for a model
 * source; otherwise the columns and their fields missing are refused.
 */
function checkPersonal(
  binding: RowsWidgetBinding,
  columns: ReadonlyArray<DisplayedColumn>,
): void {
  const confirmed = new Set(binding.personalFields ?? []);
  const missing: Record<string, string[]> = {};
  for (const column of columns)
    for (const field of column.displayed) {
      if (!field || !isPersonal(field)) continue;
      const key = rowsPersonalFieldKey(field.id, column.datasetId);
      if (confirmed.has(key)) continue;
      const list = (missing[column.id] ??= []);
      if (!list.includes(key)) list.push(key);
    }
  if (Object.keys(missing).length) throw new RowsPersonalFieldError(missing);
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
 * pinned preparation version), first against the types it was saved with
 * (`table_field_changed`), then its key fields, the columns (no JSON, no
 * personal field shown without confirmation) and the dashboard's mappings
 * to the table.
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
  const current = (id: string) =>
    loaded.fields.find((field) => field.id === id);
  // A column removed or retyped since the save is a changed field, not an
  // unknown one (ADR 0032 §3).
  for (const [id, type] of Object.entries(input.fieldTypes ?? {}))
    if (current(id)?.type !== type)
      throw new DataProcessingError("table_field_changed", id);
  const fields = input.columns.map((column) => {
    const field = current(column.id);
    if (!field) throw new DataServiceError("table_field_not_found");
    return field;
  });
  if (fields.some((field) => field.type === "json"))
    throw new DataServiceError("rows_column_invalid");
  // The fields of the generation (or version) the query reads.
  checkPersonal(
    input,
    fields.map((field) => ({
      id: field.id,
      displayed: displayedFieldIds(field).map(current),
    })),
  );
  const { groupBy, distinct } = rowsGroupBy(input, {
    keys: await tableKeyFields(tx, workspaceId, loader, ref),
  });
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
        current(mapping.fieldId)?.type !== filter.type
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
        ...(field.currencyField
          ? { currencyId: currencyColumn(ref, field.currencyField) }
          : {}),
      };
    }),
    groupBy,
    distinct,
    measureId: built.measureIds[0]!,
    definition: built.definition,
    schemas: new Map([[ref, { fields: [...loaded.fields], rows: [] }]]),
    run: async (query) => {
      const result = await queryDataTable(
        tx,
        workspaceId,
        loader,
        built.definition,
        query,
        now,
      );
      // As the read evaluated the table (a preparation's output carries
      // its input generation's classifications).
      checkPersonal(
        input,
        loadedDisplayed(
          loader,
          fields.map((field) => ({ id: field.id, datasetId: ref, field })),
          false,
        ),
      );
      return result;
    },
  };
}

/**
 * The displayed fields of columns as a loader read their tables (#948
 * review): what the evaluation that produced a result classified them as.
 */
function loadedDisplayed(
  loader: Pick<DataLoader, "tables">,
  columns: ReadonlyArray<{
    /** The column's id. */
    id: string;
    datasetId: string;
    field: Pick<DataField, "id" | "currencyField">;
    labelFieldId?: string | undefined;
  }>,
  /** A model source: confirmed fields are qualified by their dataset. */
  qualified: boolean,
): DisplayedColumn[] {
  return columns.map(({ id, datasetId, field, labelFieldId }) => {
    const loaded = loader.tables.get(datasetId)?.fields ?? [];
    return {
      id,
      ...(qualified ? { datasetId } : {}),
      displayed: displayedFieldIds(field, labelFieldId).map((fieldId) =>
        loaded.find((candidate) => candidate.id === fieldId),
      ),
    };
  });
}

/**
 * The fields of a model's dataset as the query reads them now (#948
 * review): a dataset's current generation's schema; a preparation output
 * as it evaluates now at the version the release pins (its fields carry
 * its inputs' current classifications, as the data read's do). Other
 * catalogues (observations, resources) classify nothing: their published
 * fields.
 */
async function currentModelFields(
  tx: Transaction,
  workspaceId: string,
  datasetId: string,
  model: { bindings: Record<string, DataField[]>; dependencies: unknown },
  now: Date,
  policy: DataPolicy,
): Promise<DataField[]> {
  const kind = tableBindingRefKind(datasetId);
  if (!kind) return model.bindings[datasetId] ?? [];
  if (kind === "dataset")
    return tableFields(tx, workspaceId, { ref: datasetId });
  const pins =
    (model.dependencies as { prepared?: Record<string, number> } | null)
      ?.prepared ?? {};
  const loader = createTableLoader(tx, workspaceId, now, policy, {
    prepared: pins,
  });
  return (await loader.load(datasetId)).fields;
}

/**
 * A rows widget on a published model (#948): distinct combinations of its
 * dimensions (a model declares no row key), counted on the first column's
 * dataset from which every column is reached through the model's
 * relationships, else on the one other dataset that reaches them all (a
 * fact table between dimension tables); several such: ambiguous.
 */
async function prepareModelRows(
  tx: Transaction,
  workspaceId: string,
  input: RowsWidgetBinding & { source: { modelId: string } },
  filters: readonly DashboardDataFilter[],
  slideScope: SlideFilterScope,
  now: Date,
  policy: DataPolicy,
  /**
   * A save (true): the fields as they evaluate now must be known. A read
   * (false): when that evaluation fails, the read's own loader (the last
   * valid snapshot included) and the published fields are checked
   * instead, so the fallback still answers (#948 review).
   */
  strict = true,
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
    return { column, dimension, field };
  });
  // Every field a column shows (its own, its label, its currency), as
  // published and as the query reads it now: a field classified personal
  // in either needs the confirmation.
  const current = new Map<string, DataField[]>();
  for (const { dimension } of columns)
    if (!current.has(dimension.datasetId))
      current.set(
        dimension.datasetId,
        strict
          ? await currentModelFields(
              tx,
              workspaceId,
              dimension.datasetId,
              model,
              now,
              policy,
            )
          : await tx
              .transaction((savepoint) =>
                currentModelFields(
                  savepoint,
                  workspaceId,
                  dimension.datasetId,
                  model,
                  now,
                  policy,
                ),
              )
              .catch((error: unknown) => {
                rethrowWorkspaceGone(error);
                return [] as DataField[];
              }),
      );
  checkPersonal(
    input,
    columns.map(({ column, dimension, field }) => ({
      id: column.id,
      datasetId: dimension.datasetId,
      displayed: displayedFieldIds(field, dimension.labelFieldId).flatMap(
        (id) => [
          fieldOf(dimension.datasetId, id),
          current.get(dimension.datasetId)!.find((field) => field.id === id),
        ],
      ),
    })),
  );
  checkFilterMappings(filters, input.source, model.metadata.dimensions);
  const { groupBy, distinct } = rowsGroupBy(input);
  const schemas = new Map(
    Object.entries(model.bindings).map(([id, fields]) => [
      id,
      { fields, rows: [] as [] },
    ]),
  );
  const { fieldTypes: _types, ...binding } = input;
  // The dataset the rows are counted on: one that reaches every column and
  // every dimension a shared filter it follows maps to (a viewer's choice,
  // a screen's or a slide's scope reads it); the shape and filter paths
  // are checked against the published schema, without rows.
  const base = rowsModelQuery(
    filters,
    {},
    binding,
    groupBy,
    ROWS_COUNT_MEASURE_ID,
    {},
    slideScope,
  );
  const followed = filters
    .filter(
      (filter) =>
        !binding.exclusions.some(
          (exclusion) => exclusion.filterId === filter.id,
        ),
    )
    .flatMap((filter) => filterMappingDimensions(filter, input.source));
  const probes = followed.map((id): DataExpression => {
    const empty: DataExpression = {
      kind: "call",
      fn: "is_null",
      args: [{ kind: "field", fieldId: id }],
    };
    return {
      kind: "call",
      fn: "or",
      args: [empty, { kind: "call", fn: "not", args: [empty] }],
    };
  });
  // Each probe on its own, apart from the widget's executable predicate:
  // a reachability check never combines expressions (nor spends their
  // budget).
  const checks = [base, ...probes.map((filter) => ({ ...base, filter }))];
  let first: unknown;
  const reaches = (candidate: string) => {
    try {
      const counting = rowsQueryModel(model.definition, candidate);
      for (const query of checks) querySemanticModel(counting, schemas, query);
      return true;
    } catch (error) {
      rethrowWorkspaceGone(error);
      first ??= error;
      return false;
    }
  };
  const own = [...new Set(columns.map(({ dimension }) => dimension.datasetId))];
  let found = own.find(reaches);
  if (found === undefined) {
    const facts = model.definition.datasets
      .filter((datasetId) => !own.includes(datasetId))
      .filter(reaches);
    if (facts.length > 1)
      throw new DataServiceError("rows_count_dataset_ambiguous");
    found = facts[0];
  }
  if (found === undefined) throw first;
  const counted = found;
  const definition = rowsQueryModel(model.definition, counted);
  return {
    release: model,
    binding,
    columns: columns.map(({ column, dimension, field }) => ({
      id: column.id,
      name: column.label ?? dimension.name,
      type: field.type,
      format: column.format ?? fieldFormatOf(field),
      ...(field.unit ? { unit: field.unit } : {}),
      ...(field.currencyField
        ? {
            currencyId: currencyColumn(
              dimension.datasetId,
              field.currencyField,
            ),
          }
        : {}),
    })),
    groupBy,
    distinct,
    measureId: ROWS_COUNT_MEASURE_ID,
    definition,
    schemas,
    run: async (query, policy) => {
      let used: DataLoader | undefined;
      const result = await queryDataModel(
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
        (loader) => {
          used = loader;
        },
      );
      // As the evaluation that produced the result read its tables: the
      // current generation, or a last valid snapshot's.
      if (used)
        checkPersonal(
          input,
          loadedDisplayed(
            used,
            columns.map(({ column, dimension, field }) => ({
              id: column.id,
              datasetId: dimension.datasetId,
              field,
              labelFieldId: dimension.labelFieldId,
            })),
            true,
          ),
        );
      return result;
    },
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
  /** A save (true) or a read (false), as `prepareModelRows`. */
  strict = true,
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
        policy,
        strict,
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
 * A rows widget's connection health and whether it leaves the rows out of
 * date (#948 review), both from one read of its sources' connections:
 * `sourceHealth` as a measure widget's, `stale` as a state widget's (a
 * failing, unauthorized or overdue connection, `stateSourcesStale`).
 */
export function rowsSourceState(
  connections: readonly SourceConnectionState[],
  now: Date,
): {
  sourceHealth: NonNullable<RowsWidgetData["sourceHealth"]>;
  stale: boolean;
} {
  return {
    sourceHealth: sourceHealthOf(connections),
    stale: stateSourcesStale(sourceStatesOf(connections), now.getTime()),
  };
}

/**
 * A rows widget's status (ADR 0025 precedence, as a state widget's): an
 * error is an outage, no rows no data; rows from a last valid snapshot, of
 * a failing or overdue source, are stale.
 */
export function rowsWidgetStatus(input: {
  rows: number;
  stale: boolean;
  overdue: boolean;
}): "ok" | "no_data" | "stale" {
  if (input.rows === 0) return "no_data";
  return input.stale || input.overdue ? "stale" : "ok";
}

/**
 * The rows of a rows widget (#948, ADR 0032 §7): grouped by its columns
 * (and a table's keys, else distinct combinations), an amount with its
 * currency, sorted by its sort column before its limit, under its filter,
 * the dashboard's filters, the screen's and the slide's scopes. Each cell
 * is a measure cell. Its sources' connection health, as a measure
 * widget's. Read under the policy's query timeout, the caller's restored
 * afterwards. A failure answers `outage` with its code: a table has no
 * last valid result (ADR 0032 §6); a model's last valid snapshot answers
 * `stale`.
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
  let sourceHealth: RowsWidgetData["sourceHealth"];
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
      const sources = await modelSourceDatasets(
        savepoint,
        workspaceId,
        release,
      );
      // One read of the connections and their sync state, for both.
      const health = rowsSourceState(
        await readSourceConnections(savepoint, workspaceId, sources),
        now,
      );
      sourceHealth = health.sourceHealth;
      const sourcesStale = health.stale;
      if (freshnessReader)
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
      const { policy } = await resolveDataPolicy(
        savepoint,
        workspaceId,
        defaults,
      );
      const { prepared, result } = await withQueryTimeout(
        savepoint,
        policy,
        async (read) => {
          const prepared = await prepareRows(
            read,
            workspaceId,
            binding,
            filters,
            slideScope,
            now,
            policy,
            false,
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
          return { prepared, result };
        },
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
        status: rowsWidgetStatus({
          rows: rows.length,
          stale: result.stale || sourcesStale,
          overdue: fresh.overdue,
        }),
        sourceHealth,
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
        // The earliest retention deadline of what the rows were read from
        // (ADR 0022: derived copies follow personal-data retention).
        ...(result.expiresAt ? { expiresAt: result.expiresAt } : {}),
        exclusions,
        ...(fresh.freshness ? { freshness: fresh.freshness } : {}),
        ...widgetSourceWarnings([result]),
      };
    });
  } catch (error) {
    rethrowWorkspaceGone(error);
    return {
      widgetId: input.id,
      status: "outage",
      ...(sourceHealth ? { sourceHealth } : {}),
      columns: [],
      rows: [],
      totalRows: 0,
      distinct: !isTableRowsSource(binding.source),
      error: safeDataError(error),
      // The columns to confirm, so the Studio can name them (#948 review).
      ...(error instanceof RowsPersonalFieldError ? error.details() : {}),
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
  defaults: DataPolicy,
) {
  const { policy } = await resolveDataPolicy(tx, workspaceId, defaults);
  const prepared = await prepareModelRows(
    tx,
    workspaceId,
    binding,
    filters,
    slideScope,
    now,
    policy,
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
