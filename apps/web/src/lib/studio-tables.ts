import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import {
  aggregateAcceptsField,
  aggregateFormat,
  fieldFits,
  suggestedAggregation,
  type DataField,
  measureBindingGrains,
  measureOptionsForBinding,
  measureQueryBinding,
  tableBindingFieldIds,
  tableMeasureIds,
  tableRefKey,
  TABLE_MEASURE_OPS,
  TABLE_MEASURE_VALUES_MAX,
  type DashboardDataFilter,
  type DashboardMeasureView,
  type DataType,
  type TableMeasureOp,
  type TableMeasureValue,
  type TableMeasureWidgetBinding,
  type TimeGrain,
} from "@netrics/domain";
import type { DataSource } from "./data-api";

type CatalogModel = PublishedModelCatalog["models"][number];
type MeasureOptions = Extract<DashboardWidget, { type: "measure" }>["options"];

/**
 * A table a measure widget can bind directly (#947, ADR 0032 §2): a
 * connector dataset, a manual table or a preparation's published output,
 * as `GET data/sources` lists it.
 */
export type BindableTable = DataSource & {
  kind: "source" | "manual" | "prepared";
};
export const BINDABLE_TABLE_KINDS = ["source", "manual", "prepared"] as const;

/** The data sources a widget may bind: observations and resources are none. */
export function bindableTables(
  sources: readonly DataSource[],
): BindableTable[] {
  return sources.filter((source): source is BindableTable =>
    (BINDABLE_TABLE_KINDS as readonly string[]).includes(source.kind),
  );
}

/** A table by its ref, whatever case its UUID is spelled in. */
export function findTable(
  tables: readonly BindableTable[],
  ref: string,
): BindableTable | undefined {
  const key = tableRefKey(ref);
  return tables.find((table) => tableRefKey(table.id) === key);
}

/**
 * The table a saved or draft widget reads directly, with its pinned
 * version: a table-bound measure widget's `binding.table` (#947), a rows
 * widget's `binding.source.table` (#948); null for anything else.
 */
export function widgetTableRef(
  widget: unknown,
): { ref: string; version?: number } | null {
  const { type, binding } = widget as { type?: string; binding?: unknown };
  if (!binding || typeof binding !== "object") return null;
  const holder =
    type === "rows"
      ? (binding as { source?: unknown }).source
      : type === "measure"
        ? binding
        : null;
  if (!holder || typeof holder !== "object" || !("table" in holder))
    return null;
  const table = (holder as { table: unknown }).table;
  if (
    !table ||
    typeof table !== "object" ||
    typeof (table as { ref?: unknown }).ref !== "string"
  )
    return null;
  const { ref, version } = table as { ref: string; version?: unknown };
  return typeof version === "number" ? { ref, version } : { ref };
}

/** The preparation a `prepared:<id>:<output>` ref reads, else undefined. */
export function tablePreparationId(ref: string): string | undefined {
  const parts = ref.split(":");
  return parts.length === 3 && parts[0] === "prepared" ? parts[1] : undefined;
}

/**
 * A preparation output as a pinned version has it (#947): the fields of
 * that version's output, which may differ from the latest one's. Without
 * the version's outputs (still loading, or nothing pinned), the table as
 * listed; an output the version lacks has no fields.
 */
export function tableAtVersion<T extends Pick<BindableTable, "id" | "fields">>(
  table: T,
  version: { outputs?: Record<string, BindableTable["fields"]> } | undefined,
): T {
  if (!version?.outputs) return table;
  const output = table.id.split(":").slice(2).join(":");
  return { ...table, fields: version.outputs[output] ?? [] };
}

/**
 * A table-bound widget's measure widget: what its fields edit (#947).
 */
export type TableMeasureWidget = Omit<
  Extract<DashboardWidget, { type: "measure" }>,
  "binding"
> & { binding: TableMeasureWidgetBinding };
export function isTableMeasureWidget(
  widget: DashboardWidget,
): widget is TableMeasureWidget {
  return widget.type === "measure" && "table" in widget.binding;
}

/** The order aggregations are offered in: the usual ones first. */
const OFFERED_OPS: readonly TableMeasureOp[] = [
  "sum",
  "avg",
  "min",
  "max",
  "count",
  "distinct_count",
];

/**
 * The aggregations a value offers for its field (ADR 0032 §1), as
 * `aggregateAcceptsField` allows them: sum and average read numbers, min
 * and max also dates and text, a count any field (its values that are not
 * null); without a field only a count of rows.
 */
