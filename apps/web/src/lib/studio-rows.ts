import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import {
  ROWS_COLUMNS_MAX,
  ROWS_LIMIT_DEFAULT,
  tableBindingFieldIds,
  tableRefKey,
  type DashboardDataFilter,
  type DataExpression,
  type DataType,
  type FieldFormat,
  type RowsWidgetBinding,
  type RowsWidgetColumn,
} from "@netrics/domain";
import {
  findTable,
  proposeTableMappings,
  type BindableTable,
} from "./studio-tables";

type CatalogModel = PublishedModelCatalog["models"][number];

/** A rows widget (#948, ADR 0032 §7). */
export type RowsWidget = Extract<DashboardWidget, { type: "rows" }>;

/**
 * A field a rows widget can show as a column: a table's field (JSON fields
 * are none) or a published model's dimension, with whether its schema
 * classifies it personal (ADR 0026 §1).
 */
export interface RowsField {
  id: string;
  name: string;
  type: DataType;
  personal: boolean;
  /** An amount's currency field, which a screen shows with it. */
  currencyField?: string;
  /** The field's own format (#959), which a column's format overrides. */
  format?: FieldFormat;
}

/** Whether a table's field is classified personal. */
function isPersonal(field: { classification?: string } | undefined): boolean {
  return field?.classification === "personal";
}

/**
 * The columns a rows widget's source offers (#948): a table's fields but
 * JSON, or a model's dimensions. A dimension counts as personal when the
 * table field it reads is (the catalogue's `datasetId` and `fieldId`,
 * looked up in the tables listed); the server checks every displayed
 * field again on save and on every read.
 */
export function rowsSourceFields(
  source: RowsWidgetBinding["source"],
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
  /** A table as its pinned version has it, when that differs. */
  table?: Pick<BindableTable, "fields">,
): RowsField[] {
  if ("table" in source) {
    const fields =
      table?.fields ?? findTable(tables, source.table.ref)?.fields ?? [];
    const personal = new Set(
      fields.filter((field) => isPersonal(field)).map((field) => field.id),
    );
    return fields
      .filter((field) => field.type !== "json")
      .map((field) => ({
        id: field.id,
        name: field.name,
        type: field.type,
        // An amount's currency is shown with it: its classification counts.
        personal:
          personal.has(field.id) ||
          (field.currencyField !== undefined &&
            personal.has(field.currencyField)),
        ...(field.currencyField !== undefined
          ? { currencyField: field.currencyField }
          : {}),
        ...(field.format ? { format: field.format } : {}),
      }));
  }
  const model = models.find((entry) => entry.modelId === source.modelId);
  return (model?.dimensions ?? []).map((dimension) => {
    const read =
      dimension.datasetId !== undefined && dimension.fieldId !== undefined
        ? findTable(tables, dimension.datasetId)?.fields.find(
            (field) => field.id === dimension.fieldId,
          )
        : undefined;
    return {
      id: dimension.id,
      name: dimension.name,
      type: dimension.type,
      personal: isPersonal(read),
      ...(dimension.format ? { format: dimension.format } : {}),
    };
  });
}

/** The column names a binding shows that are personal, in column order. */
export function personalColumnNames(
  columns: readonly RowsWidgetColumn[],
  fields: readonly RowsField[],
): string[] {
  return columns.flatMap((column) => {
    const field = fields.find((entry) => entry.id === column.id);
    return field?.personal ? [column.label ?? field.name] : [];
  });
}

/**
 * The first columns a new rows widget shows: up to three fields that are
 * not personal, so nothing personal reaches a screen without the
 * confirmation; a source with only personal fields starts on its first
 * (the Studio asks before it is kept).
 */
export function startingColumns(
  fields: readonly RowsField[],
): RowsWidgetColumn[] {
  const plain = fields.filter((field) => !field.personal).slice(0, 3);
  const chosen = plain.length ? plain : fields.slice(0, 1);
  return chosen.map((field) => ({ id: field.id }));
}

/** A binding with these columns, sorted by the first ascending. */
function bindingWith(
  source: RowsWidgetBinding["source"],
  columns: RowsWidgetColumn[],
): RowsWidgetBinding {
  return {
    source,
    columns,
    sort: { columnId: columns[0]?.id ?? "", direction: "asc" },
    limit: ROWS_LIMIT_DEFAULT,
    exclusions: [],
  };
}

/**
 * A new rows binding on a table (#948), and the dashboard's filters with
 * the table mappings an exact match proposes (ADR 0032 §4); null when the
 * table offers no column.
 */
