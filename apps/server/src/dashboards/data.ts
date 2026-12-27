import { createHash } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import {
  dashboardDataFiltersSchema,
  dashboardFilterExclusionSchema,
  itemsWidgetBindingSchema,
  itemsWidgetOptionsSchema,
  stateWidgetBindingSchema,
  stateWidgetOptionsSchema,
  storedRowsWidgetBindingSchema,
  rowsWidgetOptionsSchema,
  measureWidgetBindingSchema,
  measureWidgetOptionsSchema,
  semanticModelDefinitionSchema,
  slideFilterScopeSchema,
  type DashboardWidgetData,
} from "@netrics/contracts";
import {
  dashboardModelQuery,
  itemsModelQuery,
  stateModelQuery,
  measureQueryOrder,
  measureSplitTotals,
  measurePeriodBinding,
  compareMeasureWindows,
  measureViewWindow,
  compareDataValues,
  dimensionValueLabels,
  dataKey,
  formatDataDate,
  measureInteractionDimension,
  measureIsPercentChange,
  measureLookbackDays,
  measurePerDateDimensions,
  measureRequiredDimensions,
  measureTypeProbe,
  querySemanticModel,
  validateMeasureView,
  modelMeasureFormat,
  withCellFormat,
  DataProcessingError,
  DEFAULT_DATA_POLICY,
  type DataCell,
  type DataExpression,
  type DataFunction,
  measureDependencies,
  type DataField,
  type SemanticModelDefinition,
  type DataPolicy,
  type DashboardDataFilter,
  type DashboardFilterExclusion,
  type DashboardFilterValue,
  type DeviceFilterScope,
  type MeasureWidgetBinding,
  type MeasureBindingSource,
  type SlideFilterScope,
  filterMappingDimensions,
  isTableBinding,
  measureQueryBinding,
  tableBindingDependencies,
  tableBindingFieldTypes,
  tableBindingRefKind,
  tableRefKey,
  type DataTable,
  type ModelDimension,
  type TableBindingRef,
  type ModelMeasureWidgetBinding,
  type ModelQuery,
  type TableMeasureWidgetBinding,
  followsSlideScopeResource,
  measureResultDimensions,
  measureBindingGrains,
  measureFixedGrainDimensions,
  modelMeasureFixedGrainDimensions,
  unsupportedMeasureGrain,
  type ProductApps,
  slideScopeResource,
  RESOURCE_DIMENSION,
} from "@netrics/domain";
import {
  schema,
  findWorkspace,
  resolveDataPolicy,
  type Transaction,
  type DashboardWidgetRow,
  projectFilterSql,
  type ProjectFilter,
  notDraftConnection,
  collectsNoResources,
  rethrowWorkspaceGone,
} from "@netrics/database";
import {
  createDataLoader,
  createTableLoader,
  queryDataModel,
  queryDataTable,
  DataServiceError,
  type DataLoader,
  type DataModelQueryResult,
} from "../data/service.js";
import {
  checkTableMeasure,
  loadBoundTable,
  tableFields,
  withQueryTimeout,
  tableMeasureMetadata,
  tableSourceRelease,
} from "./table-measure.js";
import {
  mappedProductApps,
  sourceFreshnessDependencies,
  type ScopeMappingCache,
  type ScopeRead,
  type FreshnessReader,
  type WidgetFreshnessResult,
} from "./freshness.js";
import { queryDashboardItems, validateDashboardItems } from "./items.js";
import { queryDashboardState, validateDashboardState } from "./state.js";
import {
  queryDashboardRows,
  rowsFilterRows,
  validateDashboardRows,
} from "./rows.js";
import {
  modelSourceConnections,
  modelSourceDatasets,
  publishedReleases,
  releasesSourceDatasets,
  type ModelRelease,
  type ModelSourceDatasets,
} from "./model-sources.js";

export async function publishedModel(
  tx: Transaction,
  workspaceId: string,
  modelId: string,
) {
  const [row] = await tx
    .select({ name: schema.dataModels.name, release: schema.dataModelReleases })
    .from(schema.dataModels)
    .innerJoin(
      schema.dataModelReleases,
      and(
        eq(schema.dataModelReleases.modelId, schema.dataModels.id),
        eq(schema.dataModelReleases.workspaceId, workspaceId),
        eq(
          schema.dataModelReleases.version,
          schema.dataModels.publishedVersion,
        ),
      ),
    )
    .where(
      and(
        eq(schema.dataModels.workspaceId, workspaceId),
        eq(schema.dataModels.id, modelId),
      ),
    );
  if (!row) throw new DataServiceError("data_model_not_published", 404);
  const definition = semanticModelDefinitionSchema.parse(
    row.release.definition,
  );
  const bindings = row.release.schemaBindings as Record<string, DataField[]>;
  const dimensions = definition.dimensions.map((dimension) => {
    const field = bindings[dimension.datasetId]?.find(
      (field) => field.id === dimension.fieldId,
    );
    if (!field) throw new DataServiceError("data_model_schema_changed", 409);
    return {
      id: dimension.id,
      name: dimension.name,
      type: field.type,
      // An image URL field (#810): what a latest-items widget shows.
      ...(field.role === "image" ? { role: "image" as const } : {}),
      // How its values are shown (#959): the field's format.
      ...(field.format ? { format: field.format } : {}),
      ...(field.unit ? { unit: field.unit } : {}),
      // The dimension that reads its currency column: a row grouped by it
      // names the amount's currency (review of #1019).
      ...currencyDimension(definition.dimensions, dimension.datasetId, field),
    };
  });
  // One probe for every measure's unit and type (#835, #959).
  const cells = measureCells(definition, bindings);
  return {
    definition,
    dependencies: row.release.dependencies as {
      prepared: Record<string, number>;
    },
    bindings,
    metadata: {
      modelId,
      modelName: row.name,
      measures: definition.measures.map((measure) => {
        const { id, name } = measure;
        const requiredDimensions = measureRequiredDimensions(definition, [id]);
        const perDateDimensions = measurePerDateDimensions(definition, [id]);
        const fixedGrainDimensions = modelMeasureFixedGrainDimensions(
          definition,
          [id],
        );
        const cell = cells.get(id);
        const unit = measureCellUnit(cell);
        // Its format before a widget's override (#959, ADR 0032 §8).
        const format = modelMeasureFormat(definition, bindings, id);
        return {
          id,
          name,
          ...(cell ? { type: cell.type } : {}),
          ...(format ? { format } : {}),
          ...(requiredDimensions.length ? { requiredDimensions } : {}),
          ...(perDateDimensions.length ? { perDateDimensions } : {}),
          ...(fixedGrainDimensions.length ? { fixedGrainDimensions } : {}),
          ...(measureIsPercentChange(definition, id)
            ? { percentChange: true as const }
            : {}),
          ...(unit ? { unit } : {}),
        };
      }),
      dimensions,
    },
  };
}
/**
 * The unit each of a model's measures carries (#835), by the model's
 * static type probe of its published schema: one probe for every measure;
 * only when it refuses one, each on its own. An amount of money reads
 * "currency": screens show its currency, never a unit's words. Undefined:
 * none, or a measure the probe refuses (a query then says why).
 */
export function measureUnits(
  definition: SemanticModelDefinition,
  bindings: Record<string, DataField[]>,
  probe: typeof measureTypeProbe = measureTypeProbe,
): Map<string, string | undefined> {
  return new Map(
    [...measureCells(definition, bindings, probe)].map(([id, cell]) => [
      id,
      measureCellUnit(cell),
    ]),
  );
}
/** A probed measure cell's unit as `measureUnits` reads it. */
function measureCellUnit(cell: DataCell | undefined): string | undefined {
  return cell?.currency || cell?.unit === "currency" ? "currency" : cell?.unit;
}
/**
 * Each measure's cell over no rows (its type, unit and currency) by the
 * model's static type probe: one probe for every measure; only when it
 * refuses one, each on its own. Undefined: a measure the probe refuses.
 */