export function tableValueOps(type: DataType | undefined): TableMeasureOp[] {
  if (type === undefined) return ["count"];
  return OFFERED_OPS.filter(
    (op) =>
      (TABLE_MEASURE_OPS as readonly string[]).includes(op) &&
      aggregateAcceptsField(op, type),
  );
}

/**
 * The type of a value's result (review of #1019), as the engine gives it:
 * a count is a whole number, a sum or average of numbers a number and of
 * integers or decimals a decimal, a minimum or maximum its field's type;
 * undefined when the field is not known.
 */
export function tableValueType(
  op: TableMeasureOp,
  type: DataType | undefined,
): DataType | undefined {
  if (op === "count" || op === "distinct_count") return "integer";
  if (type === undefined) return undefined;
  // As `aggregateData`: a sum or average of a number is a number, of an
  // integer or decimal a decimal.
  if (op === "sum" || op === "avg")
    return type === "number" ? "number" : "decimal";
  return type;
}

/**
 * A value's aggregation for a newly chosen field (#959): the average of a
 * percentage, the sum of other numbers (money, counts), else a count.
 */
export function defaultTableOp(
  field: Pick<DataField, "type" | "format" | "unit"> | undefined,
): TableMeasureOp {
  if (field === undefined) return "count";
  return suggestedAggregation(field);
}

/** A new value: the first number as `defaultTableOp` aggregates it, else a row count. */
export function defaultTableValue(
  table: Pick<BindableTable, "fields">,
): TableMeasureValue {
  const number = table.fields.find((field) => fieldFits("value", field));
  return number
    ? ({ op: defaultTableOp(number), fieldId: number.id } as TableMeasureValue)
    : { op: "count" };
}

/**
 * The table as the Studio's measure fields read a published model: its
 * values as measures (`v1`… named after their field, a row count after the
 * table) and its fields as dimensions (JSON fields are none), so grouping,
 * grains and view switches work as they do for models.
 */
export function tableCatalogModel(
  table: Pick<BindableTable, "id" | "name" | "fields">,
  binding: Pick<TableMeasureWidgetBinding, "values">,
): CatalogModel {
  const ids = tableMeasureIds(binding.values);
  return {
    modelId: table.id,
    modelName: table.name,
    measures: binding.values.map((value, index) => {
      const field = table.fields.find((field) => field.id === value.fieldId);
      // A sum keeps its field's format, a count is a count (#959).
      const format = aggregateFormat(value.op, field?.format);
      const type = tableValueType(value.op, field?.type);
      return {
        id: ids[index]!,
        name: (value.fieldId !== undefined && field?.name) || table.name,
        ...(type ? { type } : {}),
        ...(format ? { format } : {}),
      };
    }),
    dimensions: table.fields
      .filter((field) => field.type !== "json")
      .map((field) => ({
        id: field.id,
        name: field.name,
        type: field.type,
        ...(field.role === "image" ? { role: "image" as const } : {}),
      })),
  };
}

/**
 * The shared filters with the table mappings proposed for a table a widget
 * now binds (#947, ADR 0032 §4): a filter that maps no field of the table
 * yet gets one where another of its mappings reads exactly this table's
 * field, a model dimension over the same dataset and field (the
 * catalogue's `datasetId` and `fieldId`), of the filter's type. Anything
 * less certain is left to the editor, who maps or excludes the filter.
 */
export function proposeTableMappings(
  filters: readonly DashboardDataFilter[],
  table: Pick<BindableTable, "id" | "fields">,
  models: readonly CatalogModel[],
): DashboardDataFilter[] {
  const key = tableRefKey(table.id);
  return filters.map((filter) => {
    if (
      filter.mappings.some(
        (mapping) => "table" in mapping && tableRefKey(mapping.table) === key,
      )
    )
      return filter;
    const candidates = new Set<string>();
    for (const mapping of filter.mappings) {
      if (!("modelId" in mapping)) continue;
      const dimension = models
        .find((model) => model.modelId === mapping.modelId)
        ?.dimensions.find((entry) => entry.id === mapping.dimensionId);
      if (
        dimension?.datasetId === undefined ||
        dimension.fieldId === undefined ||
        tableRefKey(dimension.datasetId) !== key
      )
        continue;
      const field = table.fields.find(
        (field) => field.id === dimension.fieldId,
      );
      if (field && field.type === filter.type) candidates.add(field.id);
    }
    if (candidates.size !== 1) return filter;
    return {
      ...filter,
      mappings: [
        ...filter.mappings,
        { table: table.id, fieldId: [...candidates][0]! },
      ],
    };
  });
}

