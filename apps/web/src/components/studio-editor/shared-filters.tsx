"use client";
import { useId } from "react";
import type { PublishedModelCatalog } from "@netrics/contracts";
import {
  filterMappingDimensions,
  isModelFilterMapping,
  tableRefKey,
  type DashboardDataFilter,
  type DashboardFilterExclusion,
  type DashboardFilterValue,
} from "@netrics/domain";
import { newDataId } from "@/lib/data-editing";
import type { FilterValuesFrom } from "@/lib/dashboard-data-api";
import { useT } from "@/lib/i18n/client";
import {
  tableAtVersion,
  tablePreparationId,
  type BindableTable,
} from "@/lib/studio-tables";
import { usePreparationVersions } from "@/lib/use-preparation-versions";
import { DashboardFilterInput } from "@/components/studio/shared-filters";
export function FilterExclusions({
  filters,
  exclusions,
  onChange,
}: {
  filters: DashboardDataFilter[];
  exclusions: DashboardFilterExclusion[];
  onChange: (value: DashboardFilterExclusion[]) => void;
}) {
  const t = useT("data.dashboard");
  return filters.length ? (
    <fieldset>
      <legend>{t("applicability")}</legend>
      <p className="help">{t("applicabilityHint")}</p>
      {filters.map((filter) => {
        const excluded = exclusions.find(
          (exclusion) => exclusion.filterId === filter.id,
        );
        return (
          <div className="field" key={filter.id}>
            <label className="check">
              <input
                type="checkbox"
                checked={!excluded}
                disabled={
                  filter.fixedValue !== undefined && filter.fixedValue !== null
                }
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? exclusions.filter(
                          (exclusion) => exclusion.filterId !== filter.id,
                        )
                      : [
                          ...exclusions,
                          {
                            filterId: filter.id,
                            reason: t("independentTotal"),
                          },
                        ],
                  )
                }
              />
              {filter.name}
            </label>
            {excluded ? (
              <input
                aria-label={t("exclusionReason", { name: filter.name })}
                value={excluded.reason}
                maxLength={200}
                onChange={(event) =>
                  onChange(
                    exclusions.map((exclusion) =>
                      exclusion.filterId === filter.id
                        ? { ...exclusion, reason: event.target.value }
                        : exclusion,
                    ),
                  )
                }
              />
            ) : null}
          </div>
        );
      })}
    </fieldset>
  ) : null;
}
export function SharedFilterEditor({
  workspaceId,
  valuesFrom,
  filters,
  models,
  tables = [],
  onChange,
}: {
  workspaceId?: string;
  /** Where table values are read: the versions the widgets pin (#947). */
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
  filters: DashboardDataFilter[];
  models: PublishedModelCatalog["models"];
  /** The tables the dashboard's widgets bind directly (#947). */
  tables?: readonly Pick<BindableTable, "id" | "name" | "fields">[];
  onChange: (value: DashboardDataFilter[]) => void;
}) {
  const t = useT("data.dashboard"),
    id = useId();
  function update(key: string, patch: Partial<DashboardDataFilter>) {
    onChange(
      filters.map((filter) =>
        filter.id === key ? { ...filter, ...patch } : filter,
      ),
    );
  }
  // A new filter starts on a model's first dimension, else on a bound
  // table's first field (#947).
  const firstModel = models.find((model) =>
      model.dimensions.some((dimension) => dimension.type !== "json"),
    ),
    firstTable = tables.find((table) =>
      table.fields.some((field) => field.type !== "json"),
    );
  function add() {
    const start = firstModel
      ? {
          field: firstModel.dimensions.find(
            (dimension) => dimension.type !== "json",
          )!,
          mapping: (fieldId: string) => ({
            modelId: firstModel.modelId,
            dimensionId: fieldId,
          }),
        }
      : firstTable
        ? {
            field: firstTable.fields.find((field) => field.type !== "json")!,
            mapping: (fieldId: string) => ({
              table: firstTable.id,
              fieldId,
            }),
          }
        : null;
    if (!start || start.field.type === "json") return;
    const type = start.field.type;
    onChange([
      ...filters,
      {
        id: newDataId(),
        name: start.field.name,
        type,
        mode: type === "date" || type === "timestamp" ? "range" : "values",
        mappings: [start.mapping(start.field.id)],
        defaultValue: null,
      },
    ]);
  }
  return (
    <section className="inspector-section">
      <h2>{t("sharedFilters")}</h2>
      <p className="help">{t("sharedFiltersHint")}</p>
      {filters.map((filter, index) => (
        <fieldset key={filter.id}>
          <legend>
            {filter.name || t("filterNumber", { number: index + 1 })}
          </legend>
          <div className="field">
            <label htmlFor={`${id}-${filter.id}-name`}>{t("name")}</label>
            <input
              id={`${id}-${filter.id}-name`}
              value={filter.name}
              maxLength={100}
              onChange={(event) =>
                update(filter.id, { name: event.target.value })
              }
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-${filter.id}-type`}>{t("type")}</label>
            <select
              id={`${id}-${filter.id}-type`}
              value={filter.type}
              onChange={(event) => {
                const type = event.target.value as DashboardDataFilter["type"];
                update(filter.id, {
                  type,
                  mode:
                    type === "date" || type === "timestamp"
                      ? "range"
                      : "values",
                  mappings: [],
                  defaultValue: null,
                  fixedValue: null,
                });
              }}
            >
              {(
                [
                  "string",
                  "boolean",
                  "date",
                  "timestamp",
                  "integer",
                  "decimal",
                  "number",
                ] as const
              ).map((type) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-${filter.id}-mode`}>{t("control")}</label>
            <select
              id={`${id}-${filter.id}-mode`}
              value={filter.mode}
              onChange={(event) =>
                update(filter.id, {
                  mode: event.target.value as DashboardDataFilter["mode"],
                  defaultValue: null,
                  fixedValue: null,
                })
              }
            >
              <option value="values">{t("values")}</option>
              {filter.type !== "boolean" ? (
                <option value="range">{t("range")}</option>
              ) : null}
            </select>
          </div>
          <fieldset>
            <legend>{t("mapModels")}</legend>
            {models.map((model) => (
              <div className="field" key={model.modelId}>
                <label htmlFor={`${id}-${filter.id}-${model.modelId}`}>
                  {model.modelName}
                </label>
                <select
                  id={`${id}-${filter.id}-${model.modelId}`}
                  value={filterMappingDimensions(filter, model)[0] ?? ""}
                  onChange={(event) =>
                    update(filter.id, {
                      mappings: [
                        ...filter.mappings.filter(
                          (mapping) =>
                            !isModelFilterMapping(mapping) ||
                            mapping.modelId !== model.modelId,
                        ),
                        ...(event.target.value
                          ? [
                              {
                                modelId: model.modelId,
                                dimensionId: event.target.value,
                              },
                            ]
                          : []),
                      ],
                    })
                  }
                >
                  <option value="">{t("notMapped")}</option>
                  {model.dimensions
                    .filter((dimension) => dimension.type === filter.type)
                    .map((dimension) => (
                      <option key={dimension.id} value={dimension.id}>
                        {dimension.name}
                      </option>
                    ))}
                </select>
              </div>
            ))}
          </fieldset>
          {tables.length ? (
            <fieldset>
              <legend>{t("table.mapTables")}</legend>
              {tables.map((table) => (
                <TableMappingRow
                  key={tableRefKey(table.id)}
                  id={`${id}-${filter.id}-table-${tableRefKey(table.id)}`}
                  workspaceId={workspaceId}
                  table={table}
                  version={valuesFrom?.versions?.[tableRefKey(table.id)]}
                  filter={filter}
                  onChange={(mappings) => update(filter.id, { mappings })}
                />
              ))}
            </fieldset>
          ) : null}
          <fieldset>
            <legend>{t("defaultValue")}</legend>
            <DashboardFilterInput
              workspaceId={workspaceId}
              valuesFrom={valuesFrom}
              filter={filter}
              value={filter.defaultValue}
              onChange={(defaultValue: DashboardFilterValue) =>
                update(filter.id, { defaultValue })
              }
            />
          </fieldset>
          <fieldset>
            <legend>{t("fixedScope")}</legend>
            <p className="help">{t("fixedScopeHint")}</p>
            <DashboardFilterInput
              workspaceId={workspaceId}
              valuesFrom={valuesFrom}
              filter={filter}
              value={filter.fixedValue ?? null}
              onChange={(fixedValue: DashboardFilterValue) =>
                update(filter.id, { fixedValue })
              }
            />
          </fieldset>
          <button
            type="button"
            className="danger"
            onClick={() =>
              onChange(filters.filter((item) => item.id !== filter.id))
            }
          >
            {t("removeFilter")}
          </button>
        </fieldset>
      ))}
      <button type="button" disabled={!firstModel && !firstTable} onClick={add}>
        {t("addFilter")}
      </button>
    </section>
  );
}