export function measureCells(
  definition: SemanticModelDefinition,
  bindings: Record<string, DataField[]>,
  probe: typeof measureTypeProbe = measureTypeProbe,
): Map<string, DataCell | undefined> {
  const tables = new Map(
    Object.entries(bindings).map(([dataset, fields]) => [dataset, { fields }]),
  );
  const ids = definition.measures.map((measure) => measure.id);
  try {
    const cells = probe(definition, tables, ids);
    return new Map(ids.map((id) => [id, cells.get(id)]));
  } catch (caught) {
    rethrowWorkspaceGone(caught);
    return new Map(
      ids.map((id) => {
        try {
          return [id, probe(definition, tables, [id]).get(id)];
        } catch (caught) {
          rethrowWorkspaceGone(caught);
          return [id, undefined];
        }
      }),
    );
  }
}
export async function publishedModels(
  tx: Transaction,
  workspaceId: string,
  /** Narrows to a project (#572); absent: every published model. */
  filter: ProjectFilter = {},
) {
  // The Studio's catalogue (`data:preview`): viewers never read it, they
  // read saved dashboards only (#1015).
  const rows = await tx
    .select({ id: schema.dataModels.id })
    .from(schema.dataModels)
    .where(
      and(
        eq(schema.dataModels.workspaceId, workspaceId),
        sql`${schema.dataModels.publishedVersion} is not null`,
        projectFilterSql(schema.dataModels.projectId, workspaceId, filter),
      ),
    );
  const models = [];
  for (const row of rows) {
    const { metadata, definition, bindings } = await publishedModel(
      tx,
      workspaceId,
      row.id,
    );
    // The table and field each dimension reads, for the Studio's shared
    // filter proposals on table-bound widgets (#947, ADR 0032 §4); and
    // the fields a rows widget's column shows for it (its own, its label,
    // an amount's currency) with whether the published schema classifies
    // any of them personal, for the Studio's confirmation (#948 review).
    const sources = new Map(
      definition.dimensions.map((dimension) => {
        const fields = bindings[dimension.datasetId] ?? [];
        const field = fields.find((entry) => entry.id === dimension.fieldId);
        const displayed = [
          ...new Set([
            dimension.fieldId,
            ...(dimension.labelFieldId ? [dimension.labelFieldId] : []),
            ...(field?.currencyField ? [field.currencyField] : []),
          ]),
        ];
        const personalFieldIds = displayed.filter(
          (id) =>
            (
              fields.find((entry) => entry.id === id) as
                { classification?: string } | undefined
            )?.classification === "personal",
        );
        return [
          dimension.id,
          {
            datasetId: dimension.datasetId,
            fieldId: dimension.fieldId,
            displayedFieldIds: displayed,
            personal: personalFieldIds.length > 0,
            personalFieldIds,
          },
        ];
      }),
    );
    models.push({
      ...metadata,
      dimensions: metadata.dimensions.map((dimension) => ({
        ...dimension,
        ...sources.get(dimension.id),
      })),
    });
  }
  return { models };
}
export function safeDataError(error: unknown): string {
  return error instanceof DataServiceError ||
    error instanceof DataProcessingError
    ? error.code
    : "data_storage_failed";
}

/**
 * The connections a model reads, once each (those it binds and those its
 * preparations read, as its freshness resolves them, #721), with their
 * sync state, read in one query: what both a widget's connection health
 * and its stale flag derive from (#948 review). By name, then id: a
 * widget's source notices come in that order on every load (#1054).
 */
export interface SourceConnectionState {
  id: string;
  name: string;
  paused: boolean;
  setupPending: boolean;
  authState: string | null;
  failures: number | null;
  lastSuccess: Date | null;
  interval: number | null;
}
export async function readSourceConnections(
  tx: Transaction,
  workspaceId: string,
  sources: ModelSourceDatasets,
): Promise<SourceConnectionState[]> {
  const connections = (await modelSourceConnections(tx, workspaceId, sources))
    .all;
  if (!connections.length) return [];
  return tx
    .select({
      id: schema.connections.id,
      name: schema.connections.name,
      // Collects nothing: an explicit empty selection (#782).
      paused: collectsNoResources(
        sql`${schema.connections.config}`,
        sql`${schema.connections.connectorId}`,
      ).mapWith(Boolean),
      setupPending: schema.connections.setupPending,
      authState: schema.connectionState.authState,
      failures: schema.connectionState.consecutiveFailures,
      lastSuccess: schema.connectionState.lastSuccessAt,
      interval: schema.connectionState.pollIntervalSeconds,
    })
    .from(schema.connections)
    .leftJoin(
      schema.connectionState,
      and(
        eq(schema.connectionState.workspaceId, workspaceId),
        eq(schema.connectionState.connectionId, schema.connections.id),
      ),
    )
    .where(
      and(
        eq(schema.connections.workspaceId, workspaceId),
        notDraftConnection(),
        inArray(schema.connections.id, connections),
      ),
    )
    .orderBy(asc(schema.connections.name), asc(schema.connections.id));
}

/** Each connection's health, as widgets show it (#721). */
export function sourceHealthOf(
  rows: readonly SourceConnectionState[],
): NonNullable<DashboardWidgetData["sourceHealth"]> {
  return rows.map((row) => {
    const status: NonNullable<
      DashboardWidgetData["sourceHealth"]
    >[number]["status"] =
      row.authState && row.authState !== "ok"
        ? (row.authState as "auth_failed" | "needs_reauthorization" | "outage")
        : row.paused
          ? "paused"
          : (row.failures ?? 0) > 0
            ? "outage"
            : row.setupPending || !row.lastSuccess
              ? "pending"
              : "ok";
    return {
      connectionId: row.id,
      name: row.name,
      status,
      lastSuccessAt: row.lastSuccess?.toISOString() ?? null,
    };
  });
}

/**
 * The health of each connection a model reads, once per connection: those
 * it binds and those its preparations read, as its freshness resolves them
 * (#721).
 */
export async function modelSourceHealth(
  tx: Transaction,
  workspaceId: string,
  sources: ModelSourceDatasets,
): Promise<NonNullable<DashboardWidgetData["sourceHealth"]>> {
  return sourceHealthOf(await readSourceConnections(tx, workspaceId, sources));
}
/**
 * A model-bound widget's filter mappings against its published model's
 * dimensions: a filter mapped to a dimension of another type than the
 * filter's is refused (`dashboard_filter_type_changed`). Measure and
 * latest-items widgets (#810) share it; a table-bound widget's dimensions
 * are its table's fields (#947).
 */
export function checkFilterMappings(
  filters: readonly DashboardDataFilter[],
  source: MeasureBindingSource,
  dimensions: ReadonlyArray<{ id: string; type: string }>,
): void {
  for (const filter of filters) {
    const [mapping] = filterMappingDimensions(filter, source);
    if (
      mapping !== undefined &&
      dimensions.find((dimension) => dimension.id === mapping)?.type !==
        filter.type
    )
      throw new DataServiceError("dashboard_filter_type_changed");
  }
}

/**
 * The exclusions a model-bound widget lists: those that leave out a filter
 * with a choice (its value or default, its fixed value, or the slide's
 * scope). Measure and latest-items widgets (#810) share it.
 */
export function activeExclusions(
  filters: readonly DashboardDataFilter[],
  values: Readonly<Record<string, DashboardFilterValue>>,
  slideScope: SlideFilterScope,
  exclusions: readonly DashboardFilterExclusion[],
): DashboardFilterExclusion[] {
  return exclusions.filter((exclusion) => {
    const filter = filters.find((filter) => filter.id === exclusion.filterId);
    if (!filter) return false;
    const value = Object.hasOwn(values, filter.id)
      ? values[filter.id]
      : filter.defaultValue;
    const slide = Object.hasOwn(slideScope, filter.id)
      ? slideScope[filter.id]
      : undefined;
    return [value, filter.fixedValue, slide].some(
      (value) =>
        value &&
        (value.kind === "values"
          ? value.values.length > 0
          : value.from !== null || value.to !== null),
    );
  });
}

