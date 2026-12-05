import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import {
  ROWS_COLUMNS_MAX,
  ROWS_LIMIT_MAX,
  contentBoxIn,
  rowsWidgetLabel,
  rowsWidgetLayout,
  tableBindingFieldIds,
  type Locale,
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
  /** A field it shows is classified personal (published or now). */
  personal: boolean;
  /**
   * Whether any field it shows is personal cannot be told here (a model's
   * dimension over a table the Studio does not list, from a catalogue
   * without classifications): it asks as a personal one does.
   */
  unknown?: boolean;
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
 * JSON, or a model's dimensions. A dimension counts as personal when any
 * field its column shows (its own, its label, an amount's currency; the
 * catalogue's `displayedFieldIds`) is, as published (the catalogue's
 * `personal`) or now (the table as listed); unknown when neither can be
 * told. The server checks every displayed field again on save and on
 * every read.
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
    const shown =
      dimension.displayedFieldIds ??
      (dimension.fieldId !== undefined ? [dimension.fieldId] : []);
    const table =
      dimension.datasetId !== undefined
        ? findTable(tables, dimension.datasetId)
        : undefined;
    const now = table
      ? shown.map((id) => table.fields.find((field) => field.id === id))
      : [];
    const personal =
      dimension.personal === true || now.some((field) => isPersonal(field));
    const unknown =
      !personal &&
      dimension.personal === undefined &&
      (!table || !shown.length || now.some((field) => field === undefined));
    return {
      id: dimension.id,
      name: dimension.name,
      type: dimension.type,
      personal,
      ...(unknown ? { unknown: true } : {}),
      ...(dimension.format ? { format: dimension.format } : {}),
    };
  });
}

/** Whether showing a field needs the confirmation: personal or unknown. */
export function needsConsent(field: RowsField | undefined): boolean {
  return field !== undefined && (field.personal || field.unknown === true);
}

/** A column's name as the Studio says it: its heading, else its field's. */
function columnName(
  column: RowsWidgetColumn,
  fields: readonly RowsField[],
): string {
  return (
    column.label ??
    fields.find((field) => field.id === column.id)?.name ??
    column.id
  );
}

/**
 * The column names a binding shows that need the confirmation (personal,
 * or not known not to be), in column order.
 */
export function personalColumnNames(
  columns: readonly RowsWidgetColumn[],
  fields: readonly RowsField[],
): string[] {
  return columns.flatMap((column) =>
    needsConsent(fields.find((entry) => entry.id === column.id))
      ? [columnName(column, fields)]
      : [],
  );
}

/** The names of these column ids, as the binding's columns name them. */
export function columnNames(
  ids: readonly string[],
  columns: readonly RowsWidgetColumn[],
  fields: readonly RowsField[],
): string[] {
  return ids.map((id) => {
    const column = columns.find((entry) => entry.id === id);
    return column
      ? columnName(column, fields)
      : (fields.find((field) => field.id === id)?.name ?? id);
  });
}

/**
 * The confirmation after columns or their schema change (#948, owner
 * decision): `columns` read with `to` (the fields as they are after the
 * change: another version of a preparation, say) against the binding's
 * columns read with `from`. A column needing the confirmation that was
 * not confirmed before asks again, naming every such column; once none
 * is shown, the confirmation goes.
 */
export function rowsConsent(
  binding: Pick<RowsWidgetBinding, "columns" | "allowPersonal">,
  from: readonly RowsField[],
  columns: readonly RowsWidgetColumn[],
  to: readonly RowsField[],
): { confirm: string[] | null; allowPersonal: boolean } {
  const sensitive = (
    list: readonly RowsWidgetColumn[],
    fields: readonly RowsField[],
  ) =>
    new Set(
      list
        .filter((column) =>
          needsConsent(fields.find((field) => field.id === column.id)),
        )
        .map((column) => column.id),
    );
  const before =
    binding.allowPersonal === true
      ? sensitive(binding.columns, from)
      : new Set<string>();
  const after = sensitive(columns, to);
  const newly = [...after].some((id) => !before.has(id));
  return newly
    ? { confirm: personalColumnNames(columns, to), allowPersonal: true }
    : {
        confirm: null,
        allowPersonal: after.size > 0 && binding.allowPersonal === true,
      };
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
  const plain = fields.filter((field) => !needsConsent(field)).slice(0, 3);
  const chosen = plain.length ? plain : fields.slice(0, 1);
  return chosen.map((field) => ({ id: field.id }));
}

