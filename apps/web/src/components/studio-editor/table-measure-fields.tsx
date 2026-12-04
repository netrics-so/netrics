"use client";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import type { PublishedModelCatalog } from "@netrics/contracts";
import {
  formatDataFormula,
  measureQueryBinding,
  parseDataFormula,
  PERIODS,
  periodLabel,
  tableBindingFieldIds,
  tableRefKey,
  TABLE_MEASURE_VALUES_MAX,
  type DashboardDataFilter,
  type DashboardMeasureView,
  type TableMeasureOp,
  type TableMeasureValue,
  type TableMeasureWidgetBinding,
} from "@netrics/domain";
import { ConnectorIcon } from "@/components/sources/connector-icon";
import { readDefinitionHistory } from "@/lib/data-api";
import { dataErrorKey } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";
import type { StudioAction } from "@/lib/studio-document";
import type { StudioConnection } from "@/lib/studio-widgets";
import {
  defaultTableOp,
  findTable,
  optionsWithoutValue,
  tableBindingFor,
  tableCatalogModel,
  tablePreparationId,
  tableValueOps,
  tableValuesForView,
  tableWidgetPatch,
  type BindableTable,
  type TableMeasureWidget,
} from "@/lib/studio-tables";
import {
  GroupByField,
  groupByForView,
  InteractionField,
  limitForView,
  optionsForModel,
  bindingWithStartingGrains,
} from "./measure-fields";
import { FilterExclusions } from "./shared-filters";

type CatalogModel = PublishedModelCatalog["models"][number];

/** A source picker value: `model:<id>` or `table:<ref>`. */
export function sourceValue(
  binding: { modelId: string } | { table: { ref: string } },
): string {
  return "modelId" in binding
    ? `model:${binding.modelId}`
    : `table:${tableRefKey(binding.table.ref)}`;
}

/**
 * The tables of a kind, as the picker groups them: connector data, manual
 * tables and preparation outputs, each by name.
 */