/** A measure widget's options, as stored (view, limit, a table's order). */
type MeasureWidgetOptions = z.output<typeof measureWidgetOptionsSchema>;
export async function validateDashboardMeasure(
  tx: Transaction,
  workspaceId: string,
  filters: DashboardDataFilter[],
  input: MeasureWidgetBinding,
  options: MeasureWidgetOptions,
  /** The scope of the widget's slide (#707): a range there can give a
   * window its period. */
  slideScope: SlideFilterScope = {},
  /** The deployment's policy and clock, for loading a bound table. */
  inputs: ProductScopeInputs = {},
): Promise<{
  metadata: MeasureMetadata;
  /** The binding as it is stored. */
  binding: MeasureWidgetBinding;
}> {
  if (isTableBinding(input)) {
    // A table binding (#947) is checked against the table's current fields
    // and stores the types of the fields it reads (ADR 0032 §3). The types
    // it was saved against stay for every field it still reads, so a save
    // that changes something else (options, scope, filters) keeps a
    // changed field's error instead of accepting the new type; the Studio
    // re-authors a field by dropping its type.
    const { fieldTypes: _saved, ...edited } = input;
    const { policy } = await resolveDataPolicy(
      tx,
      workspaceId,
      inputs.policy ?? DEFAULT_DATA_POLICY,
    );
    // The table loads under the query timeout, as a query reads it.
    const { table, built } = await withQueryTimeout(tx, policy, (savepoint) =>
      loadBoundTable(
        createTableLoader(
          savepoint,
          workspaceId,
          inputs.now?.() ?? new Date(),
          policy,
          tableBindingDependencies(edited.table),
        ),
        // With the types it was saved against: every one still holds, also
        // of a field it no longer reads because the table changed (a
        // currency or reporting field gone), or the build says
        // table_field_changed, as a query does.
        input,
      ),
    );
    const binding = checkTableMeasure(
      filters,
      edited,
      options,
      slideScope,
      table,
      built,
    );
    const fieldTypes = tableBindingFieldTypes(table, binding, {
      period: options.period !== undefined,
    });
    return {
      metadata: tableMeasureMetadata(
        table,
        built,
        binding,
        measureCells(built.definition, { [table.id]: [...table.fields] }),
      ),
      binding: { ...binding, fieldTypes },
    };
  }
  validateMeasureView(options.view, input);
  const model = await publishedModel(tx, workspaceId, input.modelId);
  // Time grains in their one stored form (#838): "day" on a date is none.
  const binding = measureBindingGrains(input, model.metadata);
  // A grain may not bucket a dimension its measures are read per value of:
  // the rule Studio offers its choices by.
  const unsupported = unsupportedMeasureGrain(
    binding,
    model.metadata.dimensions,
    measureFixedGrainDimensions(model.metadata.measures, binding.measureIds),
  );
  if (unsupported !== undefined)
    throw new DataServiceError("dashboard_measure_grain_unsupported");
  // A declared click target must be a filter this widget follows, on a
  // dimension it is grouped by; otherwise clicking would silently do nothing.
  if (binding.interaction)
    measureInteractionDimension(filters, binding, options.view);
  // A widget's own period (#784) reads the model's reporting-date dimension.
  if (
    options.period &&
    !model.definition.dimensions.some(
      (dimension) => dimension.timeAlignment === "reporting_date",
    )
  )
    throw new DataServiceError("dashboard_measure_period_unsupported");
  checkFilterMappings(filters, binding, model.metadata.dimensions);
  // Windows read one date range. A list filter on their date can select
  // several dates or "no date", which no window can read, so refuse it here
  // rather than on every viewer's query. Range filters always give a range;
  // a viewer clearing one is a per-widget state (see queryDashboardMeasure).
  const windowDimensions = new Set(
    measureLookbackDays(model.definition, binding.measureIds).keys(),
  );
  if (
    windowDimensions.size &&
    filters.some(
      (filter) =>
        filter.mode === "values" &&
        !binding.exclusions.some(
          (exclusion) => exclusion.filterId === filter.id,
        ) &&
        filterMappingDimensions(filter, binding).some((dimension) =>
          windowDimensions.has(dimension),
        ),
    )
  )
    throw new DataServiceError("dashboard_filter_window_unsupported");
  const query = dashboardModelQuery(
    filters,
    {},
    binding,
    options.limit,
    "first",
    {},
    slideScope,
    // An order the binding or view no longer fits is ignored (#768).
    measureQueryOrder(binding, options),
  );
  // Validate the shape and filter paths using the published schema, even with no current rows.
  const tables = new Map(
    Object.entries(model.bindings).map(([id, fields]) => [
      id,
      { fields, rows: [] },
    ]),
  );
  querySemanticModel(model.definition, tables, query);
  if (options.view === "bar" || options.view === "line") {
    // The model's own static probe: types, units and currencies as queries
    // return them, without a grain or the time grouping windows need.
    const measureId = binding.measureIds[0]!;
    const measure = measureTypeProbe(model.definition, tables, [measureId]).get(
      measureId,
    );
    if (measure && !["integer", "number", "decimal"].includes(measure.type))
      throw new DataServiceError("dashboard_measure_numeric_required");
    if (options.view === "line") {
      const dimension = model.metadata.dimensions.find(
        (dimension) => dimension.id === binding.groupBy[0],
      );
      if (
        !dimension ||
        (dimension.type !== "date" && dimension.type !== "timestamp")
      )
        throw new DataServiceError("dashboard_measure_time_required");
    }
  }
  return { metadata: model.metadata, binding };
}
/**
 * A stored slide's scope (#707). Saves validate it against the dashboard's
 * filters; the column holds a JSON object (a check constraint), so only a
 * scope that no longer parses reads as none.
 */
export function slideScopeOf(slide: {
  scope?: unknown;
}): z.infer<typeof slideFilterScopeSchema> {
  return slideFilterScopeSchema.safeParse(slide.scope ?? {}).data ?? {};
}

/**
 * What product scopes are resolved with, the same wherever a dashboard is
 * read, saved or sent to a screen: the deployment's data policy
 * (NETRICS_DATA_POLICY; the workspace's own overrides are resolved on
 * top) and its clock. Absent: the built-in defaults and the system clock.
 */
export interface ProductScopeInputs {
  policy?: DataPolicy | undefined;
  now?: (() => Date) | undefined;
}

/** The models a dashboard's shared filters map to, each once. */
export function mappedModelIds(
  filters: readonly DashboardDataFilter[],
): string[] {
  return [
    ...new Set(
      filters.flatMap((filter) =>
        filter.mappings.flatMap((mapping) =>
          "modelId" in mapping ? [mapping.modelId] : [],
        ),
      ),
    ),
  ];
}

/**
 * The member apps of the linked products a dashboard's slide scopes can
 * name (#777), for connection widgets, which have no model of their own:
 * a `product:<id>` is a value of a shared filter, so it is resolved through
 * the models the dashboard's filters map to (`modelIds`), exactly as a
 * measure widget's freshness resolves it (mappedProductApps: the
 * store-template install's mapping table among a model's datasets).
 * Another install's mapping, which none of these models reads, never
 * counts. The releases and their preparations are each one query, or
 * none with `releases`, which a shown dashboard has read already (#835).
 * `only` narrows it to those products; without any to resolve nothing is
 * read. A model or mapping that cannot be read resolves nothing (the
 * widgets then show every app, as without the scope), and the
 * transaction's statement timeout is left as it was.
 *
 * The one entry point of the dashboard read, save validation, the
 * Studio's route and the device payload: each passes the deployment's
 * policy and clock (`ProductScopeInputs`), so a mapping one of them cannot
 * read under the configured limits is one none of them resolves.
 */
export async function dashboardProductApps(
  tx: Transaction,
  workspaceId: string,
  modelIds: readonly string[],
  inputs: ProductScopeInputs,
  options: {
    /** Only these products; none: nothing is read. */
    only?: ReadonlySet<string>;
    /** The models' published releases, when read already (#835). */
    releases?: ReadonlyMap<string, ModelRelease>;
    /** The mapping tables the response has read (a device payload). */
    cache?: ScopeMappingCache;
  } = {},
): Promise<Map<string, string[]>> {
  const { only, releases } = options;
  const read: ScopeRead = {
    now: inputs.now?.() ?? new Date(),
    ...(inputs.policy ? { defaults: inputs.policy } : {}),
    ...(options.cache ? { cache: options.cache } : {}),
  };
  if (!modelIds.length || only?.size === 0) return new Map();
  try {
    return await tx.transaction(async (savepoint) => {
      const found =
        releases ?? (await publishedReleases(savepoint, workspaceId, modelIds));
      const { all: ids, defaultLinks } = await releasesSourceDatasets(
        savepoint,
        workspaceId,
        modelIds.flatMap((id) => {
          const release = found.get(id);
          return release ? [release] : [];
        }),
      );
      const [{ timeout } = { timeout: "0" }] = await savepoint.execute<{
        timeout: string;
      }>(sql`select current_setting('statement_timeout') as timeout`);
      const apps = await mappedProductApps(savepoint, workspaceId, ids, {
        ...read,
        defaultLinks,
      });
      await savepoint.execute(
        sql`select set_config('statement_timeout', ${timeout}, true)`,
      );
      return new Map(
        [...apps].filter(([product]) => !only || only.has(product)),
      );
    });
  } catch (caught) {
    rethrowWorkspaceGone(caught);
    return new Map();
  }
}

/**
 * A slide's widgets as screens read them (#707): a metric, line, bar, table
 * or review widget that follows the slide's scope reads the resource the
 * scope names (slideScopeResource), a linked product's member app of its
 * connection through `apps` (#777). Others, and widgets whose scope would
 * conflict with their own resource (refused on save), are unchanged.
 */
