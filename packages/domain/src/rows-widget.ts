import {
  dataFail,
  type DataExpression,
  type DataType,
} from "./data-expression.js";
import type { ModelQuery, SemanticModelDefinition } from "./data-model.js";
import {
  dashboardModelQuery,
  type DashboardDataFilter,
  type DashboardFilterExclusion,
  type DashboardFilterValue,
  type DeviceFilterScope,
  type SlideFilterScope,
  type TableBindingRef,
} from "./dashboard-data.js";
import type { FieldFormat } from "./field-format.js";

/**
 * The rows widget (#948, ADR 0032 §7): the rows of a table, or the distinct
 * combinations of a model's dimensions, as a bounded projection a screen
 * may show (ADR 0022 §5 as amended): at most `ROWS_LIMIT_MAX` rows of at
 * most `ROWS_COLUMNS_MAX` columns, text cut at `ROWS_TEXT_MAX` characters.
 */
export const ROWS_COLUMNS_MAX = 8;
export const ROWS_LIMIT_MAX = 50;
export const ROWS_LIMIT_DEFAULT = 10;
/** Text values (and labels) are cut to this many characters, with "…". */
export const ROWS_TEXT_MAX = 200;
/**
 * The most fields a rows query groups by: the engine's limit. The columns
 * and a table's key fields when they fit (otherwise the widget shows
 * distinct combinations); an amount's currency is grouped with it
 * internally (`ModelQuery.groupCurrencies`) and does not count.
 */
export const ROWS_GROUP_MAX = 10;
/** The internal row count a rows query over a model reads (#948). */
export const ROWS_COUNT_MEASURE_ID = "__rows";

/** What a rows widget reads: a published model, or a table directly. */
export type RowsWidgetSource = { modelId: string } | { table: TableBindingRef };

export interface RowsWidgetColumn {
  /** A model dimension's id, or a table's field id. */
  id: string;
  /** Shown instead of the dimension's or field's name. */
  label?: string;
  /** How a numeric column's values are shown (#959). */
  format?: FieldFormat;
}

export interface RowsWidgetSort {
  columnId: string;
  direction: "asc" | "desc";
}

/**
 * A rows widget's binding (#948, ADR 0032 §7). `personalFields` are the
 * fields classified `personal` (ADR 0026 §1) the Studio explicitly
 * confirmed to show on screens, by displayed field id; a column showing
 * any other personal field is refused (`rows_personal_field_unconfirmed`).
 * Field ids are qualified by dataset for a model source
 * (`<datasetId>:<fieldId>`). `fieldTypes` (a table
 * source only, set by the server on save) are the types of the fields the
 * binding reads, as for a table-bound measure widget (ADR 0032 §3).
 */
export interface RowsWidgetBinding {
  source: RowsWidgetSource;
  columns: RowsWidgetColumn[];
  sort: RowsWidgetSort;
  limit: number;
  filter?: DataExpression;
  exclusions: DashboardFilterExclusion[];
  personalFields?: string[];
  fieldTypes?: Record<string, DataType>;
}

export function isTableRowsSource(
  source: RowsWidgetSource,
): source is { table: TableBindingRef } {
  return "table" in source;
}

/**
 * Whether a rows widget is known, before any read, to show distinct
 * combinations (#948 review): a model's, or a preparation output's (no
 * declared keys). A table with keys shows its rows, unless its keys do not
 * fit (`rowsGroupBy`), which only a read tells.
 */
export function rowsKnownDistinct(source: RowsWidgetSource): boolean {
  return !isTableRowsSource(source) || source.table.ref.startsWith("prepared:");
}

/**
 * The fields a rows query groups by, in order (#948): the columns, then
 * the key fields of a table that declares them, when all of them fit
 * within `ROWS_GROUP_MAX`, so equal rows stay apart. Without keys (a
 * model, a preparation's output, keys that do not fit), the query groups
 * distinct combinations: `distinct` says so, and the Studio labels it.
 */