function tablesOfKind(
  tables: readonly BindableTable[],
  kind: BindableTable["kind"],
) {
  return tables
    .filter((table) => table.kind === kind)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Where a measure widget reads from (#947): a published model, or a table
 * next to them (connector data with its connection, manual tables,
 * preparation outputs). A table over the query row budget is listed but
 * cannot be chosen, and says why.
 */
export function MeasureSourcePicker({
  id,
  current,
  models,
  tables,
  connections = {},
  tablesFailed = false,
  onModel,
  onTable,
}: {
  id: string;
  current: { modelId: string } | { table: { ref: string } };
  models: readonly CatalogModel[];
  tables: readonly BindableTable[];
  connections?: Readonly<Record<string, StudioConnection>>;
  tablesFailed?: boolean;
  onModel: (model: CatalogModel) => void;
  onTable: (table: BindableTable) => void;
}) {
  const t = useT("data.dashboard");
  const value = sourceValue(current);
  const knownModel =
    "modelId" in current &&
    models.some((model) => model.modelId === current.modelId);
  const knownTable =
    "table" in current && findTable(tables, current.table.ref) !== undefined;
  const option = (table: BindableTable) => {
    const connection = table.connectionId
      ? connections[table.connectionId]?.name
      : undefined;
    const name = connection ? `${table.name} · ${connection}` : table.name;
    return (
      <option
        key={table.id}
        value={`table:${tableRefKey(table.id)}`}
        disabled={table.rowLimitExceeded === true}
      >
        {table.rowLimitExceeded ? t("table.tooManyRows", { name }) : name}
      </option>
    );
  };
  const groups = [
    ["source", "table.datasets"],
    ["manual", "table.manual"],
    ["prepared", "table.prepared"],
  ] as const;
  return (
    <div className="field">
      <label htmlFor={`${id}-source`}>{t("table.source")}</label>
      <select
        id={`${id}-source`}
        value={value}
        onChange={(event) => {
          const [kind, ...rest] = event.target.value.split(":");
          const key = rest.join(":");
          if (kind === "model") {
            const model = models.find((entry) => entry.modelId === key);
            if (model) onModel(model);
            return;
          }
          const table = findTable(tables, key);
          if (table && !table.rowLimitExceeded) onTable(table);
        }}
      >
        {"modelId" in current && !knownModel ? (
          <option value={value}>{t("missingModel")}</option>
        ) : null}
        {"table" in current && !knownTable ? (
          <option value={value}>{t("table.missing")}</option>
        ) : null}
        {models.length ? (
          <optgroup label={t("table.models")}>
            {models.map((model) => (
              <option key={model.modelId} value={`model:${model.modelId}`}>
                {model.modelName}
              </option>
            ))}
          </optgroup>
        ) : null}
        {groups.map(([kind, label]) => {
          const ofKind = tablesOfKind(tables, kind);
          return ofKind.length ? (
            <optgroup key={kind} label={t(label)}>
              {ofKind.map(option)}
            </optgroup>
          ) : null;
        })}
      </select>
      {tablesFailed ? (
        <p className="help" role="status">
          {t("table.tablesFailed")}
        </p>
      ) : null}
      {tables.some((table) => table.rowLimitExceeded) ? (
        <p className="help">{t("table.tooManyRowsHelp")}</p>
      ) : null}
    </div>
  );
}

/** The chosen table: its connection with the connector's logo, or its kind. */
export function TableSourceSummary({
  table,
  connections = {},
}: {
  table: BindableTable;
  connections?: Readonly<Record<string, StudioConnection>>;
}) {
  const t = useT("data.dashboard");
  const connection = table.connectionId
    ? connections[table.connectionId]
    : undefined;
  return (
    <p className="help table-source-summary">
      {connection ? (
        <>
          <ConnectorIcon
            name={connection.connector?.name ?? connection.name}
            brandColor={connection.connector?.brandColor ?? null}
            logo={connection.connector?.logo ?? null}
            size="small"
          />{" "}
          {t("table.connection", { name: connection.name })}
        </>
      ) : table.kind === "prepared" ? (
        t("table.kindPrepared")
      ) : table.kind === "manual" ? (
        t("table.kindManual")
      ) : null}{" "}
      {t("table.readsDirectly")}
    </p>
  );
}

/**
 * A preparation output's version (#947, owner decision): the latest
 * published, which a widget follows by default, or one pinned version.
 */
export function TableVersionField({
  id,
  latest,
  pinned,
  versions,
  failed = false,
  onChange,
}: {
  id: string;
  /** The version the table is listed at: the latest published. */
  latest: number;
  pinned: number | undefined;
  /** Published versions, newest first; null while loading. */
  versions: readonly { version: number; createdAt: string }[] | null;
  failed?: boolean;
  onChange: (version: number | undefined) => void;
}) {
  const t = useT("data.dashboard"),
    locale = useLocale(),
    zone = useViewerTimeZone();
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: zone,
  });
  const listed = [...(versions ?? [])];
  if (pinned !== undefined && !listed.some((v) => v.version === pinned))
    listed.push({ version: pinned, createdAt: "" });
  listed.sort((a, b) => b.version - a.version);
  return (
    <div className="field">
      <label htmlFor={`${id}-version`}>{t("table.version")}</label>
      <select
        id={`${id}-version`}
        value={pinned === undefined ? "" : String(pinned)}
        aria-describedby={`${id}-version-help`}
        onChange={(event) =>
          onChange(event.target.value ? Number(event.target.value) : undefined)
        }
      >
        <option value="">{t("table.followLatest", { version: latest })}</option>
        {listed.map((entry) => (
          <option key={entry.version} value={String(entry.version)}>
            {entry.createdAt
              ? t("table.pinnedAt", {
                  version: entry.version,
                  date: date.format(new Date(entry.createdAt)),
                })
              : t("table.pinned", { version: entry.version })}
          </option>
        ))}
      </select>
      <p className="help" id={`${id}-version-help`}>
        {failed ? t("table.versionsFailed") : t("table.versionHelp")}
      </p>
    </div>
  );
}