export function slideScopedWidgets(
  slide: {
    scope?: unknown;
    widgets: readonly DashboardWidgetRow[];
  },
  apps?: ProductApps,
): DashboardWidgetRow[] {
  const scope = slideScopeOf(slide);
  if (!Object.keys(scope).length) return [...slide.widgets];
  return slide.widgets.map((widget) => {
    if (!followsSlideScopeResource(widget.type) || !widget.connectionId)
      return widget;
    const dimensions = widget.dimensions as Record<string, string>;
    const scoped = slideScopeResource(
      scope,
      widget.connectionId,
      exclusionsSchema.safeParse(widget.filterExclusions).data ?? [],
      dimensions[RESOURCE_DIMENSION],
      apps,
    );
    return scoped.resource !== undefined && !scoped.conflict
      ? {
          ...widget,
          dimensions: { ...dimensions, [RESOURCE_DIMENSION]: scoped.resource },
        }
      : widget;
  });
}
const exclusionsSchema = dashboardFilterExclusionSchema.array();

/**
 * What a measure widget reads and how its query runs: a published model
 * (`modelMeasureTarget`) or a table (`tableMeasureTarget`, #947). `release`
 * names its sources before anything is loaded, for its source health and
 * freshness; `prepare` validates the binding and returns the metadata,
 * the definition its query runs on and the query's runner.
 */
interface MeasureTarget {
  release: ModelRelease;
  prepare: (
    policy: DataPolicy,
    filters: readonly DashboardDataFilter[],
    options: MeasureWidgetOptions,
    slideScope: SlideFilterScope,
  ) => Promise<{
    metadata: MeasureMetadata;
    definition: SemanticModelDefinition;
    run: (
      query: Omit<ModelQuery, "now">,
      policy: DataPolicy,
    ) => Promise<DataModelQueryResult>;
  }>;
}
type MeasureMetadata = NonNullable<DashboardWidgetData["metadata"]>;

/**
 * A table-bound widget (#947): its sources from the binding alone, then,
 * under the query policy, one load of the table that builds its model,
 * checks the binding (as on save, with the field types it was saved
 * against: `table_field_changed`) and runs the query. No release, so a
 * failure shows the error state (ADR 0032 §6; #995).
 */
async function tableMeasureTarget(
  tx: Transaction,
  workspaceId: string,
  binding: TableMeasureWidgetBinding,
  now: Date,
): Promise<MeasureTarget> {
  return {
    release: await tableSourceRelease(tx, workspaceId, binding.table),
    prepare: async (policy, filters, options, slideScope) => {
      const loader = createTableLoader(
        tx,
        workspaceId,
        now,
        policy,
        tableBindingDependencies(binding.table),
      );
      const { table, built } = await loadBoundTable(loader, binding);
      const checked = checkTableMeasure(
        filters,
        binding,
        options,
        slideScope,
        table,
        built,
      );
      return {
        metadata: tableMeasureMetadata(
          table,
          built,
          checked,
          measureCells(built.definition, { [table.id]: [...table.fields] }),
        ),
        definition: built.definition,
        run: (query) =>
          queryDataTable(tx, workspaceId, loader, built.definition, query, now),
      };
    },
  };
}

async function modelMeasureTarget(
  tx: Transaction,
  workspaceId: string,
  filters: DashboardDataFilter[],
  binding: ModelMeasureWidgetBinding,
  options: MeasureWidgetOptions,
  slideScope: SlideFilterScope,
  now: Date,
): Promise<MeasureTarget> {
  const { metadata } = await validateDashboardMeasure(
    tx,
    workspaceId,
    filters,
    binding,
    options,
    slideScope,
  );
  const release = await publishedModel(tx, workspaceId, binding.modelId);
  return {
    release,
    prepare: async () => ({
      metadata,
      definition: release.definition,
      run: (query, policy) =>
        queryDataModel(tx, workspaceId, binding.modelId, query, now, policy),
    }),
  };
}