type FieldsOf = Pick<BindableTable, "fields"> &
  Partial<Pick<BindableTable, "reportingFieldId">>;
type BindingReads = Pick<
  TableMeasureWidgetBinding,
  "values" | "groupBy" | "dateFieldId" | "filter"
>;

/** The fields a binding's own filter names. */
function filterFieldIds(binding: Pick<BindingReads, "filter">): string[] {
  return binding.filter
    ? tableBindingFieldIds({ values: [], groupBy: [], filter: binding.filter })
    : [];
}

/**
 * Every field whose type a save records for a binding, as the server's
 * `tableBindingFieldTypes` reads them (ADR 0032 §3): its values, grouping,
 * date field and filter, the currency field of each amount it reads, and
 * with an own period the date that period reads (its `dateFieldId`, else
 * the table's reporting date).
 */
export function tableBindingReads(
  binding: BindingReads,
  options: { period?: unknown },
  table?: FieldsOf,
): Set<string> {
  const reads = new Set(tableBindingFieldIds(binding));
  const fieldOf = (id: string | undefined) =>
    id === undefined
      ? undefined
      : table?.fields.find((field) => field.id === id);
  const amounts = [
    ...binding.values.flatMap((value) =>
      value.fieldId === undefined ||
      value.op === "count" ||
      value.op === "distinct_count"
        ? []
        : [value.fieldId],
    ),
    ...binding.groupBy,
    ...filterFieldIds(binding),
  ];
  for (const id of amounts) {
    const currency = fieldOf(id)?.currencyField;
    if (currency !== undefined) reads.add(currency);
  }
  if (options.period !== undefined) {
    const reporting = fieldOf(table?.reportingFieldId);
    const date =
      binding.dateFieldId ??
      (reporting?.type === "date" ? reporting.id : undefined);
    if (date !== undefined) reads.add(date);
  }
  return reads;
}

/**
 * The saved field types a table binding keeps after an edit (#947, ADR
 * 0032 §3): the server keeps a type for every field the binding still
 * reads, so a field that changed type keeps failing with
 * `table_field_changed` until the editor chooses it again. Choosing a
 * field (`touched`) drops its type and its currency field's; a field the
 * edit no longer reads (directly, as an amount's currency, or as the date
 * an own period reads) drops its type too, so the next save records what
 * the table has now. Unrelated edits keep every type.
 */
export function withFieldTypesAfterEdit(
  previous: { binding: BindingReads; options: { period?: unknown } },
  next: { binding: TableMeasureWidgetBinding; options: { period?: unknown } },
  touched: readonly string[] = [],
  table?: FieldsOf,
): TableMeasureWidgetBinding {
  const { fieldTypes, ...rest } = next.binding;
  if (!fieldTypes) return rest;
  const before = tableBindingReads(previous.binding, previous.options, table);
  const after = tableBindingReads(next.binding, next.options, table);
  const dropped = new Set([
    ...touched,
    ...touched.flatMap((id) => {
      const currency = table?.fields.find(
        (field) => field.id === id,
      )?.currencyField;
      return currency === undefined ? [] : [currency];
    }),
    ...[...before].filter((id) => !after.has(id)),
  ]);
  const kept = Object.entries(fieldTypes).filter(([id]) => !dropped.has(id));
  return kept.length ? { ...rest, fieldTypes: Object.fromEntries(kept) } : rest;
}

/**
 * A measure widget's options when it is bound to another table or turned
 * into a table binding (#947): a single value, without the old own period
 * nor the window and time zone that period was read with, and without the
 * old values' order and labels.
 */
export function optionsForTable<O extends MeasureOptions>(options: O): O {
  const {
    period: _period,
    periodWindow: _window,
    periodTimeZone: _zone,
    ...rest
  } = options;
  return {
    ...measureOptionsForBinding({ measureIds: [], groupBy: [] }, rest as O),
    view: "value",
  };
}

/** The fields a table's row filter may name: those it queries (no JSON). */
export function tableFormulaRefs(
  fields: readonly { id: string; name: string; type: DataType }[],
): { id: string; name: string }[] {
  return fields
    .filter((field) => field.type !== "json")
    .map((field) => ({ id: field.id, name: field.name }));
}

/**
 * The tables the dashboard's filter editor lists (#947): those its widgets
 * bind, and those a saved filter mapping names, so a mapping to a table no
 * widget reads any more, or one that is gone, can still be removed. A table
 * the catalogue does not list is named by its ref, without fields.
 */
