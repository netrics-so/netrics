"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { PublishedModelCatalog, RowsWidgetData } from "@netrics/contracts";
import { useRowsData } from "@/components/studio/rows-widget";
import { probeRowsPersonal } from "@/lib/rows-probe";
import { useTrackEdit } from "@/lib/studio-pending";
import {
  ROWS_LIMIT_MAX,
  fieldFits,
  type FieldFormat,
  type Locale,
  type DashboardDataFilter,
  type DataField,
  type RowsWidgetBinding,
  type RowsWidgetColumn,
} from "@netrics/domain";
import { useConfirmation, type Question } from "@/components/confirm-dialog";
import { webTranslator } from "@/lib/i18n/catalogs";
import { ExpressionEditor } from "@/components/data/expression-editor";
import { FormatEditor, formatChoice } from "@/components/data/format-editor";
import { dataErrorKey } from "@/lib/data-editing";
import {
  resolveExpressionDraft,
  type ExpressionDraft,
} from "@/lib/expression-draft";
import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import {
  canAddColumn,
  columnNames,
  moveColumn,
  nextColumnField,
  addColumnField,
  replaceColumnField,
  keyedSequence,
  rememberRowsAttribution,
  rowsApplyColumns,
  rowsAttribution,
  rowsBindingAfterEdit,
  rowsBindingForModel,
  rowsBindingForTable,
  rowsConsent,
  rowsFilterFieldIds,
  rowsSourceFields,
  sameRowsSource,
  withPersonalFields,
  type RowsServerNamed,
  type RowsField,
  type RowsWidget,
} from "@/lib/studio-rows";
import {
  addedMappings,
  findTable,
  withAddedMappings,
  tableAtVersion,
  tablePreparationId,
  type BindableTable,
} from "@/lib/studio-tables";
import type { StudioConnection, StudioEnv } from "@/lib/studio-widgets";
import {
  pinStatus,
  usePreparationVersions,
  type PreparationVersion,
} from "@/lib/use-preparation-versions";
import { FilterExclusions } from "./shared-filters";
import {
  MeasureSourcePicker,
  TableFilterMappings,
  TableSourceSummary,
  TableVersionField,
} from "./table-measure-fields";

type CatalogModel = PublishedModelCatalog["models"][number];

/** A parked row filter draft, as the Studio keeps it per widget. */
function parseDraft(text: string | undefined): ExpressionDraft | undefined {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as ExpressionDraft;
  } catch {
    return undefined;
  }
}

/**
 * The question before personal fields are shown on screens (#948, owner
 * decision): it names the personal columns and says that every TV and
 * kiosk showing the dashboard shows them to anyone in the room.
 */
export function personalQuestion(
  names: readonly string[],
  locale: Locale,
): Question {
  const t = webTranslator(locale, "data.dashboard.rows");
  return {
    title: t("personalTitle"),
    text: names.length
      ? t("personalText", {
          list: new Intl.ListFormat(locale, { type: "conjunction" }).format(
            names,
          ),
          count: names.length,
        })
      : t("personalTextUnknown"),
    confirm: t("personalConfirm"),
    cancel: t("personalCancel"),
  };
}

/** Asks `personalQuestion` in the app's dialog; render `dialog`. */
export function usePersonalConfirmation() {
  const locale = useLocale();
  const { ask, dialog } = useConfirmation();
  const confirm = (names: readonly string[]) =>
    ask(personalQuestion(names, locale));
  return { confirm, dialog };
}

/**
 * A new rows widget, or another widget changed into one (#948 review),
 * checked before it is made: the server's read of its binding without a
 * confirmation and the catalogue name the personal fields it shows; those
 * are asked for, and confirming adds exactly them (`personalFields`).
 * `prepare` answers the widget to make, or null when cancelled; any other
 * widget as it is.
 */