export async function queryDashboardMeasure(
  tx: Transaction,
  workspaceId: string,
  input: {
    id: string;
    binding: MeasureWidgetBinding;
    options: MeasureWidgetOptions;
    /**
     * The cells as the query returns them, for calculations over them
     * (compare widgets): no format and no legacy display fields (#959).
     */
    raw?: boolean;
  },
  filters: DashboardDataFilter[],
  values: Record<string, DashboardFilterValue>,
  now: Date,
  defaults: DataPolicy = DEFAULT_DATA_POLICY,
  locale: "en" | "de" = "en",
  /** A paired screen's fixed scope (#500); browsers have none. */
  deviceScope: DeviceFilterScope = {},
  /** The scope of the widget's slide (#707). */
  slideScope: SlideFilterScope = {},
  /** Reads the model's sources' freshness (ADR 0025); absent: none. */
  freshnessReader?: FreshnessReader,
): Promise<DashboardWidgetData> {
  let sourceHealth: DashboardWidgetData["sourceHealth"];
  const bound = input.binding;
  let fresh: WidgetFreshnessResult = { overdue: false };
  const exclusions = activeExclusions(
    filters,
    values,
    slideScope,
    input.binding.exclusions,
  );
  try {
    return await tx.transaction(async (savepoint) => {
      // What the widget reads: a published model, or a table directly
      // through its in-memory single-table model (#947, ADR 0032). One
      // resolution of its sources for its warnings and its freshness, so
      // both name the same connections (#721).
      const target = isTableBinding(bound)
        ? await tableMeasureTarget(savepoint, workspaceId, bound, now)
        : await modelMeasureTarget(
            savepoint,
            workspaceId,
            filters,
            bound,
            input.options,
            slideScope,
            now,
          );
      const sources = await modelSourceDatasets(
        savepoint,
        workspaceId,
        target.release,
      );
      sourceHealth = await modelSourceHealth(savepoint, workspaceId, sources);
      if (freshnessReader)
        fresh = await freshnessReader.read(
          savepoint,
          await sourceFreshnessDependencies(
            savepoint,
            workspaceId,
            sources.all,
            slideScope,
            bound.exclusions,
            deviceScope,
            {
              now,
              defaults,
              cache: freshnessReader.scopeMappings,
              defaultLinks: sources.defaultLinks,
            },
            bound.filter,
            { filters, values },
          ),
        );
      const { policy } = await resolveDataPolicy(
        savepoint,
        workspaceId,
        defaults,
      );
      await savepoint.execute(
        sql`select set_config('statement_timeout', ${String(policy.queryTimeoutMs ?? 0)}, true)`,
      );
      const { metadata, definition, run } = await target.prepare(
        policy,
        filters,
        input.options,
        slideScope,
      );
      const queried = measureQueryBinding(bound);
      // The widget's own period (#784): the workspace's days, as
      // connection widgets read theirs.
      const windows = input.options.period
        ? compareMeasureWindows(
            input.options.period,
            now,
            // A template widget over UTC-dated rows reads UTC days (#876).
            input.options.periodTimeZone ??
              (await findWorkspace(savepoint, workspaceId))?.timeZone ??
              "UTC",
          )
        : null;
      const binding = windows
        ? measurePeriodBinding(
            queried,
            definition.dimensions,
            // "previous": the period just before (#876: yesterday).
            input.options.periodWindow === "previous"
              ? windows.previous
              : windows.current,
          )
        : queried;
      const query = dashboardModelQuery(
        filters,
        values,
        binding,
        input.options.limit,
        measureViewWindow(
          input.options.view,
          metadata.dimensions.find(
            (dimension) => dimension.id === queried.groupBy[0],
          )?.type,
        ),
        deviceScope,
        slideScope,
        measureQueryOrder(queried, input.options),
      );
      const result = await run(query, policy);
      if (input.options.view === "bar" || input.options.view === "line") {
        const currencies = new Set(
          result.rows.flatMap((row) =>
            Object.values(row.measures).flatMap((cell) =>
              cell.value !== null && cell.currency ? [cell.currency] : [],
            ),
          ),
        );
        if (currencies.size > 1)
          throw new DataServiceError("dashboard_measure_currency_incompatible");
      }
      // Days in the locale's date format (#619); a timestamp has no viewer
      // time zone here, so it reads in UTC and says so.
      const shown = (type: string, value: unknown): string => {
        const date = formatDataDate(value, type, locale, "UTC");
        return date === null
          ? String(value)
          : type === "timestamp"
            ? `${date} UTC`
            : date;
      };
      const selection = (
        type: string,
        value: DashboardFilterValue | undefined,
        dimensionId?: string,
      ): string =>
        !value
          ? ""
          : value.kind === "range"
            ? value.from === null && value.to === null
              ? ""
              : `${value.from == null ? "…" : shown(type, value.from)} – ${value.to == null ? "…" : shown(type, value.to)}`
            : value.values
                .map(
                  (value) =>
                    result.filterValueLabels?.find(
                      (entry) =>
                        entry.dimensionId === dimensionId &&
                        JSON.stringify(entry.value) === JSON.stringify(value),
                    )?.label ??
                    (value === null
                      ? "—"
                      : typeof value === "boolean"
                        ? locale === "de"
                          ? value
                            ? "Wahr"
                            : "Falsch"
                          : value
                            ? "True"
                            : "False"
                        : shown(type, value)),
                )
                .join(", ");
      const scope = filters
        .filter(
          (filter) =>
            !bound.exclusions.some(
              (exclusion) => exclusion.filterId === filter.id,
            ),
        )
        .flatMap((filter) => {
          const [dimensionId] = filterMappingDimensions(filter, bound);
          const chosen = selection(
              filter.type,
              Object.hasOwn(values, filter.id)
                ? values[filter.id]
                : filter.defaultValue,
              dimensionId,
            ),
            fixed = selection(filter.type, filter.fixedValue, dimensionId),
            screen = selection(
              filter.type,
              Object.hasOwn(deviceScope, filter.id)
                ? deviceScope[filter.id]
                : undefined,
              dimensionId,
            ),
            slide = selection(
              filter.type,
              Object.hasOwn(slideScope, filter.id)
                ? slideScope[filter.id]
                : undefined,
              dimensionId,
            );
          const text = [chosen, fixed, screen, slide]
            .filter(Boolean)
            .join(" ∩ ");
          return text ? [`${filter.name}: ${text}`] : [];
        });
      // A value view with a grouping: its total with the split (#784).
      const totals =
        input.options.view === "value" && queried.groupBy.length
          ? measureSplitTotals(
              definition.measures.find(
                (measure) => measure.id === queried.measureIds[0],
              ),
              queried.measureIds[0]!,
              result,
            )
          : undefined;
      // Each cell's format (#959, ADR 0032 §8): the widget's override, else
      // the measure's or its field's; legacy fields for older screens.
      // Presentation only: a calculation over the cells (a compare
      // widget's ratio) reads them as the query returned them.
      const formats = new Map(
        input.raw
          ? []
          : metadata.measures.map((measure) => [
              measure.id,
              input.options.formats?.[measure.id] ?? measure.format,
            ]),
      );
      const formatted = {
        ...result,
        rows: result.rows.map((row) => ({
          ...row,
          measures: Object.fromEntries(
            Object.entries(row.measures).map(([id, cell]) => [
              id,
              withCellFormat(cell, formats.get(id)),
            ]),
          ),
        })),
      };
      const status = result.stale
        ? ("stale" as const)
        : result.rows.some((row) =>
              Object.values(row.measures).some((cell) => cell.value !== null),
            )
          ? ("ok" as const)
          : ("no_data" as const);
      return {
        sourceHealth,
        scope,
        // A provider overdue by a day is the existing warning (ADR 0025 §7).
        status: status === "ok" && fresh.overdue ? "stale" : status,
        widgetId: input.id,
        // A dimension grouped by a time grain holds dates (#838).
        metadata: {
          ...metadata,
          dimensions: measureResultDimensions(metadata.dimensions, bound),
        },
        result: formatted,
        error: null,
        exclusions,
        ...(fresh.freshness ? { freshness: fresh.freshness } : {}),
        ...(totals
          ? {
              totals: totals.map((cell) =>
                withCellFormat(cell, formats.get(queried.measureIds[0]!)),
              ),
            }
          : {}),
      };
    });
  } catch (error) {
    rethrowWorkspaceGone(error);
    const code = safeDataError(error);
    return {
      ...(sourceHealth ? { sourceHealth } : {}),
      // A comparison over the selected period has nothing to compare while
      // the viewer's date range is open: no data for this filter, not an
      // outage of its sources.
      status:
        code === "model_window_time_range_required" ? "no_data" : "outage",
      widgetId: input.id,
      metadata: null,
      result: null,
      error: code,
      exclusions,
      ...(fresh.freshness ? { freshness: fresh.freshness } : {}),
    };
  }
}
export async function queryDashboardData(
  tx: Transaction,
  workspaceId: string,
  /** The slides' widgets, each with its slide's scope (#707). */
  slides: readonly {
    scope: unknown;
    widgets: readonly DashboardWidgetRow[];
  }[],
  rawFilters: unknown,
  values: Record<string, DashboardFilterValue>,
  now: Date,
  defaults?: DataPolicy,
  locale: "en" | "de" = "en",
  /** Reads the widgets' freshness (ADR 0025); absent: none. */
  freshnessReader?: FreshnessReader,
) {
  const filters = dashboardDataFiltersSchema.parse(rawFilters);
  const ids = new Set(filters.map((filter) => filter.id));
  if (Object.keys(values).some((key) => !ids.has(key)))
    throw new DataServiceError("dashboard_filter_unknown");
  const results = [];
  const items = [];
  const states = [];
  const rows = [];
  for (const slide of slides)
    for (const widget of slide.widgets) {
      if (widget.type === "rows") {
        rows.push(
          await queryDashboardRows(
            tx,
            workspaceId,
            {
              id: widget.id,
              binding: storedRowsWidgetBindingSchema.parse(widget.modelBinding),
              options: rowsWidgetOptionsSchema.parse(widget.options),
            },
            filters,
            values,
            now,
            defaults,
            {},
            slideScopeOf(slide),
            freshnessReader,
          ),
        );
        continue;
      }
      if (widget.type === "state") {
        states.push(
          await queryDashboardState(
            tx,
            workspaceId,
            {
              id: widget.id,
              binding: stateWidgetBindingSchema.parse(widget.modelBinding),
              options: stateWidgetOptionsSchema.parse(widget.options),
            },
            filters,
            values,
            now,
            defaults,
            {},
            slideScopeOf(slide),
            freshnessReader,
          ),
        );
        continue;
      }
      if (widget.type === "items") {
        items.push(
          await queryDashboardItems(
            tx,
            workspaceId,
            {
              id: widget.id,
              binding: itemsWidgetBindingSchema.parse(widget.modelBinding),
              options: itemsWidgetOptionsSchema.parse(widget.options),
            },
            filters,
            values,
            now,
            defaults,
            {},
            slideScopeOf(slide),
            freshnessReader,
          ),
        );
        continue;
      }
      if (widget.type !== "measure") continue;
      results.push(
        await queryDashboardMeasure(
          tx,
          workspaceId,
          {
            id: widget.id,
            binding: measureWidgetBindingSchema.parse(widget.modelBinding),
            options: measureWidgetOptionsSchema.parse(widget.options),
          },
          filters,
          values,
          now,
          defaults,
          locale,
          {},
          slideScopeOf(slide),
          freshnessReader,
        ),
      );
    }
  return {
    widgets: results,
    items,
    states,
    rows,
    values: Object.fromEntries(
      filters.map((filter) => [
        filter.id,
        Object.hasOwn(values, filter.id)
          ? values[filter.id]!
          : filter.defaultValue,
      ]),
    ),
  };
}

/**
 * Any published model dimension's values (the Studio's filter editor):
 * raw data, so the route asks for `data:preview` (ADR 0022); viewers read
 * a saved dashboard's filter through dashboardFilterValues (#1007).
 */
export async function dashboardDimensionValues(
  tx: Transaction,
  workspaceId: string,
  modelId: string,
  dimensionId: string,
  input: { search: string; offset: number; limit: number },
  now: Date,
  defaults = DEFAULT_DATA_POLICY,
) {
  const model = await publishedModel(tx, workspaceId, modelId);
  const dimension = model.definition.dimensions.find(
    (dimension) => dimension.id === dimensionId,
  );
  if (!dimension) throw new DataServiceError("model_dimension_not_found", 404);
  const { policy } = await resolveDataPolicy(tx, workspaceId, defaults);
  await tx.execute(
    sql`select set_config('statement_timeout', ${String(policy.queryTimeoutMs ?? 0)}, true)`,
  );
  const loader = createDataLoader(tx, workspaceId, now, {
    policy,
    dependencies: model.dependencies,
    allowPendingResults: true,
  });
  const table = await loader.load(dimension.datasetId);
  const field = table.fields.find((field) => field.id === dimension.fieldId);
  if (
    !field ||
    field.type !==
      model.metadata.dimensions.find((field) => field.id === dimensionId)?.type
  )
    throw new DataServiceError("data_model_schema_changed", 409);
  if (field.type === "json")
    throw new DataServiceError("model_dimension_json_unsupported");
  return distinctValues(dimension, table, field, input, loader.budget);
}