export function documentFilterTables(
  tables: readonly BindableTable[],
  bound: ReadonlySet<string>,
  filters: readonly DashboardDataFilter[],
): Pick<BindableTable, "id" | "name" | "fields">[] {
  const refs = new Map<string, string>();
  for (const table of tables)
    if (bound.has(tableRefKey(table.id)))
      refs.set(tableRefKey(table.id), table.id);
  for (const filter of filters)
    for (const mapping of filter.mappings)
      if ("table" in mapping && !refs.has(tableRefKey(mapping.table)))
        refs.set(tableRefKey(mapping.table), mapping.table);
  return [...refs.values()].map(
    (ref) => findTable(tables, ref) ?? { id: ref, name: ref, fields: [] },
  );
}

/**
 * Removes a value, moving the column labels, formats and order that named
 * the values after it along with them (their ids are positional, `v1`…).
 */
export function optionsWithoutValue<O extends MeasureOptions>(
  options: O,
  index: number,
  count: number,
): O {
  const ids = tableMeasureIds(Array.from({ length: count }));
  const moved = (id: string): string | null => {
    const at = ids.indexOf(id);
    if (at < 0) return id;
    if (at === index) return null;
    return at > index ? ids[at - 1]! : id;
  };
  const { labels, order, formats, ...rest } = options;
  const remap = <V>(entries: Record<string, V> | undefined) =>
    Object.fromEntries(
      Object.entries(entries ?? {}).flatMap(([id, value]) => {
        const next = moved(id);
        return next === null ? [] : [[next, value]];
      }),
    );
  const nextLabels = remap(labels);
  // A value's own format moves with it too (#959).
  const nextFormats = remap(formats);
  const nextOrder =
    order && moved(order.measureId) !== null
      ? { ...order, measureId: moved(order.measureId)! }
      : undefined;
  return {
    ...rest,
    ...(Object.keys(nextLabels).length ? { labels: nextLabels } : {}),
    ...(Object.keys(nextFormats).length ? { formats: nextFormats } : {}),
    ...(nextOrder ? { order: nextOrder } : {}),
  } as O;
}

const temporal = (type: DataType) => type === "date" || type === "timestamp";

/** Whether a table can be a line chart: it has a date or timestamp field. */
export function tableOffersLine(table: Pick<BindableTable, "fields">): boolean {
  return table.fields.some((field) => temporal(field.type));
}

/**
 * What a table widget groups by in another view (#947 review): a line
 * chart keeps a date or timestamp it groups by, else takes the table's
 * first one (none: no line); a table keeps three, a bar chart one, and a
 * table or bar chart without a grouping starts on the first field.
 */
export function tableGroupByForView(
  view: DashboardMeasureView,
  groupBy: readonly string[],
  table: Pick<BindableTable, "fields">,
): string[] {
  const fields = table.fields.filter((field) => field.type !== "json");
  if (view === "line") {
    const kept = groupBy.find((id) =>
      fields.some((field) => field.id === id && temporal(field.type)),
    );
    const first = fields.find((field) => temporal(field.type))?.id;
    const chosen = kept ?? first;
    return chosen === undefined ? [] : [chosen];
  }
  if (view === "value") return [...groupBy];
  if (groupBy.length) return groupBy.slice(0, view === "table" ? 3 : 1);
  return fields.slice(0, 1).map((field) => field.id);
}

/** How many values a view shows: a table all, a value or chart one. */
export function tableValuesForView(
  view: DashboardMeasureView,
  values: readonly TableMeasureValue[],
): TableMeasureValue[] {
  return view === "table"
    ? values.slice(0, TABLE_MEASURE_VALUES_MAX)
    : values.slice(0, 1);
}

/**
 * A table binding whose newly grouped timestamps start per day (#853), as
 * a model binding's do, except on the field a click-to-filter reads.
 */
export function tableBindingWithStartingGrains(
  binding: TableMeasureWidgetBinding,
  previous: readonly string[],
  table: Pick<BindableTable, "fields">,
  filters: readonly DashboardDataFilter[] = [],
): TableMeasureWidgetBinding {
  const interaction = filters.find(
    (filter) => filter.id === binding.interaction?.filterId,
  );
  const key = tableRefKey(binding.table.ref);
  const clicked = interaction?.mappings.flatMap((mapping) =>
    "table" in mapping && tableRefKey(mapping.table) === key
      ? [mapping.fieldId]
      : [],
  );
  const starting = table.fields.filter(
    (field) =>
      field.type === "timestamp" &&
      binding.groupBy.includes(field.id) &&
      !previous.includes(field.id) &&
      !Object.hasOwn(binding.groupByGrain ?? {}, field.id) &&
      !(clicked?.length === 1 && clicked[0] === field.id),
  );
  if (!starting.length) return binding;
  return {
    ...binding,
    groupByGrain: {
      ...binding.groupByGrain,
      ...Object.fromEntries(
        starting.map((field) => [field.id, "day" as TimeGrain]),
      ),
    },
  };
}