export function rowsGroupBy(
  binding: Pick<RowsWidgetBinding, "columns" | "sort">,
  hidden: { keys?: readonly string[] } = {},
): { groupBy: string[]; distinct: boolean } {
  const columns = binding.columns.map((column) => column.id);
  if (
    !columns.length ||
    columns.length > ROWS_COLUMNS_MAX ||
    new Set(columns).size !== columns.length
  )
    dataFail("rows_columns_invalid");
  if (!columns.includes(binding.sort.columnId))
    dataFail("rows_sort_invalid", binding.sort.columnId);
  const groupBy = [...columns];
  const keys = (hidden.keys ?? []).filter((id) => !groupBy.includes(id));
  if (!hidden.keys?.length || groupBy.length + keys.length > ROWS_GROUP_MAX)
    return { groupBy, distinct: true };
  return { groupBy: [...groupBy, ...keys], distinct: false };
}

/**
 * A copy of a model that counts the rows of `datasetId` and reads nothing
 * else (#948): a rows query's one measure, as a state query's, so the
 * model's own measures never count toward its limits.
 */
export function rowsQueryModel(
  model: SemanticModelDefinition,
  datasetId: string,
): SemanticModelDefinition {
  if (!model.datasets.includes(datasetId))
    dataFail("model_dataset_not_declared");
  return {
    ...model,
    measures: [
      {
        id: ROWS_COUNT_MEASURE_ID,
        name: "rows",
        kind: "aggregate",
        datasetId,
        aggregate: { id: ROWS_COUNT_MEASURE_ID, name: "rows", op: "count" },
      },
    ],
  };
}

/**
 * A rows widget's query (#948): one row count (`measureId`), grouped by
 * `groupBy` (`rowsGroupBy`) and each grouped amount's currency (so 10 EUR
 * and 10 USD stay apart, and each row carries its currency), ordered by
 * the sort column before the limit, and the widget's filter. The dashboard's filters, exclusions, the
 * screen's and the slide's scopes apply as in `dashboardModelQuery`, on
 * the source's mappings.
 */
export function rowsModelQuery(
  filters: readonly DashboardDataFilter[],
  values: Readonly<Record<string, DashboardFilterValue>>,
  binding: Pick<
    RowsWidgetBinding,
    "source" | "sort" | "limit" | "filter" | "exclusions"
  >,
  groupBy: readonly string[],
  measureId: string,
  scope?: DeviceFilterScope,
  slide?: SlideFilterScope,
): Omit<ModelQuery, "now"> {
  if (
    !Number.isInteger(binding.limit) ||
    binding.limit < 1 ||
    binding.limit > ROWS_LIMIT_MAX
  )
    dataFail("rows_limit_invalid");
  const query = dashboardModelQuery(
    filters,
    values,
    {
      ...binding.source,
      measureIds: [measureId],
      groupBy: [...groupBy],
      ...(binding.filter ? { filter: binding.filter } : {}),
      exclusions: binding.exclusions,
    },
    binding.limit,
    "first",
    scope,
    slide,
    { dimensionId: binding.sort.columnId, direction: binding.sort.direction },
  );
  return { ...query, groupCurrencies: true };
}

/** A value as text of at most `max` characters, cut with "…". */
export function cutRowsText(text: string, max = ROWS_TEXT_MAX): string {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
}

/** What a column's cells carry besides their value. */
export interface RowsCellField {
  type: DataType;
  unit?: string;
}

/** A rows widget's cell: a model measure cell, so clients share its formatter. */
export interface RowsWidgetCell {
  value: unknown;
  type: DataType;
  unit?: string;
  currency?: string;
  status: "ok" | "missing";
}

/**
 * One cell of a rows widget (#948): the value as grouped (a dimension's
 * label in its place, as text), text cut at `ROWS_TEXT_MAX`, with the
 * field's unit and the row's currency for an amount, so clients format it
 * as any measure cell. A missing value is `missing`.
 */
export function rowsCell(
  value: unknown,
  field: RowsCellField,
  label?: string,
  currency?: unknown,
): RowsWidgetCell {
  const shown = label ?? value;
  const type: DataType = label !== undefined ? "string" : field.type;
  const missing = shown === null || shown === undefined;
  return {
    value: missing
      ? null
      : typeof shown === "string"
        ? cutRowsText(shown)
        : shown,
    type,
    ...(field.unit && label === undefined ? { unit: field.unit } : {}),
    ...(typeof currency === "string" &&
    /^[A-Z]{3}$/.test(currency) &&
    label === undefined
      ? { currency }
      : {}),
    status: missing ? "missing" : "ok",
  };
}