/**
 * The preparation version the widgets of some slides pin for a table (the
 * first such widget, in slide order), if any: what a shared filter mapped
 * to the table reads its values and schema at (#947).
 */
export function pinnedTableVersion(
  slides: readonly {
    widgets: readonly { type: string; modelBinding?: unknown }[];
  }[],
  ref: string,
): number | undefined {
  for (const widget of slides.flatMap((slide) => slide.widgets)) {
    const table = boundTable(widget);
    if (
      table &&
      tableRefKey(table.ref) === tableRefKey(ref) &&
      table.version !== undefined
    )
      return table.version;
  }
  return undefined;
}

/**
 * The table a saved widget reads directly, if any: a table-bound measure
 * widget's (#947) or a rows widget's on a table (#948).
 */
export function boundTable(widget: {
  type: string;
  modelBinding?: unknown;
}): TableBindingRef | undefined {
  if (widget.type === "measure") {
    const binding = measureWidgetBindingSchema.safeParse(
      widget.modelBinding,
    ).data;
    return binding && isTableBinding(binding) ? binding.table : undefined;
  }
  if (widget.type === "rows") {
    const source = storedRowsWidgetBindingSchema.safeParse(widget.modelBinding)
      .data?.source;
    return source && "table" in source ? source.table : undefined;
  }
  return undefined;
}

/** The most groups one widget's query lists for a filter's values. */
export const FILTER_VALUES_PER_WIDGET = 1000;

/** A value a widget can show for a filter, with its label, if any. */
interface FilterValue {
  value: unknown;
  label?: string;
}

/**
 * The requested filter's own mapping no longer matches the filter's type
 * (or names nothing): the whole answer fails. A mismatch on another filter
 * only leaves out the widgets it breaks (#1007 review).
 */
class FilterMappingTypeChanged extends DataServiceError {
  constructor() {
    super("dashboard_filter_type_changed");
  }
}

const callOf = (
  fn: DataFunction,
  ...args: DataExpression[]
): DataExpression => ({
  kind: "call",
  fn,
  args,
});

function allOf(
  ...parts: Array<DataExpression | undefined>
): DataExpression | undefined {
  const present = parts.filter((part) => part !== undefined);
  return present.length > 1 ? callOf("and", ...present) : present[0];
}

/** A short stable id part for an internal measure or dimension. */
const idPart = (text: string) =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

/**
 * A search of a filter's values as a predicate (#1007 review): the value
 * as text contains the search, case-insensitively, or so does its label
 * (`labelId`, the label field as an internal dimension of the query). In
 * the query, so a search reaches past the first FILTER_VALUES_PER_WIDGET
 * groups, whatever the number of matching labels.
 */
function searchPredicate(
  fieldId: string,
  search: string,
  labelId?: string,
): DataExpression | undefined {
  if (!search) return undefined;
  const needle: DataExpression = {
    kind: "literal",
    type: "string",
    value: search.toLowerCase(),
  };
  const contains = (id: string) =>
    callOf(
      "contains",
      callOf("lower", callOf("to_string", { kind: "field", fieldId: id })),
      needle,
    );
  return labelId
    ? callOf("or", contains(fieldId), contains(labelId))
    : contains(fieldId);
}

/** The field ids an expression reads. */
function expressionFields(
  expression: DataExpression | undefined,
  into = new Set<string>(),
): Set<string> {
  if (expression?.kind === "field") into.add(expression.fieldId);
  else if (expression?.kind === "call")
    for (const arg of expression.args) expressionFields(arg, into);
  return into;
}

/**
 * What a model's measures count, sum or average, per dataset: the rows of
 * each aggregate's dataset that its own filter keeps (through formulas and
 * windowed measures, every level). Several aggregates on one dataset keep
 * the rows any of them reads; one without a filter keeps every row.
 */
function measureDatasets(
  definition: SemanticModelDefinition,
  measureIds: readonly string[],
): WidgetRows[] {
  const byId = new Map(
    definition.measures.map((measure) => [measure.id, measure]),
  );
  // Per dataset, its aggregates' filters; null once one reads every row.
  const datasets = new Map<string, DataExpression[] | null>(),
    seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const measure = byId.get(id);
    if (!measure) throw new DataServiceError("model_measure_not_found");
    if (measure.kind !== "aggregate") {
      for (const dependency of measureDependencies(measure)) visit(dependency);
      return;
    }
    const filters = datasets.get(measure.datasetId);
    const own = measure.aggregate.filter;
    if (!own) datasets.set(measure.datasetId, null);
    else if (filters !== null)
      datasets.set(measure.datasetId, [...(filters ?? []), own]);
  };
  for (const id of measureIds) visit(id);
  return [...datasets].map(([datasetId, filters]) => ({
    datasetId,
    ...(filters?.length
      ? {
          filter: filters.length > 1 ? callOf("or", ...filters) : filters[0]!,
        }
      : {}),
  }));
}

/** The rows of a dataset a widget reads: all, or those `filter` keeps. */
interface WidgetRows {
  datasetId: string;
  filter?: DataExpression;
}

/**
 * The values a model-bound widget (measure, latest items, state) can show
 * for a dimension (#1007): the rows the widget reads (its measures'
 * facts under their aggregates' own filters, an items widget's images, a
 * state widget's states), counted per value of the dimension through the
 * model's relationships, under the predicate its own query reads
 * (`prepare`: its filter and period and, through `dashboardModelQuery`,
 * the dashboard's fixed values and its slide's scope) and the search.
 * Groups without rows are left out, so a value no row of the widget
 * reaches is not offered. The query reads internal counts in place of the
 * model's measures, and only the dimensions it names, so it stays within
 * the model's limits; at most FILTER_VALUES_PER_WIDGET groups. `prepare`
 * validates the saved binding against the current release first; a
 * broken widget offers nothing.
 */
async function modelWidgetFilterValues(
  tx: Transaction,
  workspaceId: string,
  modelId: string,
  dimensionId: string,
  filter: DashboardDataFilter,
  search: string,
  prepare: (
    savepoint: Transaction,
    definition: SemanticModelDefinition,
  ) => Promise<{
    rows: WidgetRows[];
    predicate: DataExpression | undefined;
  }>,
  now: Date,
  defaults: DataPolicy,
): Promise<FilterValue[]> {
  return tx.transaction(async (savepoint) => {
    const release = await publishedModel(savepoint, workspaceId, modelId);
    const dimension = release.definition.dimensions.find(
      (dimension) => dimension.id === dimensionId,
    );
    if (
      !dimension ||
      release.metadata.dimensions.find(
        (dimension) => dimension.id === dimensionId,
      )?.type !== filter.type
    )
      throw new FilterMappingTypeChanged();
    const { rows, predicate } = await prepare(savepoint, release.definition);
    if (!rows.length) return [];
    const { policy } = await resolveDataPolicy(
      savepoint,
      workspaceId,
      defaults,
    );
    await savepoint.execute(
      sql`select set_config('statement_timeout', ${String(policy.queryTimeoutMs ?? 0)}, true)`,
    );
    // A labelled dimension is searched by its label too: the label field
    // as an internal dimension the search reads in the query.
    const label =
      search && dimension.labelFieldId
        ? {
            id: `__filter_label_${idPart(dimension.id)}`,
            name: "label",
            datasetId: dimension.datasetId,
            fieldId: dimension.labelFieldId,
          }
        : undefined;
    // One count per dataset and filter, named by them: queries of
    // different widgets never share a snapshot under the same measure id.
    const measures = rows.map(({ datasetId, filter }) => {
      const id = `__filter_values_${idPart(JSON.stringify([datasetId, filter ?? null]))}`;
      return {
        id,
        name: "rows",
        kind: "aggregate" as const,
        datasetId,
        aggregate: {
          id,
          name: "rows",
          op: "count" as const,
          ...(filter ? { filter } : {}),
        },
      };
    });
    const where = allOf(
      predicate,
      searchPredicate(dimensionId, search, label?.id),
    );
    const named = expressionFields(where).add(dimensionId);
    const result = await queryDataModel(
      savepoint,
      workspaceId,
      modelId,
      {
        measureIds: measures.map((measure) => measure.id),
        groupBy: [dimensionId],
        limit: FILTER_VALUES_PER_WIDGET,
        ...(where ? { filter: where } : {}),
      },
      now,
      policy,
      false,
      undefined,
      true,
      // The counts in place of the model's measures, as a state query,
      // and only the dimensions the query names.
      (definition) => ({
        ...definition,
        dimensions: [
          ...definition.dimensions.filter((dimension) =>
            named.has(dimension.id),
          ),
          ...(label ? [label] : []),
        ],
        measures,
      }),
    );
    return result.rows
      .filter((row) =>
        Object.values(row.measures).some(
          (cell) => cell.value !== null && Number(cell.value) > 0,
        ),
      )
      .map((row) => {
        const label = row.dimensionLabels?.[dimensionId];
        return {
          value: row.dimensions[dimensionId] ?? null,
          ...(label !== undefined ? { label } : {}),
        };
      });
  });
}