/** A new rows widget's size in cells (#948): a head and a few rows. */
export const ROWS_DEFAULT_SIZE = { w: 6, h: 4 } as const;

/**
 * A new rows widget's number of rows (owner decision on #948 review): as
 * many as fit its default size on a 16:9 screen with the header, so it
 * starts without a "rows cut" note.
 */
export function startingRowsLimit(locale: Locale = "en"): number {
  const box = contentBoxIn({ x: 0, y: 0, ...ROWS_DEFAULT_SIZE }, "16x9", true);
  const { rowCapacity } = rowsWidgetLayout({
    label: rowsWidgetLabel(null, locale),
    ...box,
  });
  return Math.min(ROWS_LIMIT_MAX, Math.max(1, rowCapacity));
}

/** A binding with these columns, sorted by the first ascending. */
function bindingWith(
  source: RowsWidgetBinding["source"],
  columns: RowsWidgetColumn[],
  limit: number,
): RowsWidgetBinding {
  return {
    source,
    columns,
    sort: { columnId: columns[0]?.id ?? "", direction: "asc" },
    limit,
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
  limit = startingRowsLimit(),
): { binding: RowsWidgetBinding; filters: DashboardDataFilter[] } | null {
  const source = { table: { ref: table.id } };
  const columns = startingColumns(rowsSourceFields(source, [table], models));
  if (!columns.length) return null;
  return {
    binding: bindingWith(source, columns, limit),
    filters: proposeTableMappings(filters, table, models),
  };
}

/** A new rows binding on a published model; null without dimensions. */
export function rowsBindingForModel(
  model: CatalogModel,
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
  limit = startingRowsLimit(),
): RowsWidgetBinding | null {
  const source = { modelId: model.modelId };
  const columns = startingColumns(rowsSourceFields(source, tables, models));
  return columns.length ? bindingWith(source, columns, limit) : null;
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
 * Every field a table-bound rows binding reads whose type a save records
 * (ADR 0032 §3), as far as the Studio knows them: its columns, the fields
 * its filter names, and their amounts' currency fields. (The table's key
 * fields the server groups by are read too; it records those itself.)
 */
export function rowsBindingReads(
  binding: Pick<RowsWidgetBinding, "columns" | "filter">,
  fields: readonly RowsField[],
): Set<string> {
  const direct = [
    ...binding.columns.map((column) => column.id),
    ...rowsFilterFieldIds(binding.filter),
  ];
  return new Set(
    direct.flatMap((id) => {
      const currency = fields.find((field) => field.id === id)?.currencyField;
      return currency === undefined ? [id] : [id, currency];
    }),
  );
}

/**
 * A rows binding after an edit (#948): the sort on a column it still has
 * (else the first, ascending), the personal confirmation only while a
 * column that needs it is shown (another one later asks again), and the
 * saved types of the fields chosen again (`touched`) or no longer read
 * (columns, filter, currencies: the read sets before and after) dropped,
 * so the next save records what the table has now (ADR 0032 §3).
 * Unrelated edits keep every saved type.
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
  const after = rowsBindingReads(next, fields);
  const dropped = new Set([
    ...touched.flatMap((id) => {
      const currency = fields.find((field) => field.id === id)?.currencyField;
      return currency === undefined ? [id] : [id, currency];
    }),
    ...[...rowsBindingReads(previous, fields)].filter((id) => !after.has(id)),
  ]);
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
  const consent = rowsConsent(binding, fields, columns, fields);
  return {
    binding: rowsBindingAfterEdit(
      binding,
      {
        ...binding,
        columns,
        ...(consent.allowPersonal ? { allowPersonal: true } : {}),
      },
      fields,
      touched,
    ),
    confirm: consent.confirm,
  };
}

/**
 * The field "Add column" adds (#948 review): the first one not shown yet
 * that needs no confirmation, else the first one not shown (it asks).
 */
export function nextColumnField(
  binding: Pick<RowsWidgetBinding, "columns">,
  fields: readonly RowsField[],
): RowsField | undefined {
  const free = fields.filter(
    (field) => !binding.columns.some((column) => column.id === field.id),
  );
  return free.find((field) => !needsConsent(field)) ?? free[0];
}

/** Whether a binding shows a column that needs the confirmation. */
export function rowsNeedsConsent(
  binding: Pick<RowsWidgetBinding, "source" | "columns">,
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
): boolean {
  return (
    personalColumnNames(
      binding.columns,
      rowsSourceFields(binding.source, tables, models),
    ).length > 0
  );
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
