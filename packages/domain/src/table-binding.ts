import { dataFail, type DataField, type DataType } from "./data-expression.js";
import { aggregateAcceptsField } from "./data-preparation.js";
import { expressionReferences } from "./data-model-windows.js";
import type {
  ModelDimension,
  ModelMeasure,
  SemanticModelDefinition,
} from "./data-model.js";
import {
  TABLE_BINDING_FIELDS_MAX,
  tableRefKey,
  TABLE_MEASURE_OPS,
  TABLE_MEASURE_VALUES_MAX,
  tableMeasureIds,
  type TableBindingRef,
  type TableMeasureWidgetBinding,
} from "./dashboard-data.js";

/**
 * A table as a binding reads it: its data source id, name and current
 * fields, and the dataset's reporting field when it declares one (ADR 0026
 * section 4).
 */
export interface BindableTable {
  id: string;
  name: string;
  fields: readonly DataField[];
  reportingFieldId?: string;
}

/** Which kind of table a data source id names, or null for one no widget binds. */
export function tableBindingRefKind(
  ref: string,
): "dataset" | "prepared" | null {
  if (UUID.test(ref)) return "dataset";
  const parts = ref.split(":");
  return parts.length === 3 &&
    parts[0] === "prepared" &&
    UUID.test(parts[1]!) &&
    parts[2]!.length > 0
    ? "prepared"
    : null;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every field a table binding reads: its values' fields, its grouping, its
 * date field and the fields its own filter names, each once in that order.
 * These are the fields whose types the binding is saved against.
 */
export function tableBindingFieldIds(
  binding: Pick<
    TableMeasureWidgetBinding,
    "values" | "groupBy" | "dateFieldId" | "filter"
  >,
): string[] {
  return [
    ...new Set([
      ...binding.values.flatMap((value) =>
        value.fieldId === undefined ? [] : [value.fieldId],
      ),
      ...binding.groupBy,
      ...(binding.dateFieldId === undefined ? [] : [binding.dateFieldId]),
      ...(binding.filter ? [...expressionReferences(binding.filter)] : []),
    ]),
  ];
}

/**
 * The date field a table binding's period reads: its `dateFieldId`, else
 * the dataset's reporting field when that is a date.
 */
export function tableDateFieldId(
  table: Pick<BindableTable, "fields" | "reportingFieldId">,
  binding: Pick<TableMeasureWidgetBinding, "dateFieldId">,
): string | undefined {
  if (binding.dateFieldId !== undefined) return binding.dateFieldId;
  const reporting = table.fields.find(
    (field) => field.id === table.reportingFieldId,
  );
  return reporting?.type === "date" ? reporting.id : undefined;
}

/**
 * The types of the fields a table binding reads, as it is saved (#947):
 * what `tableModelDefinition` later checks the table's fields against.
 * Besides `tableBindingFieldIds`: the currency field each amount it
 * aggregates reads its currency from, and with `period` (a widget's own
 * period) the date field the period reads, the dataset's reporting field
 * when the binding names none. A field the table does not have is refused
 * (`table_field_not_found`), more than `TABLE_BINDING_FIELDS_MAX` fields
 * too (`table_binding_fields_invalid`).
 */
export function tableBindingFieldTypes(
  table: Pick<BindableTable, "fields" | "reportingFieldId">,
  binding: Pick<
    TableMeasureWidgetBinding,
    "values" | "groupBy" | "dateFieldId" | "filter"
  >,
  options: { period?: boolean } = {},
): Record<string, DataType> {
  const fieldOf = (id: string) => {
    const field = table.fields.find((field) => field.id === id);
    if (!field) dataFail("table_field_not_found", id);
    return field;
  };
  const ids = new Set(tableBindingFieldIds(binding));
  // An amount is read with its currency: aggregated by value (a count
  // reads no amount), grouped by or filtered on (#947 review).
  const amounts = [
    ...binding.values.flatMap((value) =>
      value.fieldId === undefined ||
      value.op === "count" ||
      value.op === "distinct_count"
        ? []
        : [value.fieldId],
    ),
    ...binding.groupBy,
    ...(binding.filter ? [...expressionReferences(binding.filter)] : []),
  ];
  for (const id of amounts) {
    const currency = fieldOf(id).currencyField;
    if (currency !== undefined) ids.add(currency);
  }
  const date = options.period ? tableDateFieldId(table, binding) : undefined;
  if (date !== undefined) ids.add(date);
  if (ids.size > TABLE_BINDING_FIELDS_MAX)
    dataFail("table_binding_fields_invalid");
  return Object.fromEntries([...ids].map((id) => [id, fieldOf(id).type]));
}

/**
 * The single-table model a table-bound widget runs through the semantic
 * query engine (#947, ADR 0032), built in memory, never stored:
 *
 * - one dataset, the table, and no relationships;
 * - one dimension per field (no JSON), its id the field's id, its name the
 *   field's; the date field (the binding's `dateFieldId`, else the table's
 *   reporting field when it is a date) is the reporting date a widget's
 *   own period reads; other dates are instants;
 * - one aggregate measure per value, `v1`…`v10` by position, named after
 *   its field (a row count after the table), with the aggregations
 *   `aggregateAcceptsField` allows for the field's type;
 * - a preparation output's pinned `version` as the dependencies the loader
 *   reads it at; other tables take none (current generation or snapshot).
 *
 * A field the binding was saved against (`fieldTypes`) that is gone or has
 * another type fails with `table_field_changed`.
 */
export function tableModelDefinition(
  table: BindableTable,
  binding: Pick<
    TableMeasureWidgetBinding,
    | "table"
    | "values"
    | "groupBy"
    | "groupByGrain"
    | "dateFieldId"
    | "fieldTypes"
    | "filter"
  >,
): {
  definition: SemanticModelDefinition;
  /** Positional, `v1`…: the query's measure ids. */
  measureIds: string[];
  dependencies: { prepared: Record<string, number> };
} {
  const { ref: requested, version } = binding.table;
  const kind = tableBindingRefKind(requested);
  if (!kind) dataFail("table_binding_source_unsupported", requested);
  // One table whatever case its UUID is spelled in; the definition and
  // the pin name it as loaded (its catalogue id).
  if (tableRefKey(table.id) !== tableRefKey(requested))
    dataFail("table_binding_source_mismatch", requested);
  const ref = table.id;
  if (version !== undefined) {
    if (kind !== "prepared") dataFail("table_binding_version_unsupported");
    if (!Number.isSafeInteger(version) || version < 1)
      dataFail("table_binding_version_invalid");
  }
  const fields = new Map(table.fields.map((field) => [field.id, field]));
  for (const [id, type] of Object.entries(binding.fieldTypes ?? {}))
    if (fields.get(id)?.type !== type) dataFail("table_field_changed", id);
  const field = (id: string) => {
    const found = fields.get(id);
    if (!found) dataFail("table_field_not_found", id);
    return found;
  };
  if (
    !binding.values.length ||
    binding.values.length > TABLE_MEASURE_VALUES_MAX
  )
    dataFail("table_binding_values_invalid");
  const measureIds = tableMeasureIds(binding.values);
  const measures: ModelMeasure[] = binding.values.map((value, index) => {
    if (!(TABLE_MEASURE_OPS as readonly string[]).includes(value.op))
      dataFail("table_binding_aggregate_unsupported", value.op);
    if (value.fieldId === undefined && value.op !== "count")
      dataFail("aggregate_field_required", measureIds[index]);
    const read = value.fieldId === undefined ? undefined : field(value.fieldId);
    if (read && !aggregateAcceptsField(value.op, read.type))
      dataFail("table_binding_aggregate_unsupported", read.id);
    const id = measureIds[index]!;
    const name = read?.name ?? table.name;
    return {
      id,
      name,
      kind: "aggregate",
      datasetId: ref,
      aggregate: {
        id,
        name,
        op: value.op,
        ...(read ? { fieldId: read.id } : {}),
      },
    };
  });
  for (const id of binding.groupBy) field(id);
  for (const id of Object.keys(binding.groupByGrain ?? {})) field(id);
  const dateFieldId = tableDateFieldId(table, binding);
  if (dateFieldId !== undefined && field(dateFieldId).type !== "date")
    dataFail("table_binding_date_field_invalid", dateFieldId);
  const dimensions: ModelDimension[] = table.fields
    .filter((field) => field.type !== "json")
    .map((field) => ({
      id: field.id,
      name: field.name,
      datasetId: ref,
      fieldId: field.id,
      ...(field.id === dateFieldId
        ? { timeAlignment: "reporting_date" as const }
        : field.type === "date"
          ? { timeAlignment: "instant" as const }
          : {}),
    }));
  return {
    definition: {
      version: 1,
      datasets: [ref],
      relationships: [],
      dimensions,
      measures,
    },
    measureIds,
    dependencies: tableBindingDependencies({
      ref,
      ...(version === undefined ? {} : { version }),
    }),
  };
}

/**
 * The dependencies a table binding's loader reads its table with: a
 * preparation output's pinned version, else none (the latest published
 * version, the current generation or snapshot).
 */
export function tableBindingDependencies(
  table: Pick<TableBindingRef, "ref" | "version">,
): { prepared: Record<string, number> } {
  return {
    prepared:
      table.version !== undefined &&
      tableBindingRefKind(table.ref) === "prepared"
        ? { [tableRefKey(table.ref).split(":")[1]!]: table.version }
        : {},
  };
}
