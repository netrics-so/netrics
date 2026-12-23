"use client";
import { useId, useState } from "react";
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
  effectiveFormat,
  fieldFits,
} from "@netrics/domain";
import { ConnectorIcon } from "@/components/sources/connector-icon";
import {
  pinStatus,
  usePreparationVersions,
  type PreparationVersion,
} from "@/lib/use-preparation-versions";
import { dataErrorKey } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";
import type { StudioAction } from "@/lib/studio-document";
import type { StudioConnection } from "@/lib/studio-widgets";
import {
  defaultTableOp,
  findTable,
  optionsForTable,
  optionsWithoutValue,
  tableAtVersion,
  tableBindingFor,
  tableFormulaRefs,
  tableGroupByForView,
  tableOffersLine,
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
  InteractionField,
  limitForView,
  optionsForModel,
  bindingWithStartingGrains,
} from "./measure-fields";
import { FilterExclusions } from "./shared-filters";
import { MeasureFormatFields } from "./measure-format-fields";
import { formatChoice } from "@/components/data/format-editor";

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
  usable,
  unusableLabel,
  unusableHelp,
  onModel,
  onTable,
}: {
  id: string;
  current: { modelId: string } | { table: { ref: string } };
  /**
   * Whether a source has what the widget needs (a rows widget: a field a
   * column can show, #948 review); others are listed, disabled, with
   * `unusableLabel` and `unusableHelp`. Absent: every source.
   */
  usable?: (
    source: { modelId: string } | { table: { ref: string } },
  ) => boolean;
  unusableLabel?: (name: string) => string;
  unusableHelp?: string;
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
  const unusableTable = (table: BindableTable) =>
    usable !== undefined && !usable({ table: { ref: table.id } });
  const unusableModel = (model: CatalogModel) =>
    usable !== undefined && !usable({ modelId: model.modelId });
  const option = (table: BindableTable) => {
    const connection = table.connectionId
      ? connections[table.connectionId]?.name
      : undefined;
    const name = connection ? `${table.name} · ${connection}` : table.name;
    const unfit = unusableTable(table);
    return (
      <option
        key={table.id}
        value={`table:${tableRefKey(table.id)}`}
        disabled={table.rowLimitExceeded === true || unfit}
      >
        {table.rowLimitExceeded
          ? t("table.tooManyRows", { name })
          : unfit && unusableLabel
            ? unusableLabel(name)
            : name}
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
            if (model && !unusableModel(model)) onModel(model);
            return;
          }
          const table = findTable(tables, key);
          if (table && !table.rowLimitExceeded && !unusableTable(table))
            onTable(table);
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
            {models.map((model) => {
              const unfit = unusableModel(model);
              return (
                <option
                  key={model.modelId}
                  value={`model:${model.modelId}`}
                  disabled={unfit}
                >
                  {unfit && unusableLabel
                    ? unusableLabel(model.modelName)
                    : model.modelName}
                </option>
              );
            })}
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
      {unusableHelp &&
      (tables.some(unusableTable) || models.some(unusableModel)) ? (
        <p className="help">{unusableHelp}</p>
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
 * Only versions whose outputs include this output are offered; a saved
 * pin to one without it stays listed, marked, so it can be repaired.
 */
export function TableVersionField({
  id,
  latest,
  output,
  pinned,
  versions,
  failed = false,
  hasMore = false,
  onLoadMore,
  onChange,
}: {
  id: string;
  /**
   * The version the output is listed at, the latest published; absent
   * when the latest version no longer has the output.
   */
  latest: number | undefined;
  /** The output node the widget reads (`prepared:<id>:<output>`). */
  output: string;
  pinned: number | undefined;
  /** Published versions, newest first; null while loading. */
  versions:
    | readonly {
        version: number;
        createdAt: string;
        outputs?: Record<string, unknown>;
      }[]
    | null;
  failed?: boolean;
  /** Whether older versions can be loaded (`nextBeforeVersion`). */
  hasMore?: boolean;
  onLoadMore?: () => void;
  onChange: (version: number | undefined) => void;
}) {
  const t = useT("data.dashboard"),
    locale = useLocale(),
    zone = useViewerTimeZone();
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: zone,
  });
  const hasOutput = (entry: { outputs?: Record<string, unknown> }) =>
    !entry.outputs || Object.hasOwn(entry.outputs, output);
  const offered = (versions ?? []).filter(hasOutput);
  const saved =
    pinned === undefined
      ? undefined
      : (versions?.find((entry) => entry.version === pinned) ?? null);
  // A saved pin whose version lacks the output, or is not published.
  const invalid =
    pinned !== undefined &&
    ((saved !== null && saved !== undefined && !hasOutput(saved)) ||
      (saved === null && versions !== null && !hasMore && !failed));
  const listed: { version: number; createdAt: string; invalid?: boolean }[] = [
    ...offered,
  ];
  if (pinned !== undefined && !offered.some((v) => v.version === pinned))
    listed.push({
      version: pinned,
      createdAt: saved?.createdAt ?? "",
      invalid,
    });
  listed.sort((a, b) => b.version - a.version);
  return (
    <div className="field">
      <label htmlFor={`${id}-version`}>{t("table.version")}</label>
      <select
        id={`${id}-version`}
        value={pinned === undefined ? "" : String(pinned)}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-version-help`}
        onChange={(event) =>
          onChange(event.target.value ? Number(event.target.value) : undefined)
        }
      >
        <option value="" disabled={latest === undefined}>
          {latest === undefined
            ? t("table.followLatestUnavailable")
            : t("table.followLatest", { version: latest })}
        </option>
        {listed.map((entry) => (
          <option key={entry.version} value={String(entry.version)}>
            {entry.invalid
              ? t("table.pinnedInvalid", { version: entry.version })
              : entry.createdAt
                ? t("table.pinnedAt", {
                    version: entry.version,
                    date: date.format(new Date(entry.createdAt)),
                  })
                : t("table.pinned", { version: entry.version })}
          </option>
        ))}
      </select>
      {hasMore && onLoadMore ? (
        <button type="button" onClick={onLoadMore}>
          {t("table.olderVersions")}
        </button>
      ) : null}
      <p className="help" id={`${id}-version-help`}>
        {failed ? t("table.versionsFailed") : t("table.versionHelp")}
      </p>
    </div>
  );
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
              {mapped &&
              "fieldId" in mapped &&
              !fields.some((field) => field.id === mapped.fieldId) ? (
                <option value={mapped.fieldId}>
                  {t("table.missingField", { name: mapped.fieldId })}
                </option>
              ) : null}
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
  const t = useT("data.dashboard"),
    formats = useT("data");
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
              const chosen = table?.fields.find(
                (entry) => entry.id === fieldId,
              );
              // A newly chosen field starts with its suggested aggregation
              // (#959): the average of a percentage, the sum of money.
              // By its effective format: its own, or a "percent" unit.
              const formatted =
                chosen !== undefined &&
                effectiveFormat({ field: chosen.format, unit: chosen.unit }) !==
                  null;
              const op =
                !formatted && tableValueOps(chosen?.type).includes(value.op)
                  ? value.op
                  : defaultTableOp(chosen);
              onChange(
                fieldId === undefined
                  ? { op: "count" }
                  : ({ op, fieldId } as TableMeasureValue),
              );
            }}
          >
            <option value="">{t("table.rows")}</option>
            {value.fieldId !== undefined && !field ? (
              <option value={value.fieldId}>
                {t("table.missingField", { name: value.fieldId })}
              </option>
            ) : null}
            {/* Numbers first (#959); other fields, JSON too, offer counts
                only (`tableValueOps`). */}
            {table ? (
              <>
                <optgroup label={t("table.numberFields")}>
                  {table.fields
                    .filter((entry) => fieldFits("value", entry))
                    .map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.format
                          ? t("table.fieldWithFormat", {
                              name: entry.name,
                              format: formats(
                                `fieldFormat.kinds.${formatChoice(entry.format) || "number"}`,
                              ),
                            })
                          : entry.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label={t("table.otherFields")}>
                  {table.fields
                    .filter((entry) => !fieldFits("value", entry))
                    .map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                </optgroup>
              </>
            ) : null}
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
  versions?: PreparationVersion[];
}) {
  const t = useT("data.dashboard"),
    errors = useT("data.errors"),
    locale = useLocale(),
    id = useId();
  const {
    binding,
    listed,
    preparationId,
    output,
    loaded,
    versions,
    pin,
    table,
    unresolved,
    model,
    update,
    setFilters,
    pickTable,
  } = useTablePick({
    widget,
    models,
    tables,
    filters,
    dispatch,
    workspaceId,
    ...(givenVersions ? { versions: givenVersions } : {}),
  });
  // Only fields it can query: a JSON field is no dimension (#947 review).
  const refs = tableFormulaRefs(table?.fields ?? []);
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
          pickTable(next);
        }}
      />
      {table ? (
        <TableSourceSummary table={table} connections={connections} />
      ) : null}
      {preparationId !== undefined ? (
        <TableVersionField
          id={id}
          latest={listed?.schemaVersion}
          output={output}
          pinned={binding.table.version}
          versions={versions}
          failed={loaded.failed}
          hasMore={!givenVersions && loaded.hasMore}
          onLoadMore={loaded.loadMore}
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
      {unresolved ? (
        // The pinned version's fields are not known (yet): nothing that
        // depends on them is offered (#947 review).
        pin === "loading" ? (
          <p className="help" role="status">
            {t("table.pinLoading", { version: binding.table.version! })}
          </p>
        ) : (
          <div className="field">
            <p className="error" role="alert">
              {t("table.pinFailed", { version: binding.table.version! })}
            </p>
            <button type="button" onClick={loaded.retry}>
              {t("retry")}
            </button>
          </div>
        )
      ) : null}
      {unresolved ? null : (
        <>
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
                    // A line keeps a date it groups by, else takes one.
                    groupBy: table
                      ? tableGroupByForView(next, binding.groupBy, table)
                      : [],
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
                <option
                  key={option}
                  value={option}
                  // A line needs a date or timestamp field.
                  disabled={
                    option === "line" &&
                    option !== view &&
                    !(table && tableOffersLine(table))
                  }
                >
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
                    // The field chosen; one no longer read drops its type
                    // anyway, one still read elsewhere keeps it.
                    next.fieldId === undefined ? [] : [next.fieldId],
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
            // A grouped field the table no longer has stays, to be removed.
            unavailable={binding.groupBy.filter(
              (field) =>
                !model?.dimensions.some((dimension) => dimension.id === field),
            )}
            groupBy={binding.groupBy}
            grains={binding.groupByGrain ?? {}}
            fixed={new Set()}
            onChange={(groupBy) =>
              // Only the fields newly grouped are chosen again.
              update(
                { groupBy },
                groupBy.filter((field) => !binding.groupBy.includes(field)),
              )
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
                  // Without a period its date is no longer read: its saved
                  // type goes with it (#947 review).
                  update(
                    {},
                    [],
                    event.target.value
                      ? {
                          ...rest,
                          period: event.target
                            .value as (typeof PERIODS)[number],
                        }
                      : rest,
                  );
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
                      dateFieldId === undefined
                        ? rest
                        : { ...rest, dateFieldId },
                      table,
                      filters,
                      dateFieldId === undefined ? [] : [dateFieldId],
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
                !dateFields?.some(
                  (field) => field.id === binding.dateFieldId,
                ) ? (
                  <option value={binding.dateFieldId}>
                    {binding.dateFieldId}
                  </option>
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
          <MeasureFormatFields
            widgetId={widget.id}
            options={widget.options}
            measures={model?.measures ?? []}
            dispatch={dispatch}
          />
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
        </>
      )}
    </fieldset>
  );
}

/** What `useTablePick` reads: the table measure widget's props. */
export interface TablePickInput {
  widget: TableMeasureWidget;
  models: readonly CatalogModel[];
  tables: readonly BindableTable[];
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
  /** Published versions, for tests; otherwise loaded. */
  versions?: PreparationVersion[];
}

/**
 * A table-bound measure widget's table (#947, ADR 0032): the table it
 * reads at its pinned version (whose fields may differ from the latest
 * output's), edits that keep or drop the saved field types, the shared
 * filters, and choosing another table with the filter mappings proposed
 * for it.
 */
export function useTablePick({
  widget,
  models,
  tables,
  filters,
  dispatch,
  workspaceId,
  versions: givenVersions,
}: TablePickInput) {
  const binding = widget.binding;
  const listed = findTable(tables, binding.table.ref);
  // From the saved ref: a pinned output a later version removed is listed
  // nowhere, but its pinned version still has it (#947 review).
  const preparationId = tablePreparationId(binding.table.ref);
  const output = binding.table.ref.split(":").slice(2).join(":");
  const loaded = usePreparationVersions(
    workspaceId,
    givenVersions ? undefined : preparationId,
    binding.table.version,
  );
  const versions = givenVersions ?? loaded.versions;
  const pin = givenVersions
    ? pinStatus({
        pinned: binding.table.version,
        versions: givenVersions,
        next: null,
        failed: false,
      })
    : loaded.pin;
  // A pinned version reads that version's output, whose fields may differ
  // from the latest one's (#947 review): values, grouping, the filter and
  // the mappings offer those. Until they are known nothing falls back to
  // the latest output's fields.
  const pinned =
    binding.table.version === undefined
      ? undefined
      : versions?.find((entry) => entry.version === binding.table.version);
  const base: BindableTable | undefined =
    listed ??
    (preparationId !== undefined && pinned
      ? {
          id: binding.table.ref,
          name: output,
          kind: "prepared",
          fields: [],
          generationId: null,
          rowCount: null,
          schemaVersion: pinned.version,
          aggregated: false,
          expiresAt: null,
          connectionId: null,
        }
      : undefined);
  const table =
    pin === "none"
      ? listed
      : pin === "ready" && base
        ? tableAtVersion(base, pinned)
        : undefined;
  const unresolved = pin === "loading" || pin === "failed";
  const model = table ? tableCatalogModel(table, binding) : undefined;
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
  /** Binds the widget to `next`, with the mappings proposed for it. */
  const pickTable = (next: BindableTable) => {
    const made = tableBindingFor(next, filters, models);
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: {
        binding: made.binding,
        options: optionsForTable(widget.options),
      },
    });
    if (made.filters.some((filter, index) => filter !== filters[index]))
      setFilters(made.filters);
  };
  return {
    binding,
    listed,
    preparationId,
    output,
    loaded,
    versions,
    pin,
    pinned,
    table,
    unresolved,
    model,
    update,
    setFilters,
    pickTable,
  };
}
