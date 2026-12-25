"use client";
import { tableRefKey, type DashboardDataFilter } from "@netrics/domain";
import type { PublishedModelCatalog } from "@netrics/contracts";
import { ConnectorMark } from "@/components/data-area/connector-mark";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";
import type { StudioConnection } from "@/lib/studio-widgets";
import { findTable, type BindableTable } from "@/lib/studio-tables";

// The rows widget's old source parts (web UI redesign, stage 5, Task 15):
// moved unchanged from table-measure-fields.tsx when the measure fields
// were rebuilt (the connector's tile is ConnectorMark now), for
// rows-fields.tsx inside its legacy wrapper until Task 16 rebuilds it and
// deletes this file.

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
          <ConnectorMark
            name={connection.connector?.name ?? connection.name}
            logo={connection.connector?.logo ?? null}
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