/**
 * A shared filter's field on one table (#947): the fields of the filter's
 * type, as the version the dashboard's widgets pin has them, and a mapped
 * field the table no longer has, so the mapping can be removed.
 */
function TableMappingRow({
  id,
  workspaceId,
  table,
  version,
  filter,
  onChange,
}: {
  id: string;
  workspaceId?: string;
  table: Pick<BindableTable, "id" | "name" | "fields">;
  version: number | undefined;
  filter: DashboardDataFilter;
  onChange: (mappings: DashboardDataFilter["mappings"]) => void;
}) {
  const t = useT("data.dashboard");
  const key = tableRefKey(table.id);
  const pinned = usePreparationVersions(
    workspaceId ?? "",
    workspaceId && version !== undefined
      ? tablePreparationId(table.id)
      : undefined,
    version,
  ).versions?.find((entry) => entry.version === version);
  const fields = tableAtVersion(table, pinned).fields.filter(
    (field) => field.type === filter.type,
  );
  const mapped = filterMappingDimensions(filter, {
    table: { ref: table.id },
  })[0];
  return (
    <div className="field">
      <label htmlFor={id}>{table.name}</label>
      <select
        id={id}
        value={mapped ?? ""}
        onChange={(event) =>
          onChange([
            ...filter.mappings.filter(
              (mapping) =>
                isModelFilterMapping(mapping) ||
                tableRefKey(mapping.table) !== key,
            ),
            ...(event.target.value
              ? [{ table: table.id, fieldId: event.target.value }]
              : []),
          ])
        }
      >
        <option value="">{t("notMapped")}</option>
        {mapped !== undefined &&
        !fields.some((field) => field.id === mapped) ? (
          <option value={mapped}>
            {t("table.missingField", { name: mapped })}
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
}