/**
 * The values one saved widget can show for a filter (#947, #1007), or null
 * when it does not follow the filter (it excludes it, or no mapping of the
 * filter names its source). Each widget reads under its own saved query,
 * checked against its current model or table first: its source (and
 * pinned version), its filter and period (a latest-items widget's timed
 * items, a single state item), its slide's scope and the dashboard's fixed
 * values; every viewer choice open; and the search.
 */
async function widgetFilterValues(
  tx: Transaction,
  workspaceId: string,
  widget: DashboardWidgetRow,
  filter: DashboardDataFilter,
  filters: DashboardDataFilter[],
  slideScope: SlideFilterScope,
  search: string,
  now: Date,
  defaults: DataPolicy,
): Promise<FilterValue[] | null> {
  const open = Object.fromEntries(filters.map((filter) => [filter.id, null]));
  const follows = (binding: {
    exclusions: readonly DashboardFilterExclusion[];
  }) =>
    !binding.exclusions.some((exclusion) => exclusion.filterId === filter.id);
  const dimensionOf = (definition: SemanticModelDefinition, id: string) => {
    const dimension = definition.dimensions.find(
      (dimension) => dimension.id === id,
    );
    if (!dimension) throw new DataServiceError("items_dimension_unknown");
    return dimension.datasetId;
  };
  if (widget.type === "items") {
    const binding = itemsWidgetBindingSchema.safeParse(
      widget.modelBinding,
    ).data;
    const [dimensionId] = binding
      ? filterMappingDimensions(filter, binding)
      : [];
    if (!binding || dimensionId === undefined || !follows(binding)) return null;
    return modelWidgetFilterValues(
      tx,
      workspaceId,
      binding.modelId,
      dimensionId,
      filter,
      search,
      async (savepoint, definition) => {
        await validateDashboardItems(
          savepoint,
          workspaceId,
          filters,
          binding,
          slideScope,
        );
        return {
          // What the widget counts: its images' rows.
          rows: [
            { datasetId: dimensionOf(definition, binding.imageDimensionId) },
          ],
          predicate: itemsModelQuery(
            definition,
            filters,
            open,
            binding,
            1,
            {},
            slideScope,
          ).query.filter,
        };
      },
      now,
      defaults,
    );
  }
  if (widget.type === "state") {
    const binding = stateWidgetBindingSchema.safeParse(
      widget.modelBinding,
    ).data;
    const [dimensionId] = binding
      ? filterMappingDimensions(filter, binding)
      : [];
    if (!binding || dimensionId === undefined || !follows(binding)) return null;
    const options = stateWidgetOptionsSchema.parse(widget.options);
    return modelWidgetFilterValues(
      tx,
      workspaceId,
      binding.modelId,
      dimensionId,
      filter,
      search,
      async (savepoint, definition) => {
        await validateDashboardState(
          savepoint,
          workspaceId,
          filters,
          binding,
          slideScope,
        );
        return {
          // What the widget counts: its states' rows.
          rows: [
            { datasetId: dimensionOf(definition, binding.stateDimensionId) },
          ],
          predicate: stateModelQuery(
            definition,
            filters,
            open,
            binding,
            options.layout === "single" ? options.item : null,
            {},
            slideScope,
          ).query.filter,
        };
      },
      now,
      defaults,
    );
  }
  if (widget.type === "rows") {
    const binding = storedRowsWidgetBindingSchema.safeParse(
      widget.modelBinding,
    ).data;
    const [dimensionId] = binding
      ? filterMappingDimensions(filter, binding.source)
      : [];
    if (!binding || dimensionId === undefined || !follows(binding)) return null;
    const source = binding.source;
    if ("modelId" in source)
      return modelWidgetFilterValues(
        tx,
        workspaceId,
        source.modelId,
        dimensionId,
        filter,
        search,
        async (savepoint) => {
          // The saved binding checked against the current release, as a
          // query would; what it counts: the rows of its counted dataset.
          const { datasetId, predicate } = await rowsFilterRows(
            savepoint,
            workspaceId,
            { ...binding, source },
            filters,
            open,
            slideScope,
            now,
            defaults,
          );
          return { rows: [{ datasetId }], predicate };
        },
        now,
        defaults,
      );
    return tableWidgetFilterValues(
      tx,
      workspaceId,
      widget.id,
      {
        table: source.table,
        filter: binding.filter,
        exclusions: binding.exclusions,
      },
      dimensionId,
      filter,
      filters,
      open,
      slideScope,
      search,
      now,
      defaults,
      (savepoint) =>
        validateDashboardRows(
          savepoint,
          workspaceId,
          filters,
          binding,
          slideScope,
          {
            policy: defaults,
            now: () => now,
          },
        ),
    );
  }
  if (widget.type !== "measure") return null;
  const binding = measureWidgetBindingSchema.safeParse(
    widget.modelBinding,
  ).data;
  const [dimensionId] = binding ? filterMappingDimensions(filter, binding) : [];
  if (!binding || dimensionId === undefined || !follows(binding)) return null;
  const options = measureWidgetOptionsSchema.parse(widget.options);
  if (!isTableBinding(binding))
    return modelWidgetFilterValues(
      tx,
      workspaceId,
      binding.modelId,
      dimensionId,
      filter,
      search,
      async (savepoint, definition) => {
        // The saved binding as a query would check it: its measures,
        // grouping, view and mappings against the current release.
        await validateDashboardMeasure(
          savepoint,
          workspaceId,
          filters,
          binding,
          options,
          slideScope,
        );
        // The widget's own period (#784), as queryDashboardMeasure reads it.
        const windows = options.period
          ? compareMeasureWindows(
              options.period,
              now,
              options.periodTimeZone ??
                (await findWorkspace(savepoint, workspaceId))?.timeZone ??
                "UTC",
            )
          : null;
        const scoped = windows
          ? measurePeriodBinding(
              binding,
              definition.dimensions,
              options.periodWindow === "previous"
                ? windows.previous
                : windows.current,
            )
          : binding;
        return {
          // What the widget's measures read: their facts' rows.
          rows: measureDatasets(definition, binding.measureIds),
          predicate: dashboardModelQuery(
            filters,
            open,
            scoped,
            FILTER_VALUES_PER_WIDGET,
            "first",
            {},
            slideScope,
          ).filter,
        };
      },
      now,
      defaults,
    );
  // A table-bound widget: its saved binding at its saved grain, as every
  // query checks it (its values, grouping, field types, view and
  // mappings); a broken one offers nothing.
  return tableWidgetFilterValues(
    tx,
    workspaceId,
    widget.id,
    binding,
    dimensionId,
    filter,
    filters,
    open,
    slideScope,
    search,
    now,
    defaults,
    (savepoint) =>
      validateDashboardMeasure(
        savepoint,
        workspaceId,
        filters,
        binding,
        options,
        slideScope,
        { policy: defaults, now: () => now },
      ),
    options,
  );
}

/**
 * The values a widget that reads a table directly (a table-bound measure
 * widget, #947, or a rows widget on a table, #948) can show for a filter
 * mapped to the table's field: the requested filter's field, at the
 * version the widget pins, from the table's schema (under the query
 * timeout), its own changed type failing the answer; then the saved
 * binding checked (`validate`); then the field with a row count, not the
 * saved aggregates regrouped (a sum over several currencies would fail),
 * under the widget's filter, period, slide scope and the dashboard's
 * fixed values.
 */