export function useRowsWidgetConsent(
  workspaceId: string | undefined,
  filters: readonly DashboardDataFilter[],
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
) {
  const { confirm, dialog } = usePersonalConfirmation();
  const track = useTrackEdit();
  const check = async <W extends { type: string }>(
    widget: W,
    isCurrent: () => boolean,
  ): Promise<W | null> => {
    const binding = (widget as unknown as { binding: RowsWidgetBinding })
      .binding;
    const server = workspaceId
      ? await probeRowsPersonal(workspaceId, filters, binding)
      : {};
    if (!isCurrent()) return null;
    const consent = rowsConsent(
      binding,
      binding.columns,
      rowsSourceFields(binding.source, tables, models),
      server,
    );
    if (consent.confirm && !(await confirm(consent.confirm))) return null;
    return {
      ...widget,
      binding: withPersonalFields(binding, consent.personalFields),
    };
  };
  /**
   * The widget to make once checked. The check counts as a pending edit
   * of the Studio until it answers (#1022); the caller's dispatch follows
   * in the same turn, so no save comes between.
   */
  const prepare = <W extends { type: string }>(
    widget: W,
    /** Whether it is still wanted once the server answered (#948 review). */
    isCurrent: () => boolean = () => true,
  ): Promise<W | null> =>
    widget.type !== "rows"
      ? Promise.resolve(widget)
      : // Moot (another slide, a newer choice): no longer pending.
        track(check(widget, isCurrent), isCurrent);
  return { prepare, dialog };
}

/**
 * The fields of a rows widget (#948, ADR 0032 §7): its source (a table,
 * with a preparation's version, or a published model), 1–8 columns in
 * order with optional headings, the sort, the number of rows, a row
 * filter, how shared filters apply, and the explicit confirmation before
 * a personal field is shown on screens.
 */