/** A preparation's published versions, newest first (the first page). */
function usePreparationVersions(
  workspaceId: string,
  preparationId: string | undefined,
) {
  const [state, setState] = useState<{
    id: string | undefined;
    versions: { version: number; createdAt: string }[] | null;
    failed: boolean;
  }>({ id: undefined, versions: null, failed: false });
  useEffect(() => {
    if (!preparationId) return;
    let alive = true;
    readDefinitionHistory(workspaceId, "preparations", preparationId)
      .then((history) => {
        if (alive)
          setState({
            id: preparationId,
            versions: history.versions,
            failed: false,
          });
      })
      .catch(() => {
        if (alive) setState({ id: preparationId, versions: [], failed: true });
      });
    return () => {
      alive = false;
    };
  }, [workspaceId, preparationId]);
  return state.id === preparationId ? state : { versions: null, failed: false };
}

/**
 * The shared filters on the bound table (#947, ADR 0032 §4): the field
 * each filter narrows, of the filter's type. Proposals made when the table
 * was chosen show here as chosen; a filter without a field needs one, or
 * is turned off for the widget with a reason (below).
 */
export function TableFilterMappings({
  id,
  table,
  filters,
  exclusions,
  onChange,
}: {
  id: string;
  table: Pick<BindableTable, "id" | "fields">;
  filters: readonly DashboardDataFilter[];
  exclusions: readonly { filterId: string }[];
  onChange: (filters: DashboardDataFilter[]) => void;
}) {
  const t = useT("data.dashboard");
  const key = tableRefKey(table.id);
  if (!filters.length) return null;
  return (
    <fieldset>
      <legend>{t("table.mappings")}</legend>
      <p className="help">{t("table.mappingsHelp")}</p>
      {filters.map((filter) => {
        const mapped = filter.mappings.find(
          (mapping) => "table" in mapping && tableRefKey(mapping.table) === key,
        );
        const excluded = exclusions.some(
          (exclusion) => exclusion.filterId === filter.id,
        );
        const fields = table.fields.filter(
          (field) => field.type === filter.type,
        );
        return (
          <div className="field" key={filter.id}>
            <label htmlFor={`${id}-map-${filter.id}`}>{filter.name}</label>
            <select
              id={`${id}-map-${filter.id}`}
              value={mapped && "fieldId" in mapped ? mapped.fieldId : ""}
              aria-invalid={(!mapped && !excluded) || undefined}
              onChange={(event) =>
                onChange(
                  filters.map((entry) =>
                    entry.id !== filter.id
                      ? entry
                      : {
                          ...entry,
                          mappings: [
                            ...entry.mappings.filter(
                              (mapping) =>
                                !(
                                  "table" in mapping &&
                                  tableRefKey(mapping.table) === key
                                ),
                            ),
                            ...(event.target.value
                              ? [
                                  {
                                    table: table.id,
                                    fieldId: event.target.value,
                                  },
                                ]
                              : []),
                          ],
                        },
                  ),
                )
              }
            >
              <option value="">{t("notMapped")}</option>
              {fields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </fieldset>
  );
}

/**
 * One value of a table-bound widget: a field (or the rows) and the
 * aggregations that field's type allows (`aggregateAcceptsField`).
 */
function TableValueRow({
  id,
  index,
  value,
  table,
  removable,
  onChange,
  onRemove,
}: {
  id: string;
  index: number;
  value: TableMeasureValue;
  table: BindableTable | undefined;
  removable: boolean;
  onChange: (value: TableMeasureValue) => void;
  onRemove: () => void;
}) {
  const t = useT("data.dashboard");
  const field = table?.fields.find((entry) => entry.id === value.fieldId);
  const ops = tableValueOps(field?.type);
  const number = index + 1;
  return (
    <fieldset className="table-value">
      <legend>{t("table.valueNumber", { number })}</legend>
      <div className="field-pair">
        <div className="field">
          <label htmlFor={`${id}-value-${index}-field`}>
            {t("table.field")}
          </label>
          <select
            id={`${id}-value-${index}-field`}
            value={value.fieldId ?? ""}
            onChange={(event) => {
              const fieldId = event.target.value || undefined;
              const type = table?.fields.find(
                (entry) => entry.id === fieldId,
              )?.type;
              const op = tableValueOps(type).includes(value.op)
                ? value.op
                : defaultTableOp(type);
              onChange(
                fieldId === undefined
                  ? { op: "count" }
                  : ({ op, fieldId } as TableMeasureValue),
              );
            }}
          >
            <option value="">{t("table.rows")}</option>
            {value.fieldId !== undefined && !field ? (
              <option value={value.fieldId}>{value.fieldId}</option>
            ) : null}
            {table?.fields
              .filter((entry) => entry.type !== "json")
              .map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-value-${index}-op`}>
            {t("table.aggregation")}
          </label>
          <select
            id={`${id}-value-${index}-op`}
            value={value.op}
            onChange={(event) =>
              onChange({
                ...value,
                op: event.target.value as TableMeasureOp,
              } as TableMeasureValue)
            }
          >
            {ops.includes(value.op) ? null : (
              <option value={value.op}>{t(`table.ops.${value.op}`)}</option>
            )}
            {ops.map((op) => (
              <option key={op} value={op}>
                {t(`table.ops.${op}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {removable ? (
        <button type="button" onClick={onRemove}>
          {t("table.removeValue", { number })}
        </button>
      ) : null}
    </fieldset>
  );
}

/**
 * The fields of a measure widget bound directly to a table (#947, ADR
 * 0032): the source picker, a preparation's version, the values and their
 * aggregations, grouping with time grains, the date its own period reads,
 * the row filter, and how shared filters apply.
 */
export function TableMeasureFields({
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
}: {
  widget: TableMeasureWidget;
  models: readonly CatalogModel[];
  tables: readonly BindableTable[];
  tablesFailed?: boolean;
  connections?: Readonly<Record<string, StudioConnection>>;
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
  filterDraft?: string;
  onFilterDraftChange?: (value: string | undefined) => void;
  /** Published versions, for tests; otherwise loaded. */
  versions?: { version: number; createdAt: string }[];
}) {
  const t = useT("data.dashboard"),
    errors = useT("data.errors"),
    locale = useLocale(),
    id = useId();
  const binding = widget.binding;
  const table = findTable(tables, binding.table.ref);
  const model = table ? tableCatalogModel(table, binding) : undefined;
  const preparationId =
    table?.kind === "prepared"
      ? tablePreparationId(binding.table.ref)
      : undefined;
  const loaded = usePreparationVersions(
    workspaceId,
    givenVersions ? undefined : preparationId,
  );
  const versions = givenVersions ?? loaded.versions;
  const refs =
    table?.fields.map((field) => ({ id: field.id, name: field.name })) ?? [];
  const publishedFormula = binding.filter
    ? formatDataFormula(binding.filter, refs)
    : "";
  const [localFormula, setFormula] = useState(publishedFormula);
  const formula = onFilterDraftChange
    ? (filterDraft ?? publishedFormula)
    : localFormula;
  const unapplied = onFilterDraftChange
    ? filterDraft !== undefined
    : formula !== publishedFormula;
  const [error, setError] = useState<string | null>(null);
  const view = widget.options.view;
  /** Applies an edit; `touched` are the fields it chose again. */
  const update = (
    patch: Partial<TableMeasureWidgetBinding>,
    touched: readonly string[] = [],
    options = widget.options,
  ) =>
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: tableWidgetPatch(
        widget,
        { ...binding, ...patch },
        table,
        filters,
        touched,
        options,
      ),
    });
  const setFilters = (dataFilters: DashboardDataFilter[]) =>
    dispatch({ type: "updateSettings", patch: { dataFilters } });
  const dateFields = table?.fields.filter((field) => field.type === "date");
  const reporting = table?.fields.find(
    (field) => field.id === table.reportingFieldId && field.type === "date",
  );
  return (
    <fieldset className="measure-fields">
      <legend>{t("table.legend")}</legend>
      <MeasureSourcePicker
        id={id}
        current={binding}
        models={models}
        tables={tables}
        connections={connections}
        tablesFailed={tablesFailed}
        onModel={(next) => {
          setFormula("");
          onFilterDraftChange?.(undefined);
          setError(null);
          const required = next.measures[0]?.requiredDimensions ?? [];
          dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: {
              binding: bindingWithStartingGrains(
                {
                  modelId: next.modelId,
                  measureIds: next.measures
                    .slice(0, 1)
                    .map((measure) => measure.id),
                  groupBy: required.slice(0, 3),
                  exclusions: [],
                },
                [],
                next,
              ),
              options: optionsForModel(widget.options, next),
            },
          });
        }}
        onTable={(next) => {
          if (tableRefKey(next.id) === tableRefKey(binding.table.ref)) return;
          setFormula("");
          onFilterDraftChange?.(undefined);
          setError(null);
          const made = tableBindingFor(next, filters, models);
          dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: {
              binding: made.binding,
              options: optionsForModel(widget.options, { measures: [] }),
            },
          });
          if (made.filters.some((filter, index) => filter !== filters[index]))
            setFilters(made.filters);
        }}
      />
      {table ? (
        <TableSourceSummary table={table} connections={connections} />
      ) : null}
      {table?.kind === "prepared" ? (
        <TableVersionField
          id={id}
          latest={table.schemaVersion}
          pinned={binding.table.version}
          versions={versions}
          failed={loaded.failed}
          onChange={(version) =>
            // Another version may type its fields otherwise: the next save
            // records them as that version has them.
            update(
              {
                table: {
                  ref: binding.table.ref,
                  ...(version === undefined ? {} : { version }),
                },
              },
              Object.keys(binding.fieldTypes ?? {}),
            )
          }
        />
      ) : null}
      <p className="help">
        <Link href={`/workspaces/${workspaceId}/data`}>
          {t("table.editData")}
        </Link>
      </p>
      <div className="field">
        <label htmlFor={`${id}-view`}>{t("view")}</label>
        <select
          id={`${id}-view`}
          value={view}
          onChange={(event) => {
            const next = event.target.value as DashboardMeasureView;
            update(
              {
                values: tableValuesForView(next, binding.values),
                groupBy: groupByForView(next, binding.groupBy, model),
              },
              [],
              {
                ...widget.options,
                view: next,
                limit: limitForView(next, widget.options.limit),
              },
            );
          }}
        >
          {(["value", "table", "bar", "line"] as const).map((option) => (
            <option key={option} value={option}>
              {t(`views.${option}`)}
            </option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend>{t("table.values")}</legend>
        {binding.values.map((value, index) => (
          <TableValueRow
            key={index}
            id={id}
            index={index}
            value={value}
            table={table}
            removable={binding.values.length > 1}
            onChange={(next) =>
              update(
                {
                  values: binding.values.map((entry, at) =>
                    at === index ? next : entry,
                  ),
                },
                [value.fieldId, next.fieldId].filter(
                  (fieldId): fieldId is string => fieldId !== undefined,
                ),
              )
            }
            onRemove={() =>
              update(
                {
                  values: binding.values.filter((_, at) => at !== index),
                },
                [],
                optionsWithoutValue(
                  widget.options,
                  index,
                  binding.values.length,
                ),
              )
            }
          />
        ))}
        {view === "table" ? (
          <button
            type="button"
            disabled={
              !table || binding.values.length >= TABLE_MEASURE_VALUES_MAX
            }
            onClick={() =>
              update({ values: [...binding.values, { op: "count" }] })
            }
          >
            {t("table.addValue")}
          </button>
        ) : null}
        <p className="help">{t("table.valuesHelp")}</p>
      </fieldset>
      <GroupByField
        view={view}
        dimensions={model?.dimensions ?? []}
        groupBy={binding.groupBy}
        grains={binding.groupByGrain ?? {}}
        fixed={new Set()}
        onChange={(groupBy) =>
          update({ groupBy }, [
            ...groupBy.filter((field) => !binding.groupBy.includes(field)),
            ...binding.groupBy.filter((field) => !groupBy.includes(field)),
          ])
        }
        onGrainChange={(groupByGrain) => update({ groupByGrain })}
      />
      {view !== "value" || binding.groupBy.length ? (
        <div className="field">
          <label htmlFor={`${id}-limit`}>{t("limit")}</label>
          <input
            id={`${id}-limit`}
            type="number"
            min="1"
            max="1000"
            value={widget.options.limit}
            onChange={(event) =>
              dispatch({
                type: "updateWidget",
                widgetId: widget.id,
                patch: {
                  options: {
                    ...widget.options,
                    limit: Number(event.target.value),
                  },
                },
              })
            }
          />
        </div>
      ) : null}
      <div className="field-pair">
        <div className="field">
          <label htmlFor={`${id}-period`}>{t("table.period")}</label>
          <select
            id={`${id}-period`}
            value={widget.options.period ?? ""}
            aria-describedby={`${id}-period-help`}
            onChange={(event) => {
              const { period: _period, ...rest } = widget.options;
              dispatch({
                type: "updateWidget",
                widgetId: widget.id,
                patch: {
                  options: event.target.value
                    ? {
                        ...rest,
                        period: event.target.value as (typeof PERIODS)[number],
                      }
                    : rest,
                },
              });
            }}
          >
            <option value="">{t("table.periodFilters")}</option>
            {PERIODS.map((period) => (
              <option key={period} value={period}>
                {periodLabel(period, locale)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-date`}>{t("table.dateField")}</label>
          <select
            id={`${id}-date`}
            value={binding.dateFieldId ?? ""}
            aria-describedby={`${id}-period-help`}
            onChange={(event) => {
              const dateFieldId = event.target.value || undefined;
              const { dateFieldId: _previous, ...rest } = binding;
              dispatch({
                type: "updateWidget",
                widgetId: widget.id,
                patch: tableWidgetPatch(
                  widget,
                  dateFieldId === undefined ? rest : { ...rest, dateFieldId },
                  table,
                  filters,
                  [binding.dateFieldId, dateFieldId].filter(
                    (field): field is string => field !== undefined,
                  ),
                ),
              });
            }}
          >
            <option value="">
              {reporting
                ? t("table.dateFieldDefault", { name: reporting.name })
                : t("table.dateFieldNone")}
            </option>
            {binding.dateFieldId !== undefined &&
            !dateFields?.some((field) => field.id === binding.dateFieldId) ? (
              <option value={binding.dateFieldId}>{binding.dateFieldId}</option>
            ) : null}
            {dateFields?.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="help" id={`${id}-period-help`}>
        {widget.options.period !== undefined &&
        binding.dateFieldId === undefined &&
        !reporting
          ? t("table.periodNeedsDate")
          : t("table.periodHelp")}
      </p>
      <div className="field">
        <label htmlFor={`${id}-filter`}>{t("widgetFilter")}</label>
        <textarea
          id={`${id}-filter`}
          value={formula}
          placeholder={t("formulaPlaceholder")}
          onChange={(event) => {
            setFormula(event.target.value);
            onFilterDraftChange?.(
              event.target.value === publishedFormula
                ? undefined
                : event.target.value,
            );
          }}
        />
        <button
          type="button"
          onClick={() => {
            try {
              const filter = formula.trim()
                ? parseDataFormula(formula, refs)
                : undefined;
              const { filter: _previous, ...rest } = binding;
              // Applying a filter chooses the fields it names again.
              const touched = filter
                ? tableBindingFieldIds({ values: [], groupBy: [], filter })
                : [];
              dispatch({
                type: "updateWidget",
                widgetId: widget.id,
                patch: tableWidgetPatch(
                  widget,
                  filter ? { ...rest, filter } : rest,
                  table,
                  filters,
                  touched,
                ),
              });
              onFilterDraftChange?.(undefined);
              setError(null);
            } catch (failure) {
              setError(errors(dataErrorKey(failure)));
            }
          }}
        >
          {t("applyFilter")}
        </button>
        {unapplied ? (
          <>
            <p className="help" role="status">
              {t("applyBeforeSave")}
            </p>
            <button
              type="button"
              onClick={() => {
                setFormula(publishedFormula);
                onFilterDraftChange?.(undefined);
                setError(null);
              }}
            >
              {t("discardFilter")}
            </button>
          </>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {table ? (
        <TableFilterMappings
          id={id}
          table={table}
          filters={filters}
          exclusions={binding.exclusions}
          onChange={setFilters}
        />
      ) : null}
      <FilterExclusions
        filters={filters}
        exclusions={binding.exclusions}
        onChange={(exclusions) => update({ exclusions })}
      />
      <InteractionField
        widget={{ ...widget, binding: measureQueryBinding(binding) }}
        filters={filters}
        update={(patch) => update(patch)}
      />
    </fieldset>
  );
}