export function rowsBindingForTable(
  table: BindableTable,
  filters: readonly DashboardDataFilter[],
  models: readonly CatalogModel[],
): { binding: RowsWidgetBinding; filters: DashboardDataFilter[] } | null {
  const source = { table: { ref: table.id } };
  const columns = startingColumns(rowsSourceFields(source, [table], models));
  if (!columns.length) return null;
  return {
    binding: bindingWith(source, columns),
    filters: proposeTableMappings(filters, table, models),
  };
}

/** A new rows binding on a published model; null without dimensions. */
export function rowsBindingForModel(
  model: CatalogModel,
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
): RowsWidgetBinding | null {
  const source = { modelId: model.modelId };
  const columns = startingColumns(rowsSourceFields(source, tables, models));
  return columns.length ? bindingWith(source, columns) : null;
}

/** The fields a binding's own filter names. */
export function rowsFilterFieldIds(
  filter: DataExpression | undefined,
): string[] {
  return filter
    ? tableBindingFieldIds({ values: [], groupBy: [], filter })
    : [];
}

/**
 * A rows binding after an edit (#948): the sort on a column it still has
 * (else the first, ascending), the personal confirmation only while a
 * personal column is shown (another one later asks again), and the saved
 * types of the fields chosen again (`touched`) or no longer shown dropped,
 * with their currency fields', so the next save records what the table
 * has now (ADR 0032 §3). Unrelated edits keep every saved type.
 */
export function rowsBindingAfterEdit(
  previous: RowsWidgetBinding,
  next: RowsWidgetBinding,
  fields: readonly RowsField[],
  touched: readonly string[] = [],
): RowsWidgetBinding {
  const ids = next.columns.map((column) => column.id);
  const sort = ids.includes(next.sort.columnId)
    ? next.sort
    : { columnId: ids[0] ?? "", direction: "asc" as const };
  const { allowPersonal, fieldTypes, ...rest } = next;
  const keepsPersonal =
    allowPersonal === true &&
    personalColumnNames(next.columns, fields).length > 0;
  const removed = previous.columns
    .map((column) => column.id)
    .filter((id) => !ids.includes(id));
  const dropped = new Set(
    [...touched, ...removed].flatMap((id) => {
      const currency = fields.find((field) => field.id === id)?.currencyField;
      return currency === undefined ? [id] : [id, currency];
    }),
  );
  const kept = Object.entries(fieldTypes ?? {}).filter(
    ([id]) => !dropped.has(id),
  );
  return {
    ...rest,
    sort,
    ...(keepsPersonal ? { allowPersonal: true } : {}),
    ...(kept.length ? { fieldTypes: Object.fromEntries(kept) } : {}),
  };
}

/**
 * New columns for a rows binding (#948, owner decision): the binding after
 * the edit, and the personal columns to confirm first, or null when no
 * confirmation is needed. A personal column that was not shown before
 * always asks (naming every personal column), also when others were
 * confirmed; once none is shown the confirmation goes.
 */
export function rowsColumnsEdit(
  binding: RowsWidgetBinding,
  columns: RowsWidgetColumn[],
  fields: readonly RowsField[],
  touched: readonly string[] = [],
): { binding: RowsWidgetBinding; confirm: string[] | null } {
  const before = new Set(
    binding.columns.flatMap((column) =>
      fields.some((field) => field.id === column.id && field.personal)
        ? [column.id]
        : [],
    ),
  );
  const names = personalColumnNames(columns, fields);
  const added = columns.some(
    (column) =>
      !before.has(column.id) &&
      fields.some((field) => field.id === column.id && field.personal),
  );
  const asks = names.length > 0 && (added || binding.allowPersonal !== true);
  return {
    binding: rowsBindingAfterEdit(
      binding,
      {
        ...binding,
        columns,
        ...(names.length > 0 ? { allowPersonal: true } : {}),
      },
      fields,
      touched,
    ),
    confirm: asks ? names : null,
  };
}

/** Whether another column may be added (at most `ROWS_COLUMNS_MAX`). */
export function canAddColumn(binding: Pick<RowsWidgetBinding, "columns">) {
  return binding.columns.length < ROWS_COLUMNS_MAX;
}

/** The column moved one place up (-1) or down (1). */
export function moveColumn(
  columns: readonly RowsWidgetColumn[],
  index: number,
  by: -1 | 1,
): RowsWidgetColumn[] {
  const to = index + by;
  if (to < 0 || to >= columns.length) return [...columns];
  const next = [...columns];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}

/** Whether two sources are the same table or model. */
export function sameRowsSource(
  a: RowsWidgetBinding["source"],
  b: RowsWidgetBinding["source"],
): boolean {
  if ("table" in a && "table" in b)
    return tableRefKey(a.table.ref) === tableRefKey(b.table.ref);
  return "modelId" in a && "modelId" in b && a.modelId === b.modelId;
}