export function RowsFields({
  widget,
  models,
  tables,
  tablesFailed = false,
  connections,
  filters,
  dispatch,
  workspaceId,
  filterDraft,
  onFilterDraftChange,
  versions: givenVersions,
  preview,
  probeColumns,
}: {
  widget: RowsWidget;
  models: readonly CatalogModel[];
  tables: readonly BindableTable[];
  tablesFailed?: boolean;
  connections?: Readonly<Record<string, StudioConnection>>;
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
  /** The row filter's unapplied draft (JSON), kept by the Studio. */
  filterDraft?: string;
  onFilterDraftChange?: (value: string | undefined) => void;
  /** Published versions, for tests; otherwise loaded. */
  versions?: PreparationVersion[];
  /** The widget's preview, for tests; otherwise read (`useRowsData`). */
  preview?: RowsWidgetData | null;
  /** The server's check of a proposed binding, for tests. */
  probeColumns?: (binding: RowsWidgetBinding) => Promise<RowsServerNamed>;
}) {
  const t = useT("data.dashboard.rows"),
    dashboardT = useT("data.dashboard"),
    errors = useT("data.errors"),
    id = useId();
  const binding = widget.binding;
  const source = binding.source;
  const tableRef = "table" in source ? source.table : null;
  const listed = tableRef ? findTable(tables, tableRef.ref) : undefined;
  const preparationId = tableRef ? tablePreparationId(tableRef.ref) : undefined;
  const output = tableRef?.ref.split(":").slice(2).join(":") ?? "";
  const loaded = usePreparationVersions(
    workspaceId,
    givenVersions ? undefined : preparationId,
    tableRef?.version,
  );
  const versions = givenVersions ?? loaded.versions;
  const pin = givenVersions
    ? pinStatus({
        pinned: tableRef?.version,
        versions: givenVersions,
        next: null,
        failed: false,
      })
    : loaded.pin;
  const pinned =
    tableRef?.version === undefined
      ? undefined
      : versions?.find((entry) => entry.version === tableRef.version);
  // A pinned version's own fields (#947 review): nothing falls back to the
  // latest output's fields until they are known.
  const table =
    !tableRef || pin === "none"
      ? listed
      : pin === "ready" && listed
        ? tableAtVersion(listed, pinned)
        : pin === "ready" && preparationId !== undefined && pinned
          ? tableAtVersion(
              { id: tableRef.ref, fields: [] as BindableTable["fields"] },
              pinned,
            )
          : undefined;
  const unresolved = pin === "loading" || pin === "failed";
  const fields = useMemo(
    () => rowsSourceFields(source, tables, models, table),
    [source, tables, models, table],
  );
  const { confirm, dialog } = usePersonalConfirmation();
  const track = useTrackEdit();
  // A field classified personal after the widget was chosen (a
  // preparation's input, say): the read refuses it and names the columns
  // (#948 review), which the confirmation then names too.
  const read = useRowsData(widget, {
    workspaceId,
    dataFilters: filters,
    filterValues: {},
  } as unknown as StudioEnv);
  const data = preview === undefined ? read.data : preview;
  // The union of what the catalogue and the server's last refusal say
  // (#948 review); confirming adds exactly the fields named.
  const refusal: RowsServerNamed =
    data?.error === "rows_personal_field_unconfirmed"
      ? {
          checked: true,
          columns:
            data.personalColumns ?? binding.columns.map((column) => column.id),
          fields: data.personalFieldIds ?? [],
          ...(data.personalColumnFields
            ? { byColumn: data.personalColumnFields }
            : {}),
        }
      : {};
  const pending = rowsConsent(binding, binding.columns, fields, refusal);
  const toConfirm = pending.confirm ?? [];
  const confirmedNames = binding.columns
    .filter((column) =>
      (
        fields.find((field) => field.id === column.id)?.displayed ?? [column.id]
      ).some((id) => binding.personalFields?.includes(id)),
    )
    .map((column) => columnNames([column.id], binding.columns, fields)[0]!);
  // Late answers never overwrite newer edits (#948 review): per column
  // (and for the source) only the latest request's answer is used, applied
  // to the binding as it is then, and none once the editor is gone (the
  // widget made another type, say) or the source or version changed.
  const [sequence] = useState(keyedSequence);
  useEffect(() => {
    sequence.open();
    return () => sequence.close();
  }, [sequence]);
  const latest = useRef(binding);
  const latestFilters = useRef(filters);
  useEffect(() => {
    latest.current = binding;
    latestFilters.current = filters;
  });
  const sourceKey = (of: RowsWidgetBinding) => JSON.stringify(of.source);
  /** Whether an answer for `key` still applies to the widget as it is. */
  const applies = (key: string, token: number, source: string) =>
    sequence.isLatest(key, token) && sourceKey(latest.current) === source;
  const [localDraft, setLocalDraft] = useState<ExpressionDraft | undefined>();
  const draft = onFilterDraftChange ? parseDraft(filterDraft) : localDraft;
  const setDraft = (next: ExpressionDraft | undefined) =>
    onFilterDraftChange
      ? onFilterDraftChange(
          next === undefined ? undefined : JSON.stringify(next),
        )
      : setLocalDraft(next);
  const [showFilter, setShowFilter] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const filterFields: DataField[] = fields.map((field) => ({
    id: field.id,
    name: field.name,
    type: field.type,
    nullable: true,
  }));

  const set = (next: RowsWidgetBinding) =>
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: { binding: next },
    });
  /** Applies an edit; `touched` are the fields it chose again. */
  const update = (
    patch: Partial<RowsWidgetBinding>,
    touched: readonly string[] = [],
  ) =>
    set(
      rowsBindingAfterEdit(
        binding,
        { ...binding, ...patch },
        fields,
        touched,
        rowsAttribution(widget.id),
      ),
    );
  /** What the server says a proposed binding shows that is personal. */
  const probe = (proposed: RowsWidgetBinding) =>
    probeColumns
      ? probeColumns(proposed)
      : probeRowsPersonal(workspaceId, filters, proposed, widget.id);
  /**
   * Columns after an edit (`change`, applied to the columns as they are):
   * fields the server or the catalogue name that are not confirmed are
   * asked for first, naming their columns (cancel keeps the columns).
   */
  const changeColumnsNow = async (
    change: (columns: RowsWidgetColumn[]) => RowsWidgetColumn[] | null,
    touched: readonly string[],
    /** The column's identity: a newer edit of it supersedes this one. */
    key: string,
  ) => {
    const proposed = change(binding.columns);
    if (!proposed) return;
    const token = sequence.next(`column:${key}`);
    const source = sourceKey(binding);
    const server = await probe({ ...binding, columns: proposed });
    if (!applies(`column:${key}`, token, source)) return;
    // Applied by the column's identity to the binding as it is now: a
    // column moved or removed meanwhile drops the answer (#948 review).
    const apply = () =>
      rowsApplyColumns(
        latest.current,
        change,
        fields,
        touched,
        server,
        rowsAttribution(widget.id),
      );
    const asked = apply();
    if (!asked) return;
    if (asked.confirm && !(await confirm(asked.confirm))) return;
    if (!applies(`column:${key}`, token, source)) return;
    // As the binding is now; only what was asked for is confirmed.
    const now = apply();
    if (
      !now ||
      (now.confirm ?? []).join("\u0000") !==
        (asked.confirm ?? []).join("\u0000")
    )
      return;
    if (asked.confirm)
      rememberRowsAttribution(widget.id, now.binding.columns, fields, server);
    set(now.binding);
  };
  /**
   * Another source: its starting columns, confirmed first where one needs
   * it. Only an accepted switch drops the pending row filter (a cancelled
   * one keeps every edit, #948 review). The confirmation of the old source
   * does not carry over.
   */
  const switchSourceNow = async (
    made: RowsWidgetBinding,
    sourceFields: readonly RowsField[],
    proposed?: DashboardDataFilter[],
  ) => {
    const token = sequence.next("source");
    const source = sourceKey(binding);
    const added = proposed ? addedMappings(filters, proposed) : [];
    const server = await probe(made);
    if (!applies("source", token, source)) return;
    const consent = rowsConsent({}, made.columns, sourceFields, server);
    if (consent.confirm && !(await confirm(consent.confirm))) return;
    if (!applies("source", token, source)) return;
    if (consent.confirm)
      rememberRowsAttribution(widget.id, made.columns, sourceFields, server);
    setDraft(undefined);
    setShowFilter(false);
    setFilterError(null);
    // The number of rows chosen stays.
    set(
      withPersonalFields(
        { ...made, limit: latest.current.limit },
        consent.personalFields,
      ),
    );
    // The proposed mappings, into the filters as they are now.
    if (added.length)
      dispatch({
        type: "updateSettings",
        patch: {
          dataFilters: withAddedMappings(latestFilters.current, added),
        },
      });
  };
  /**
   * Another version of a preparation (#948 review): its output's fields
   * may classify the columns otherwise. The confirmation of the version
   * it was given for is cleared, and checked again against the new one
   * (fields it cannot tell yet count as unknown).
   */
  const switchVersionNow = async (version: number | undefined) => {
    if (!tableRef) return;
    const entry =
      version === undefined
        ? undefined
        : versions?.find((candidate) => candidate.version === version);
    const destination =
      version === undefined
        ? listed
        : entry?.outputs
          ? tableAtVersion(
              listed ?? {
                id: tableRef.ref,
                fields: [] as BindableTable["fields"],
              },
              entry,
            )
          : undefined;
    const to: RowsField[] = destination
      ? rowsSourceFields(source, tables, models, destination)
      : binding.columns.map((column) => {
          const known = fields.find((field) => field.id === column.id);
          return {
            ...(known ?? {
              id: column.id,
              name: column.id,
              type: "string" as const,
              displayed: [column.id],
            }),
            personal: false,
            personalFields: [],
            unknown: true,
          };
        });
    const nextSource = {
      table: {
        ref: tableRef.ref,
        ...(version === undefined ? {} : { version }),
      },
    };
    const token = sequence.next("source");
    const was = sourceKey(binding);
    const server = await probe({ ...binding, source: nextSource });
    if (!applies("source", token, was)) return;
    const current = latest.current;
    const consent = rowsConsent({}, current.columns, to, server);
    if (consent.confirm && !(await confirm(consent.confirm))) return;
    if (!applies("source", token, was)) return;
    const now = latest.current;
    if (consent.confirm)
      rememberRowsAttribution(widget.id, now.columns, to, server);
    // Another version may type its fields otherwise: the next save
    // records them as that version has them.
    set(
      rowsBindingAfterEdit(
        now,
        withPersonalFields(
          { ...now, source: nextSource },
          consent.personalFields,
        ),
        to,
        Object.keys(now.fieldTypes ?? {}),
      ),
    );
  };
  // Each counts as a pending edit until its answer is applied or dropped:
  // the Studio's save waits for it (#1022).
  // Each starts its request (taking its token) before its first await, so
  // it holds a save up only while it is the latest of its key on the
  // same source: a newer edit or the editor gone releases it at once.
  const live = <T,>(key: string, run: Promise<T>) => {
    const token = sequence.current(key);
    const source = sourceKey(latest.current);
    return track(run, () => token !== undefined && applies(key, token, source));
  };
  const changeColumns = (...args: Parameters<typeof changeColumnsNow>) =>
    live(`column:${args[2]}`, changeColumnsNow(...args));
  const switchSource = (...args: Parameters<typeof switchSourceNow>) =>
    live("source", switchSourceNow(...args));
  const switchVersion = (version: number | undefined) =>
    live("source", switchVersionNow(version));
  const firstFree = nextColumnField(binding, fields);
  const directionOf = binding.sort.direction;

  return (
    <fieldset className="measure-fields rows-fields">
      <legend>{t("legend")}</legend>
      {dialog}
      <MeasureSourcePicker
        id={id}
        current={"table" in source ? source : { modelId: source.modelId }}
        models={models}
        tables={tables}
        connections={connections}
        tablesFailed={tablesFailed}
        usable={(candidate) =>
          rowsSourceFields(candidate, tables, models).length > 0
        }
        unusableLabel={(name) => t("noColumnsOption", { name })}
        unusableHelp={t("noColumnsHelp")}
        onModel={(next) => {
          if (sameRowsSource(source, { modelId: next.modelId })) return;
          const made = rowsBindingForModel(next, tables, models);
          if (!made) return;
          void switchSource(
            made,
            rowsSourceFields(made.source, tables, models),
          );
        }}
        onTable={(next) => {
          if (sameRowsSource(source, { table: { ref: next.id } })) return;
          const made = rowsBindingForTable(next, filters, models);
          if (!made) return;
          void switchSource(
            made.binding,
            rowsSourceFields(made.binding.source, [next], models),
            made.filters,
          );
        }}
      />
      {table && tableRef ? (
        <TableSourceSummary
          table={listed ?? (table as BindableTable)}
          connections={connections}
        />
      ) : null}
      <p className="help">
        {"modelId" in source
          ? t("sourceHelpModel")
          : (listed?.kind ?? (preparationId ? "prepared" : "source")) ===
              "prepared"
            ? t("sourceHelpPrepared")
            : t("sourceHelpTable")}
      </p>
      {tableRef && preparationId !== undefined ? (
        <TableVersionField
          id={id}
          latest={listed?.schemaVersion}
          output={output}
          pinned={tableRef.version}
          versions={versions}
          failed={loaded.failed}
          hasMore={!givenVersions && loaded.hasMore}
          onLoadMore={loaded.loadMore}
          onChange={(version) => void switchVersion(version)}
        />
      ) : null}
      {tableRef ? (
        <p className="help">
          <Link href={`/workspaces/${workspaceId}/data`}>
            {dashboardT("table.editData")}
          </Link>
        </p>
      ) : null}
      {unresolved ? (
        pin === "loading" ? (
          <p className="help" role="status">
            {dashboardT("table.pinLoading", {
              version: tableRef!.version!,
            })}
          </p>
        ) : (
          <div className="field">
            <p className="error" role="alert">
              {dashboardT("table.pinFailed", {
                version: tableRef!.version!,
              })}
            </p>
            <button type="button" onClick={loaded.retry}>
              {dashboardT("retry")}
            </button>
          </div>
        )
      ) : (
        <>
          <fieldset className="rows-columns">
            <legend>{t("columns")}</legend>
            <p className="help">{t("columnsHelp")}</p>
            {binding.columns.map((column, index) => (
              <RowsColumnRow
                key={`${index}:${column.id}`}
                id={id}
                index={index}
                count={binding.columns.length}
                column={column}
                fields={fields}
                taken={binding.columns
                  .filter((_, at) => at !== index)
                  .map((entry) => entry.id)}
                onField={(fieldId) =>
                  void changeColumns(
                    replaceColumnField(column.id, fieldId),
                    [fieldId],
                    column.id,
                  )
                }
                onLabel={(label) =>
                  update({
                    columns: binding.columns.map((entry, at) => {
                      if (at !== index) return entry;
                      const { label: _label, ...rest } = entry;
                      return label.trim() ? { ...rest, label } : rest;
                    }),
                  })
                }
                onMove={(by) =>
                  update({ columns: moveColumn(binding.columns, index, by) })
                }
                onRemove={() =>
                  update({
                    columns: binding.columns.filter((_, at) => at !== index),
                  })
                }
              />
            ))}
            <button
              type="button"
              disabled={!canAddColumn(binding) || firstFree === undefined}
              onClick={() =>
                firstFree &&
                void changeColumns(
                  addColumnField(firstFree.id),
                  [firstFree.id],
                  firstFree.id,
                )
              }
            >
              {t("add")}
            </button>
          </fieldset>
          <div className="field-pair">
            <div className="field">
              <label htmlFor={`${id}-sort`}>{t("sort")}</label>
              <select
                id={`${id}-sort`}
                value={binding.sort.columnId}
                aria-describedby={`${id}-sort-help`}
                onChange={(event) =>
                  update({
                    sort: {
                      columnId: event.target.value,
                      direction: directionOf,
                    },
                  })
                }
              >
                {binding.columns.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.label ??
                      fields.find((field) => field.id === column.id)?.name ??
                      column.id}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${id}-direction`}>{t("direction")}</label>
              <select
                id={`${id}-direction`}
                value={directionOf}
                onChange={(event) =>
                  update({
                    sort: {
                      columnId: binding.sort.columnId,
                      direction: event.target.value as "asc" | "desc",
                    },
                  })
                }
              >
                <option value="asc">{t("ascending")}</option>
                <option value="desc">{t("descending")}</option>
              </select>
            </div>
          </div>
          <p className="help" id={`${id}-sort-help`}>
            {t("sortHelp")}
          </p>
          <div className="field">
            <label htmlFor={`${id}-limit`}>{t("limit")}</label>
            <input
              id={`${id}-limit`}
              type="number"
              min="1"
              max={ROWS_LIMIT_MAX}
              value={binding.limit}
              aria-describedby={`${id}-limit-help`}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (!Number.isFinite(value)) return;
                update({
                  limit: Math.min(
                    ROWS_LIMIT_MAX,
                    Math.max(1, Math.round(value)),
                  ),
                });
              }}
            />
            <p className="help" id={`${id}-limit-help`}>
              {t("limitHelp", { max: ROWS_LIMIT_MAX })}
            </p>
          </div>
          <RowsFormatFields
            columns={binding.columns}
            fields={fields}
            onChange={(index, format) =>
              update({
                columns: binding.columns.map((column, at) => {
                  if (at !== index) return column;
                  const { format: _format, ...rest } = column;
                  return format ? { ...rest, format } : rest;
                }),
              })
            }
          />
          {binding.filter !== undefined || draft !== undefined || showFilter ? (
            <div className="field rows-filter">
              <ExpressionEditor
                label={t("filter")}
                target="condition"
                fields={filterFields}
                initial={binding.filter}
                draft={draft}
                onDraftChange={(next) => {
                  setFilterError(null);
                  setDraft(next);
                }}
              />
              <div className="data-form-actions">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const filter = resolveExpressionDraft(
                        draft,
                        binding.filter,
                        "condition",
                        filterFields,
                      );
                      // Applying a filter chooses the fields it names again.
                      update({ filter }, rowsFilterFieldIds(filter));
                      setDraft(undefined);
                      setFilterError(null);
                    } catch (failure) {
                      setFilterError(errors(dataErrorKey(failure)));
                    }
                  }}
                >
                  {t("applyFilter")}
                </button>
                {draft !== undefined ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(undefined);
                      setFilterError(null);
                      if (binding.filter === undefined) setShowFilter(false);
                    }}
                  >
                    {t("discardFilter")}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const { filter: _filter, ...rest } = binding;
                    setDraft(undefined);
                    setShowFilter(false);
                    setFilterError(null);
                    set(
                      rowsBindingAfterEdit(
                        binding,
                        rest,
                        fields,
                        [],
                        rowsAttribution(widget.id),
                      ),
                    );
                  }}
                >
                  {t("removeFilter")}
                </button>
              </div>
              {draft !== undefined ? (
                <p className="help" role="status">
                  {dashboardT("applyBeforeSave")}
                </p>
              ) : null}
              {filterError ? (
                <p className="error" role="alert">
                  {filterError}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="field">
              <button type="button" onClick={() => setShowFilter(true)}>
                {t("addFilter")}
              </button>
            </div>
          )}
          {confirmedNames.length > 0 || toConfirm.length > 0 ? (
            <fieldset className="rows-personal">
              <legend>{t("personal")}</legend>
              {confirmedNames.length > 0 ? (
                <p className="help" role="status">
                  {t("personalShown", { names: confirmedNames.join(", ") })}
                </p>
              ) : null}
              {toConfirm.length > 0 ? (
                <>
                  <p className="help">
                    {t("personalPending", { names: toConfirm.join(", ") })}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void track(
                        (async () => {
                          if (!(await confirm(toConfirm))) return;
                          rememberRowsAttribution(
                            widget.id,
                            latest.current.columns,
                            fields,
                            refusal,
                          );
                          // Exactly the fields named, on the binding as it is.
                          const now = rowsConsent(
                            latest.current,
                            latest.current.columns,
                            fields,
                            refusal,
                          );
                          set(
                            withPersonalFields(
                              latest.current,
                              now.personalFields,
                            ),
                          );
                        })(),
                      )
                    }
                  >
                    {t("personalAllow")}
                  </button>
                </>
              ) : null}
            </fieldset>
          ) : null}
          {table && tableRef ? (
            <TableFilterMappings
              id={id}
              table={table}
              filters={filters}
              exclusions={binding.exclusions}
              onChange={(dataFilters) =>
                dispatch({ type: "updateSettings", patch: { dataFilters } })
              }
            />
          ) : null}
          <FilterExclusions
            filters={filters}
            exclusions={binding.exclusions}
            onChange={(exclusions) => update({ exclusions })}
          />
        </>
      )}
    </fieldset>
  );
}

/** One column: its field (personal ones marked), heading, order, removal. */
function RowsColumnRow({
  id,
  index,
  count,
  column,
  fields,
  taken,
  onField,
  onLabel,
  onMove,
  onRemove,
}: {
  id: string;
  index: number;
  count: number;
  column: RowsWidgetColumn;
  fields: readonly RowsField[];
  /** The other columns' fields: a field is a column once. */
  taken: readonly string[];
  onField: (fieldId: string) => void;
  onLabel: (label: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useT("data.dashboard.rows");
  const number = index + 1;
  const field = fields.find((entry) => entry.id === column.id);
  return (
    <fieldset className="rows-column">
      <legend>{t("columnNumber", { number })}</legend>
      <div className="field-pair">
        <div className="field">
          <label htmlFor={`${id}-column-${index}-field`}>{t("field")}</label>
          <select
            id={`${id}-column-${index}-field`}
            value={column.id}
            onChange={(event) => onField(event.target.value)}
          >
            {!field ? (
              <option value={column.id}>
                {t("missingField", { name: column.id })}
              </option>
            ) : null}
            {fields.map((entry) => (
              <option
                key={entry.id}
                value={entry.id}
                disabled={taken.includes(entry.id)}
              >
                {entry.personal
                  ? t("personalOption", { name: entry.name })
                  : entry.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-column-${index}-label`}>{t("label")}</label>
          <input
            id={`${id}-column-${index}-label`}
            type="text"
            maxLength={60}
            value={column.label ?? ""}
            placeholder={t("labelPlaceholder", {
              name: field?.name ?? column.id,
            })}
            onChange={(event) => onLabel(event.target.value)}
          />
        </div>
      </div>
      <div className="data-form-actions">
        <button
          type="button"
          disabled={index === 0}
          aria-label={t("moveUp", { number })}
          onClick={() => onMove(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          disabled={index === count - 1}
          aria-label={t("moveDown", { number })}
          onClick={() => onMove(1)}
        >
          ↓
        </button>
        <button type="button" disabled={count <= 1} onClick={onRemove}>
          {t("remove", { number })}
        </button>
      </div>
    </fieldset>
  );
}

/**
 * A rows widget's own number formats (#959, ADR 0032 §8): per numeric
 * column, a format over the one its field has (the choice "as its measure
 * or column"), as a measure widget's formats.
 */
function RowsFormatFields({
  columns,
  fields,
  onChange,
}: {
  columns: readonly RowsWidgetColumn[];
  fields: readonly RowsField[];
  onChange: (index: number, format: FieldFormat | null) => void;
}) {
  const t = useT("data.dashboard"),
    data = useT("data");
  // Numbers only, and a column that has a format to remove.
  const numeric = columns.flatMap((column, index) => {
    const field = fields.find((entry) => entry.id === column.id);
    return (field && fieldFits("value", { type: field.type })) ||
      column.format !== undefined
      ? [{ column, index, field }]
      : [];
  });
  if (!numeric.length) return null;
  return (
    <details
      className="measure-formats"
      open={columns.some((column) => column.format !== undefined)}
    >
      <summary>{t("numberFormats")}</summary>
      <p className="help">{t("numberFormatsHelp")}</p>
      {numeric.map(({ column, index, field }) => (
        <FormatEditor
          key={`${index}:${column.id}`}
          label={column.label ?? field?.name ?? column.id}
          value={column.format ?? null}
          noneLabel={
            field?.format
              ? t("inheritedFormat", {
                  format: data(
                    `fieldFormat.kinds.${formatChoice(field.format) || "number"}`,
                  ),
                })
              : t("defaultFormat")
          }
          onChange={(format) => onChange(index, format)}
        />
      ))}
    </details>
  );
}
