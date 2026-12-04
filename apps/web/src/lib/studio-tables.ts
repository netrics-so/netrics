import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import {
  aggregateAcceptsField,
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

/** The preparation a `prepared:<id>:<output>` ref reads, else undefined. */
export function tablePreparationId(ref: string): string | undefined {
  const parts = ref.split(":");
  return parts.length === 3 && parts[0] === "prepared" ? parts[1] : undefined;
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

const NUMERIC: readonly DataType[] = ["integer", "number", "decimal"];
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

/** A value's aggregation for a newly chosen field: a sum of a number. */
export function defaultTableOp(type: DataType | undefined): TableMeasureOp {
  if (type === undefined) return "count";
  return NUMERIC.includes(type) ? "sum" : "count";
}

/** A new value: the sum of the first number, else a row count. */
export function defaultTableValue(
  table: Pick<BindableTable, "fields">,
): TableMeasureValue {
  const number = table.fields.find((field) => NUMERIC.includes(field.type));
  return number ? { op: "sum", fieldId: number.id } : { op: "count" };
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
    measures: binding.values.map((value, index) => ({
      id: ids[index]!,
      name:
        (value.fieldId !== undefined &&
          table.fields.find((field) => field.id === value.fieldId)?.name) ||
        table.name,
    })),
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

/**
 * The saved field types a table binding keeps after an edit (#947, ADR
 * 0032 §3): the server keeps a type for every field the binding still
 * reads, so a field that changed type keeps failing with
 * `table_field_changed` until the editor chooses it again. Choosing a
 * field (`touched`) drops its type, as does no longer reading it, so the
 * next save records what the table has now.
 */
export function withFieldTypesAfterEdit(
  previous: Pick<
    TableMeasureWidgetBinding,
    "values" | "groupBy" | "dateFieldId" | "filter"
  >,
  next: TableMeasureWidgetBinding,
  touched: readonly string[] = [],
): TableMeasureWidgetBinding {
  const { fieldTypes, ...rest } = next;
  if (!fieldTypes) return rest;
  const before = new Set(tableBindingFieldIds(previous));
  const after = new Set(tableBindingFieldIds(next));
  const dropped = new Set([
    ...touched,
    ...[...before].filter((id) => !after.has(id)),
  ]);
  const kept = Object.entries(fieldTypes).filter(([id]) => !dropped.has(id));
  return kept.length ? { ...rest, fieldTypes: Object.fromEntries(kept) } : rest;
}

/**
 * Removes a value, moving the column labels and order that named the
 * values after it along with them (their ids are positional, `v1`…).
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
  const { labels, order, ...rest } = options;
  const nextLabels = Object.fromEntries(
    Object.entries(labels ?? {}).flatMap(([id, label]) => {
      const next = moved(id);
      return next === null ? [] : [[next, label]];
    }),
  );
  const nextOrder =
    order && moved(order.measureId) !== null
      ? { ...order, measureId: moved(order.measureId)! }
      : undefined;
  return {
    ...rest,
    ...(Object.keys(nextLabels).length ? { labels: nextLabels } : {}),
    ...(nextOrder ? { order: nextOrder } : {}),
  } as O;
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
  table: Pick<BindableTable, "fields"> | undefined,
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
    widget.binding,
    measureBindingGrains(grouped, table && { dimensions: table.fields }),
    touched,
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