/**
 * A table binding after an edit, with the grains it can keep, the options
 * that still name its values and fields, and the saved types of the fields
 * the edit chose again (`touched`) dropped.
 */
export function tableWidgetPatch(
  widget: Pick<TableMeasureWidget, "binding" | "options">,
  next: TableMeasureWidgetBinding,
  table: FieldsOf | undefined,
  filters: readonly DashboardDataFilter[] = [],
  touched: readonly string[] = [],
  options: MeasureOptions = widget.options,
) {
  const grouped = table
    ? tableBindingWithStartingGrains(
        next,
        widget.binding.groupBy,
        table,
        filters,
      )
    : next;
  const binding = withFieldTypesAfterEdit(
    widget,
    {
      binding: measureBindingGrains(
        grouped,
        table && { dimensions: table.fields },
      ),
      options,
    },
    touched,
    table,
  );
  return {
    binding,
    options: measureOptionsForBinding(measureQueryBinding(binding), options),
  };
}

/**
 * A new binding to a table, and the dashboard's filters with the mappings
 * proposed for it: one value (the sum of its first number, else a row
 * count), no grouping.
 */
export function tableBindingFor(
  table: BindableTable,
  filters: readonly DashboardDataFilter[],
  models: readonly CatalogModel[],
): {
  binding: TableMeasureWidgetBinding;
  filters: DashboardDataFilter[];
} {
  return {
    binding: {
      table: { ref: table.id },
      values: [defaultTableValue(table)],
      groupBy: [],
      exclusions: [],
    },
    filters: proposeTableMappings(filters, table, models),
  };
}

/** A mapping a filter gains: the filter's id and the mapping. */
export interface AddedMapping {
  filterId: string;
  mapping: DashboardDataFilter["mappings"][number];
  /**
   * What the proposal was made from (`mappingBasis`): when the filter's
   * type or model mappings changed before it is added, it is dropped
   * (#1022).
   */
  basis?: string;
}

/**
 * What a filter's proposed table mapping depends on (`proposeTableMappings`):
 * its type and the model dimensions it maps to.
 */
export function mappingBasis(
  filter: Pick<DashboardDataFilter, "type" | "mappings">,
): string {
  return JSON.stringify([
    filter.type,
    filter.mappings
      .flatMap((mapping) =>
        "modelId" in mapping
          ? [`${mapping.modelId}\u0000${mapping.dimensionId}`]
          : [],
      )
      .sort(),
  ]);
}

/**
 * The mappings `proposed` adds to `before` (#948 review): what a new
 * widget's table proposes, apart from the filters it was proposed on.
 */
export function addedMappings(
  before: readonly DashboardDataFilter[],
  proposed: readonly DashboardDataFilter[],
): AddedMapping[] {
  const key = (mapping: DashboardDataFilter["mappings"][number]) =>
    JSON.stringify(mapping);
  return proposed.flatMap((filter) => {
    const was = new Set(
      (before.find((entry) => entry.id === filter.id)?.mappings ?? []).map(key),
    );
    const basis = mappingBasis(filter);
    return filter.mappings
      .filter((mapping) => !was.has(key(mapping)))
      .map((mapping) => ({ filterId: filter.id, mapping, basis }));
  });
}

/**
 * The filters as they are now with the proposed mappings added (#948
 * review): a filter removed meanwhile gets none, one already mapped to the
 * same source keeps its own, one whose type or model dimensions changed
 * since the proposal gets none (the proposal no longer follows from it,
 * #1022), and nothing else changes.
 */
export function withAddedMappings(
  filters: readonly DashboardDataFilter[],
  added: readonly AddedMapping[],
): DashboardDataFilter[] {
  const source = (mapping: DashboardDataFilter["mappings"][number]) =>
    "table" in mapping
      ? `table:${tableRefKey(mapping.table)}`
      : `model:${mapping.modelId}`;
  return filters.map((filter) => {
    const mine = added.filter(
      (entry) =>
        entry.filterId === filter.id &&
        (entry.basis === undefined || entry.basis === mappingBasis(filter)) &&
        !filter.mappings.some(
          (mapping) => source(mapping) === source(entry.mapping),
        ),
    );
    return mine.length
      ? {
          ...filter,
          mappings: [...filter.mappings, ...mine.map((entry) => entry.mapping)],
        }
      : filter;
  });
}
