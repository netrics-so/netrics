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
   * The fields a column of it shows (#948 review): its own, a dimension's
   * label, an amount's currency; the ids a confirmation names.
   */
  displayed: string[];
  /** Those of `displayed` known to be personal. */
  personalFields: string[];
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
      .map((field) => {
        // An amount's currency is shown with it: its classification counts.
        const displayed = [
          field.id,
          ...(field.currencyField !== undefined ? [field.currencyField] : []),
        ];
        const personalFields = displayed.filter((id) => personal.has(id));
        return {
          id: field.id,
          name: field.name,
          type: field.type,
          personal: personalFields.length > 0,
          displayed,
          personalFields,
          ...(field.currencyField !== undefined
            ? { currencyField: field.currencyField }
            : {}),
          ...(field.format ? { format: field.format } : {}),
        };
      });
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
    // Confirmed fields of a model are named with their dataset (#948
    // review), so one dataset's email never confirms another's.
    const qualify = (id: string) =>
      dimension.datasetId === undefined ? id : `${dimension.datasetId}:${id}`;
    const personalNow = shown.filter((_, index) => isPersonal(now[index]));
    // Only fields known to be personal, as published (the catalogue's
    // `personalFieldIds`) or now: never every field of a flagged one.
    const personalFields = [
      ...new Set([...(dimension.personalFieldIds ?? []), ...personalNow]),
    ].map(qualify);
    const personal = personalFields.length > 0 || dimension.personal === true;
    // Flagged personal by a catalogue that does not say which field: it
    // asks, and the server names the fields.
    const flagged = dimension.personal === true && !personalFields.length;
    const unknown =
      !personal &&
      dimension.personal === undefined &&
      (!table || !shown.length || now.some((field) => field === undefined));
    return {
      id: dimension.id,
      name: dimension.name,
      type: dimension.type,
      personal,
      displayed: shown.length ? shown.map(qualify) : [dimension.id],
      personalFields,
      ...(unknown || flagged ? { unknown: true } : {}),
      ...(dimension.format ? { format: dimension.format } : {}),
    };
  });
}

/**
 * What to confirm for a rows widget a save refused (#948 review): the
 * fields the server named, and those the catalogue knows. A table pinned
 * to a version is told by the server's refusal alone (#1022): the
 * catalogue lists the latest output, whose classification is not the
 * pinned version's, so only its names count.
 */