async function tableWidgetFilterValues(
  tx: Transaction,
  workspaceId: string,
  widgetId: string,
  binding: {
    table: TableBindingRef;
    filter?: DataExpression | undefined;
    exclusions: DashboardFilterExclusion[];
    dateFieldId?: string | undefined;
  },
  dimensionId: string,
  filter: DashboardDataFilter,
  filters: DashboardDataFilter[],
  open: Record<string, DashboardFilterValue>,
  slideScope: SlideFilterScope,
  search: string,
  now: Date,
  defaults: DataPolicy,
  validate: (savepoint: Transaction) => Promise<unknown>,
  options?: MeasureWidgetOptions,
): Promise<FilterValue[]> {
  const { policy } = await resolveDataPolicy(tx, workspaceId, defaults);
  const fields = await withQueryTimeout(tx, policy, (savepoint) =>
    tableFields(savepoint, workspaceId, binding.table),
  );
  if (fields.find((field) => field.id === dimensionId)?.type !== filter.type)
    throw new FilterMappingTypeChanged();
  await tx.transaction(validate);
  const where = allOf(binding.filter, searchPredicate(dimensionId, search));
  const data = await queryDashboardMeasure(
    tx,
    workspaceId,
    {
      id: widgetId,
      binding: {
        table: binding.table,
        values: [{ op: "count" }],
        groupBy: [dimensionId],
        ...(binding.dateFieldId !== undefined
          ? { dateFieldId: binding.dateFieldId }
          : {}),
        ...(where ? { filter: where } : {}),
        exclusions: binding.exclusions,
      },
      options: {
        view: "table",
        limit: FILTER_VALUES_PER_WIDGET,
        ...(options?.period ? { period: options.period } : {}),
        ...(options?.periodTimeZone
          ? { periodTimeZone: options.periodTimeZone }
          : {}),
        ...(options?.periodWindow
          ? { periodWindow: options.periodWindow }
          : {}),
      },
    },
    filters,
    open,
    now,
    defaults,
    "en",
    {},
    slideScope,
  );
  if (data.error !== null) throw new DataServiceError(data.error);
  return (data.result?.rows ?? []).map((row) => ({
    value: row.dimensions[dimensionId] ?? null,
  }));
}

/**
 * A saved dashboard's shared filter's values for a viewer (#947, #1007,
 * ADR 0022 §5): the union, over the saved widgets that follow the filter
 * (measure widgets on a model or a table, latest-items and state widgets),
 * of what each widget's own saved query can show, grouped by the dimension
 * or field the filter maps its source to (widgetFilterValues). Every
 * filter is open (null), so no viewer choice narrows the list; fixed
 * values and slide scopes still apply, so nothing outside the saved
 * dashboard's scope is listed. The search applies in each widget's query
 * (by value, or by a model dimension's label), which then lists at most
 * FILTER_VALUES_PER_WIDGET values; sorted and paged like a model
 * dimension's values, with labels when a model dimension has them. A
 * widget that no longer matches its model or table offers nothing. A
 * filter without a mapping is `dashboard_filter_unknown`; the filter's own
 * mapping on a dimension or field of another type is
 * `dashboard_filter_type_changed`.
 */
export async function dashboardFilterValues(
  tx: Transaction,
  workspaceId: string,
  dashboard: {
    slides: readonly {
      scope?: unknown;
      widgets: readonly DashboardWidgetRow[];
    }[];
    dataFilters: unknown;
  },
  filterId: string,
  input: { search: string; offset: number; limit: number },
  now: Date,
  defaults: DataPolicy = DEFAULT_DATA_POLICY,
) {
  const filters = dashboardDataFiltersSchema.parse(dashboard.dataFilters ?? []);
  const filter = filters.find((filter) => filter.id === filterId);
  if (!filter || !filter.mappings.length)
    throw new DataServiceError("dashboard_filter_unknown", 404);
  const found = new Map<string, FilterValue>();
  const errors: string[] = [];
  let read = 0;
  for (const slide of dashboard.slides)
    for (const widget of slide.widgets) {
      let shown: FilterValue[] | null;
      try {
        shown = await widgetFilterValues(
          tx,
          workspaceId,
          widget,
          filter,
          filters,
          slideScopeOf(slide),
          input.search,
          now,
          defaults,
        );
      } catch (error) {
        rethrowWorkspaceGone(error);
        if (error instanceof FilterMappingTypeChanged) throw error;
        read += 1;
        errors.push(safeDataError(error));
        continue;
      }
      if (shown === null) continue;
      read += 1;
      for (const entry of shown) {
        const key = JSON.stringify(entry.value);
        if (!found.get(key)?.label) found.set(key, entry);
      }
    }
  // Every widget failed: say why rather than offering nothing.
  if (read > 0 && errors.length === read)
    throw new DataServiceError(errors[0]!);
  // Searched in each widget's query already.
  const values = [...found.values()].sort(({ value: a }, { value: b }) =>
    a === null
      ? b === null
        ? 0
        : 1
      : b === null
        ? -1
        : compareDataValues(filter.type, a, b),
  );
  const page = values.slice(input.offset, input.offset + input.limit);
  return {
    values: page.map((entry) => entry.value),
    ...(page.some((entry) => entry.label !== undefined)
      ? {
          labels: page.map((entry) => entry.label ?? String(entry.value ?? "")),
        }
      : {}),
    total: values.length,
    offset: input.offset,
  };
}

/**
 * A table field's values for a shared filter's choices (#947): the table
 * as a table-bound widget reads it (its pinned preparation version, if
 * any), searched and paged like a model dimension's. Any table's field:
 * the route asks for `data:preview`; viewers read dashboardFilterValues.
 */
export async function dashboardTableValues(
  tx: Transaction,
  workspaceId: string,
  binding: TableBindingRef,
  fieldId: string,
  input: { search: string; offset: number; limit: number },
  now: Date,
  defaults = DEFAULT_DATA_POLICY,
) {
  const kind = tableBindingRefKind(binding.ref);
  if (!kind) throw new DataServiceError("table_binding_source_unsupported");
  // Only a preparation's output has versions to pin (ADR 0032 §2).
  if (binding.version !== undefined && kind !== "prepared")
    throw new DataServiceError("table_binding_version_unsupported");
  const { policy } = await resolveDataPolicy(tx, workspaceId, defaults);
  await tx.execute(
    sql`select set_config('statement_timeout', ${String(policy.queryTimeoutMs ?? 0)}, true)`,
  );
  const loader = createTableLoader(
    tx,
    workspaceId,
    now,
    policy,
    tableBindingDependencies(binding),
  );
  // One spelling of the ref, as the pin and loadBoundTable name it.
  const ref = tableRefKey(binding.ref);
  const table = await loader.load(ref);
  const field = table.fields.find((field) => field.id === fieldId);
  if (!field) throw new DataServiceError("table_field_not_found", 404);
  if (field.type === "json")
    throw new DataServiceError("model_dimension_json_unsupported");
  return distinctValues(
    { id: fieldId, name: field.name, datasetId: ref, fieldId },
    table,
    field,
    input,
    loader.budget,
  );
}

/** A dimension's distinct values (and labels), searched, sorted and paged. */
function distinctValues(
  dimension: ModelDimension,
  table: DataTable,
  field: DataField,
  input: { search: string; offset: number; limit: number },
  budget: DataLoader["budget"],
) {
  const labels = dimensionValueLabels(dimension, table, budget);
  const unique = new Map<string, { value: unknown; label: string }>(),
    search = input.search.toLowerCase();
  for (const row of table.rows) {
    budget.tick();
    const value = row[dimension.fieldId] ?? null;
    const label =
      labels.get(dataKey(table.fields, row, [dimension.fieldId])) ??
      String(value ?? "");
    if (
      !search ||
      String(value ?? "")
        .toLowerCase()
        .includes(search) ||
      label.toLowerCase().includes(search)
    )
      unique.set(JSON.stringify(value), { value, label });
  }
  const values = [...unique.values()].sort(({ value: a }, { value: b }) =>
    a === null
      ? b === null
        ? 0
        : 1
      : b === null
        ? -1
        : compareDataValues(field.type, a, b),
  );
  return {
    values: values
      .slice(input.offset, input.offset + input.limit)
      .map((entry) => entry.value),
    ...(dimension.labelFieldId
      ? {
          labels: values
            .slice(input.offset, input.offset + input.limit)
            .map((entry) => entry.label),
        }
      : {}),
    total: values.length,
    offset: input.offset,
  };
}

/**
 * The model dimension that reads a money field's currency column
 * (`currencyField`), as `{ currencyDimensionId }`; none without one.
 */
function currencyDimension(
  dimensions: readonly { id: string; datasetId: string; fieldId: string }[],
  datasetId: string,
  field: Pick<DataField, "currencyField">,
): { currencyDimensionId?: string } {
  if (!field.currencyField) return {};
  const found = dimensions.find(
    (entry) =>
      entry.datasetId === datasetId && entry.fieldId === field.currencyField,
  );
  return found ? { currencyDimensionId: found.id } : {};
}