export function rowsRefusalConsent(
  widget: Pick<RowsWidget, "binding">,
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
  server: RowsServerNamed,
): {
  confirm: string[] | null;
  personalFields: string[];
  fields: RowsField[];
} {
  const { source } = widget.binding;
  const listed = rowsSourceFields(source, tables, models);
  const pinned = "table" in source && source.table.version !== undefined;
  // Pinned: the latest listing gives names only, nothing it says decides
  // which field a column shows (an amount's currency may differ).
  const fields = pinned
    ? listed.map(
        ({ unknown: _unknown, currencyField: _currency, ...field }) => ({
          ...field,
          personal: false,
          personalFields: [],
          displayed: [field.id],
        }),
      )
    : listed;
  // Without a per-column answer, each column the server named owes the
  // fields it named.
  const told: RowsServerNamed =
    pinned && !server.byColumn
      ? {
          ...server,
          byColumn: Object.fromEntries(
            (server.columns ?? []).map((id) => [id, server.fields ?? []]),
          ),
        }
      : server;
  return {
    ...rowsConsent(widget.binding, widget.binding.columns, fields, told),
    fields,
  };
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

/** What a server's read named: the columns and fields to confirm. */
export interface RowsServerNamed {
  /** The server answered (else: no answer, the catalogue alone counts). */
  checked?: boolean;
  columns?: readonly string[];
  fields?: readonly string[];
  /** Per column id, the fields to confirm (`personalColumnFields`). */
  byColumn?: Readonly<Record<string, readonly string[]>>;
}

/**
 * The fields a column needs confirmed (#948 review): those it shows that
 * the catalogue knows are personal, and those the server named for it
 * (`personalColumnFields`, also fields the catalogue does not know, a
 * model republished since). Never other fields in their place. When the
 * server names fields per column, a column it does not name has none of
 * its fields (#1022): the catalogue's displayed fields attribute only
 * when the server does not say.
 */
export function columnPersonalFields(
  column: RowsWidgetColumn,
  fields: readonly RowsField[],
  server: RowsServerNamed = {},
): string[] {
  const field = fields.find((entry) => entry.id === column.id);
  const displayed = field?.displayed ?? [column.id];
  const named = server.byColumn
    ? (server.byColumn[column.id] ?? [])
    : (server.fields ?? []).filter((id) => displayed.includes(id));
  return [...new Set([...(field?.personalFields ?? []), ...named])];
}

/**
 * Whether a column asks though no field of it is known to need it: its
 * classification is unknown (or flagged without saying which field) and
 * the server could not be asked. Confirming adds no field then: a save
 * that is refused names the fields.
 */
function uncertain(
  column: RowsWidgetColumn,
  fields: readonly RowsField[],
  server: RowsServerNamed,
): boolean {
  const field = fields.find((entry) => entry.id === column.id);
  return server.checked !== true && field?.unknown === true;
}

/**
 * The confirmation for columns about to be shown (#948, owner decision;
 * per field, enforced by the server, #948 review). The fields needing it
 * are the union of the catalogue's (`fields`) and the server's (`server`,
 * a read without the confirmation). Confirmed fields are those in the
 * binding's `personalFields` that the columns still show; any field that
 * needs it and is not confirmed asks, naming its columns, and confirming
 * adds exactly those fields.
 */
export function rowsConsent(
  binding: Pick<RowsWidgetBinding, "personalFields">,
  columns: readonly RowsWidgetColumn[],
  fields: readonly RowsField[],
  server: RowsServerNamed = {},
): { confirm: string[] | null; personalFields: string[] } {
  const kept = binding.personalFields ?? [];
  const confirmed = new Set(kept);
  const missing = columns.map((column) =>
    columnPersonalFields(column, fields, server).filter(
      (id) => !confirmed.has(id),
    ),
  );
  const asking = columns.filter(
    (column, index) =>
      missing[index]!.length > 0 ||
      (uncertain(column, fields, server) &&
        !columnPersonalFields(column, fields, server).length),
  );
  if (!asking.length) return { confirm: null, personalFields: kept };
  return {
    confirm: columnNames(
      asking.map((column) => column.id),
      columns,
      fields,
    ),
    personalFields: [...new Set([...kept, ...missing.flat()])],
  };
}

/** A binding with these confirmed fields (none: without the key). */
export function withPersonalFields<B extends RowsWidgetBinding>(
  binding: B,
  personalFields: readonly string[],
): B {
  const { personalFields: _previous, ...rest } = binding;
  return (
    personalFields.length
      ? { ...rest, personalFields: [...personalFields] }
      : rest
  ) as B;
}

/**
 * Requests per key (a column's identity, the source) whose answers may
 * come back out of order (#948 review): only the latest one of a key is
 * used, and `close` (the editor gone) makes every pending one moot.
 */
export function keyedSequence() {
  const latest = new Map<string, number>();
  let counter = 0;
  let closed = false;
  return {
    next: (key: string) => {
      counter += 1;
      latest.set(key, counter);
      return counter;
    },
    isLatest: (key: string, token: number) =>
      !closed && latest.get(key) === token,
    /** The latest token of `key`, if any. */
    current: (key: string) => latest.get(key),
    close: () => {
      closed = true;
    },
    open: () => {
      closed = false;
    },
  };
}

/**
 * Requests whose answers may come back out of order (#948 review): only
 * the latest one's answer is used.
 */
export function requestSequence() {
  let latest = 0;
  return {
    next: () => ++latest,
    isLatest: (token: number) => token === latest,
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
 * (else the first, ascending); the confirmed personal fields the columns
 * still show (removing a column removes its fields); and the saved field
 * types of the fields chosen again (`touched`) or no longer read (columns,
 * filter fields and their currencies) dropped, so the next save records
 * what the table has now (ADR 0032 §3). A type is never dropped for a
 * mismatch alone: the key fields' types stay, and a changed one keeps
 * failing with `table_field_changed`.
 */
export function rowsBindingAfterEdit(
  previous: RowsWidgetBinding,
  next: RowsWidgetBinding,
  fields: readonly RowsField[],
  touched: readonly string[] = [],
  /** Which column each confirmed field was confirmed for (field: column). */
  attribution: Readonly<Record<string, string>> = {},
): RowsWidgetBinding {
  const ids = next.columns.map((column) => column.id);
  const sort = ids.includes(next.sort.columnId)
    ? next.sort
    : { columnId: ids[0] ?? "", direction: "asc" as const };
  const { fieldTypes, ...rest } = next;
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
  // When the columns change, a confirmed field stays only while a column
  // it belongs to stays: one whose fields include it (the catalogue's), or
  // the one it was confirmed for (`attribution`, also fields only the
  // server named). Fields of removed columns, and fields no remaining
  // column can be told to show, go (#948 review).
  const sameColumns =
    ids.length === previous.columns.length &&
    previous.columns.every((column) => ids.includes(column.id));
  const owned = (id: string) =>
    next.columns.some(
      (column) =>
        attribution[id] === column.id ||
        (
          fields.find((field) => field.id === column.id)?.displayed ?? [
            column.id,
          ]
        ).includes(id) ||
        columnPersonalFields(column, fields).includes(id),
    );
  return withPersonalFields(
    {
      ...rest,
      sort,
      ...(kept.length ? { fieldTypes: Object.fromEntries(kept) } : {}),
    },
    (next.personalFields ?? []).filter((id) => sameColumns || owned(id)),
  );
}

/**
 * New columns for a rows binding (#948, owner decision): the binding after
 * the edit, and the columns to confirm first (`rowsConsent`), or null
 * when no confirmation is needed.
 */
export function rowsColumnsEdit(
  binding: RowsWidgetBinding,
  columns: RowsWidgetColumn[],
  fields: readonly RowsField[],
  touched: readonly string[] = [],
  /** What the server named for the proposed binding. */
  server: RowsServerNamed = {},
  attribution: Readonly<Record<string, string>> = {},
): { binding: RowsWidgetBinding; confirm: string[] | null } {
  const consent = rowsConsent(binding, columns, fields, server);
  return {
    binding: rowsBindingAfterEdit(
      binding,
      withPersonalFields({ ...binding, columns }, consent.personalFields),
      fields,
      touched,
      { ...attribution, ...rowsFieldColumns(columns, fields, server) },
    ),
    confirm: consent.confirm,
  };
}

/**
 * Which column each field to confirm belongs to (#948 review): field id
 * to column id, from the catalogue and the server's answer.
 */
export function rowsFieldColumns(
  columns: readonly RowsWidgetColumn[],
  fields: readonly RowsField[],
  server: RowsServerNamed = {},
): Record<string, string> {
  return Object.fromEntries(
    columns.flatMap((column) =>
      columnPersonalFields(column, fields, server).map(
        (id) => [id, column.id] as const,
      ),
    ),
  );
}

/**
 * The editor's record of which column each confirmed field was confirmed
 * for (#948 review), per widget: what lets a removed column take fields
 * only the server named with it. Kept for the editing session.
 */
const ATTRIBUTIONS = new Map<string, Record<string, string>>();
export function rowsAttribution(widgetId: string): Record<string, string> {
  return ATTRIBUTIONS.get(widgetId) ?? {};
}
export function rememberRowsAttribution(
  widgetId: string,
  columns: readonly RowsWidgetColumn[],
  fields: readonly RowsField[],
  server: RowsServerNamed = {},
): void {
  ATTRIBUTIONS.set(widgetId, {
    ...rowsAttribution(widgetId),
    ...rowsFieldColumns(columns, fields, server),
  });
}

/**
 * A column edit (`change`) applied to the binding as it is now (#948
 * review): an answer that comes back after other edits merges only the
 * columns and their confirmation into them.
 */
export function rowsApplyColumns(
  current: RowsWidgetBinding,
  change: (columns: RowsWidgetColumn[]) => RowsWidgetColumn[] | null,
  fields: readonly RowsField[],
  touched: readonly string[] = [],
  server: RowsServerNamed = {},
  attribution: Readonly<Record<string, string>> = {},
): { binding: RowsWidgetBinding; confirm: string[] | null } | null {
  const columns = change(current.columns);
  return columns
    ? rowsColumnsEdit(current, columns, fields, touched, server, attribution)
    : null;
}

/**
 * A column's field replaced (#948 review), by the column's identity (its
 * field id), not its place: null when that column is gone, or the new
 * field is already a column.
 */
export function replaceColumnField(from: string, to: string) {
  return (columns: RowsWidgetColumn[]): RowsWidgetColumn[] | null =>
    !columns.some((column) => column.id === from) ||
    columns.some((column) => column.id === to)
      ? null
      : columns.map((column) => (column.id === from ? { id: to } : column));
}

/** A column added (#948 review): null when it is a column already. */
export function addColumnField(id: string) {
  return (columns: RowsWidgetColumn[]): RowsWidgetColumn[] | null =>
    columns.some((column) => column.id === id) ? null : [...columns, { id }];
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

/**
 * The rows widget a dashboard save refused for its personal fields (#948
 * review): by its id, else by its place in the request (slides and
 * widgets in the draft's order), with what the server named.
 */
export function refusedRowsWidget(
  slides: readonly { id?: string; widgets: readonly DashboardWidget[] }[],
  details: {
    widgetId?: string;
    slideIndex?: number;
    widgetIndex?: number;
    personalColumns?: readonly string[];
    personalFieldIds?: readonly string[];
    personalColumnFields?: Readonly<Record<string, readonly string[]>>;
  },
): { widget: RowsWidget; slideId?: string; server: RowsServerNamed } | null {
  const widget =
    (details.widgetId !== undefined
      ? slides
          .flatMap((slide) => slide.widgets)
          .find((entry) => entry.id === details.widgetId)
      : undefined) ??
    (details.slideIndex !== undefined && details.widgetIndex !== undefined
      ? slides[details.slideIndex]?.widgets[details.widgetIndex]
      : undefined);
  if (widget?.type !== "rows") return null;
  const slideId = slides.find((slide) => slide.widgets.includes(widget))?.id;
  return {
    widget,
    ...(slideId !== undefined ? { slideId } : {}),
    server: {
      checked: true,
      columns: details.personalColumns ?? [],
      fields: details.personalFieldIds ?? [],
      ...(details.personalColumnFields
        ? { byColumn: details.personalColumnFields }
        : {}),
    },
  };
}
