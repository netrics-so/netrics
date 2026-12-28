"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { Input } from "@netrics/ui/components/input";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select } from "@netrics/ui/components/select";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { PublishedModelCatalog } from "@netrics/contracts";
import {
  filterMappingDimensions,
  isModelFilterMapping,
  tableRefKey,
  type DashboardDataFilter,
  type DashboardFilterMapping,
} from "@netrics/domain";

import { FilterValueInput } from "@/components/filters/filter-value-input";
import { pinnedTableVersions } from "@/lib/dashboard-data-api";
import { newDataId } from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";
import { filterValueStep, type EditStep } from "@/lib/studio-document";
import {
  tableAtVersion,
  tablePreparationId,
  type BindableTable,
} from "@/lib/studio-tables";
import { boundTableRefs } from "@/lib/use-bindable-tables";
import {
  usePreparationVersions,
  type PreparationVersion,
} from "@/lib/use-preparation-versions";

import { useStudio } from "../context/studio-context";
import { useHeld } from "../session/use-held";

/*
 * The slide inspector's Filters tab (spec "The slide inspector", "Filters
 * tab"; web UI redesign, stage 5): the dashboard's shared
 * filters, one InspectorSection per filter titled with its label: Type,
 * Label, how values are chosen, then per source the field it maps to
 * ("Field in Sales", "Not used" allowed: each model the Studio offers,
 * each table the widgets read), a mapping to a source no widget reads
 * any more (or a model no longer offered) listed with Remove, the
 * default selection and the fixed scope, and "Remove filter" (no
 * question: the notice offers Undo). "Add filter" at the end.
 *
 * Tables are read at the versions the draft's widgets pin (#947): each
 * pinned preparation's history is read once per preparation and version,
 * however many filters and outputs show it (#1016).
 */

const TYPES = [
  "string",
  "boolean",
  "date",
  "timestamp",
  "integer",
  "decimal",
  "number",
] as const;

type Table = Pick<BindableTable, "id" | "name" | "fields">;
type Model = PublishedModelCatalog["models"][number];

/** The registry's key for a shared filter's emptied Label. */
export const filterLabelKey = (filterId: string) =>
  `field:filter:${filterId}:label`;

/** A pinned preparation version's key: "<preparation>@<version>". */
const pinKey = (preparationId: string, version: number) =>
  `${preparationId}@${version}`;

export function FiltersTab({
  removed,
}: {
  /** The removal notice (`useRemovalNotice`, held by the region). */
  removed(input: { text: string }): void;
}) {
  const t = useT("studio.filtersTab");
  const { workspaceId, locale } = useStudio();
  const { draft, catalog, documentTables, dispatch, setFilterValues } =
    useStudio();
  const filters = useMemo(
    () => draft.settings.dataFilters ?? [],
    [draft.settings.dataFilters],
  );
  const versions = useMemo(
    () => pinnedTableVersions(draft.slides),
    [draft.slides],
  );
  // The sources a filter maps to: the models the Studio offers (the
  // picker's, the draft's own kept), and the tables the widgets read. A
  // table only a mapping names any more is an orphaned mapping.
  // By name, so the fields keep their order whatever order the lists
  // were read in.
  const models = useMemo(
    () =>
      [...catalog.models].sort((a, b) =>
        a.modelName.localeCompare(b.modelName, locale),
      ),
    [catalog.models, locale],
  );
  const bound = useMemo(() => boundTableRefs(draft.slides), [draft.slides]);
  const tables = useMemo(
    () =>
      documentTables
        .filter((table) => bound.has(tableRefKey(table.id)))
        .sort((a, b) => a.name.localeCompare(b.name, locale)),
    [documentTables, bound, locale],
  );

  const addButton = useRef<HTMLButtonElement>(null);

  // One history read per pinned preparation and version (#1016).
  const pins = useMemo(() => {
    const seen = new Map<string, { preparationId: string; version: number }>();
    for (const table of tables) {
      const preparationId = tablePreparationId(table.id);
      const version = versions[tableRefKey(table.id)];
      if (preparationId && version !== undefined)
        seen.set(pinKey(preparationId, version), { preparationId, version });
    }
    return [...seen.entries()];
  }, [tables, versions]);
  const [pinned, setPinned] = useState<
    Record<string, PreparationVersion | undefined>
  >({});
  const onPinned = useCallback(
    (key: string, entry: PreparationVersion | undefined) =>
      setPinned((before) =>
        before[key] === entry ? before : { ...before, [key]: entry },
      ),
    [],
  );
  const atPin = (table: Table): Table => {
    const preparationId = tablePreparationId(table.id);
    const version = versions[tableRefKey(table.id)];
    return preparationId && version !== undefined
      ? tableAtVersion(table, pinned[pinKey(preparationId, version)])
      : table;
  };

  // A change of the filters resets the bar's preview values (#56). Each
  // change is an undo step of its own (a removal's notice takes back
  // exactly the removal); only typing joins (#1466).
  const save = (dataFilters: DashboardDataFilter[], step?: EditStep) => {
    setFilterValues({});
    dispatch({
      type: "updateSettings",
      patch: { dataFilters },
      ...(step ? { step } : {}),
    });
  };
  const update = (
    id: string,
    patch: Partial<DashboardDataFilter>,
    step?: EditStep,
  ) =>
    save(
      filters.map((filter) =>
        filter.id === id ? { ...filter, ...patch } : filter,
      ),
      step,
    );

  // A new filter starts on a model's first dimension, else on a bound
  // table's first field (#947).
  const firstModel = models.find((model) =>
    model.dimensions.some((dimension) => dimension.type !== "json"),
  );
  const firstTable = tables.find((table) =>
    table.fields.some((field) => field.type !== "json"),
  );
  const add = () => {
    const start = firstModel
      ? {
          field: firstModel.dimensions.find(
            (dimension) => dimension.type !== "json",
          )!,
          mapping: (fieldId: string): DashboardFilterMapping => ({
            modelId: firstModel.modelId,
            dimensionId: fieldId,
          }),
        }
      : firstTable
        ? {
            field: firstTable.fields.find((field) => field.type !== "json")!,
            mapping: (fieldId: string): DashboardFilterMapping => ({
              table: firstTable.id,
              fieldId,
            }),
          }
        : null;
    if (!start || start.field.type === "json") return;
    const type = start.field.type;
    save([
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
  };

  return (
    <>
      {pins.map(([key, pin]) => (
        <PinnedVersion
          key={key}
          workspaceId={workspaceId}
          preparationId={pin.preparationId}
          version={pin.version}
          id={key}
          onPinned={onPinned}
        />
      ))}
      <InlineMessage tone="muted">{t("hint")}</InlineMessage>
      {filters.length === 0 ? (
        <p className="m-0 text-sm text-ink-muted">{t("none")}</p>
      ) : null}
      {filters.map((filter, index) => (
        <FilterSection
          key={filter.id}
          filter={filter}
          index={index}
          models={models}
          tables={tables.map(atPin)}
          allTables={documentTables}
          workspaceId={workspaceId}
          valuesFrom={{ versions }}
          onChange={(patch, step) => update(filter.id, patch, step)}
          removed={removed}
          onRemove={() => {
            save(filters.filter((item) => item.id !== filter.id));
            removed({ text: t("removed") });
            // The pressed button went with its section.
            addButton.current?.focus();
          }}
        />
      ))}
      <div>
        <Button
          ref={addButton}
          variant="secondary"
          icon="plus"
          disabled={!firstModel && !firstTable}
          disabledReason={t("addFilterNeedsSource")}
          onClick={add}
        >
          {t("addFilter")}
        </Button>
      </div>
    </>
  );
}

/** Reads one pinned preparation version and reports it (renders nothing). */
function PinnedVersion({
  workspaceId,
  id,
  preparationId,
  version,
  onPinned,
}: {
  workspaceId: string;
  /** Its key, as `onPinned` hears it. */
  id: string;
  preparationId: string;
  version: number;
  onPinned(id: string, entry: PreparationVersion | undefined): void;
}) {
  const entry = usePreparationVersions(
    workspaceId,
    preparationId,
    version,
  ).versions?.find((candidate) => candidate.version === version);
  useEffect(() => onPinned(id, entry), [onPinned, id, entry]);
  return null;
}

function FilterSection({
  filter,
  index,
  models,
  tables,
  allTables,
  workspaceId,
  valuesFrom,
  onChange,
  onRemove,
  removed,
}: {
  filter: DashboardDataFilter;
  index: number;
  /** The models the Studio offers. */
  models: readonly Model[];
  /** The tables the widgets read, at their pinned versions. */
  tables: readonly Table[];
  allTables: readonly Table[];
  workspaceId: string;
  valuesFrom: { versions: Readonly<Record<string, number>> };
  /** `step` "typing": typed (the label, a range's typed end). */
  onChange(patch: Partial<DashboardDataFilter>, step?: EditStep): void;
  onRemove(): void;
  /** The removal notice: an orphaned mapping's Remove offers Undo. */
  removed(input: { text: string }): void;
}) {
  const t = useT("studio.filtersTab");
  const data = useT("data.dashboard");
  const title = filter.name || t("untitled", { number: index + 1 });
  // An emptied Label is held, as the Dashboard tab's Name: the contract
  // needs a name, so the draft keeps the last one and Save waits.
  const labelId = `inspector-filter-${filter.id}-label`;
  const label = useHeld({
    key: filterLabelKey(filter.id),
    value: filter.name,
    at: {
      widgetId: null,
      slideId: null,
      tab: "filters",
      fieldId: labelId,
      label: `${t("label")} (${title})`,
    },
    parse: (text) =>
      text.trim() === ""
        ? { ok: false, issue: null }
        : { ok: true, value: text },
  });
  // After an orphaned mapping's Remove: the next one's, else the Label.
  const orphanButtons = useRef(new Map<string, HTMLButtonElement>());
  const read = new Set(models.map((model) => model.modelId));
  const readTables = new Set(tables.map((table) => tableRefKey(table.id)));
  const orphans = filter.mappings.filter((mapping) =>
    isModelFilterMapping(mapping)
      ? !read.has(mapping.modelId)
      : !readTables.has(tableRefKey(mapping.table)),
  );
  const orphanText = (mapping: DashboardFilterMapping) => {
    if (isModelFilterMapping(mapping)) {
      const model = models.find((m) => m.modelId === mapping.modelId);
      return {
        source: model?.modelName ?? t("unknownSource"),
        field:
          model?.dimensions.find((d) => d.id === mapping.dimensionId)?.name ??
          mapping.dimensionId,
      };
    }
    const key = tableRefKey(mapping.table);
    const table = allTables.find((entry) => tableRefKey(entry.id) === key);
    return {
      source:
        table && table.name !== table.id ? table.name : t("unknownSource"),
      field:
        table?.fields.find((field) => field.id === mapping.fieldId)?.name ??
        mapping.fieldId,
    };
  };
  const withoutSource = (keep: (mapping: DashboardFilterMapping) => boolean) =>
    filter.mappings.filter(keep);

  return (
    <InspectorSection title={title}>
      <Field label={t("type")}>
        <Select
          value={filter.type}
          options={TYPES.map((type) => ({
            value: type,
            label: data(`types.${type}`),
          }))}
          onValueChange={(value) => {
            const type = value as DashboardDataFilter["type"];
            onChange({
              type,
              mode:
                type === "date" || type === "timestamp" ? "range" : "values",
              mappings: [],
              defaultValue: null,
              fixedValue: null,
            });
          }}
        />
      </Field>
      <Field
        label={t("label")}
        {...(label.held ? { error: t("labelMissing") } : {})}
      >
        <Input
          id={labelId}
          value={label.text}
          maxLength={100}
          required
          onChange={(event) => {
            const text = event.target.value;
            const read = label.onTextChange(text);
            if (read.ok) onChange({ name: read.value }, "typing");
          }}
        />
      </Field>
      <SegmentedControl
        label={t("control")}
        value={filter.mode}
        {...(filter.type === "boolean"
          ? { description: t("rangeBoolean") }
          : {})}
        options={[
          { value: "values", label: t("values") },
          {
            value: "range",
            label: t("range"),
            disabled: filter.type === "boolean",
          },
        ]}
        onValueChange={(mode) =>
          onChange({
            mode: mode as DashboardDataFilter["mode"],
            defaultValue: null,
            fixedValue: null,
          })
        }
      />
      {models.length === 0 && tables.length === 0 ? (
        <InlineMessage tone="muted">{t("noSources")}</InlineMessage>
      ) : null}
      {/* Models and tables in a group each, as a model and a table may
          share a name ("Services"): the group says which kind it is. */}
      {models.length > 0 ? (
        <FieldGroup label={t("models")}>
          <div className="flex min-w-0 flex-col gap-4">
            {models.map((model) => {
              const mapped = filterMappingDimensions(filter, model)[0] ?? "";
              return (
                <Field key={model.modelId} label={model.modelName}>
                  <Select
                    value={mapped}
                    options={[
                      { value: "", label: t("notUsed") },
                      ...model.dimensions
                        .filter((dimension) => dimension.type === filter.type)
                        .map((dimension) => ({
                          value: dimension.id,
                          label: dimension.name,
                        })),
                    ]}
                    onValueChange={(value) =>
                      onChange({
                        mappings: [
                          ...withoutSource(
                            (mapping) =>
                              !isModelFilterMapping(mapping) ||
                              mapping.modelId !== model.modelId,
                          ),
                          ...(value
                            ? [{ modelId: model.modelId, dimensionId: value }]
                            : []),
                        ],
                      })
                    }
                  />
                </Field>
              );
            })}
          </div>
        </FieldGroup>
      ) : null}
      {tables.length > 0 ? (
        <FieldGroup label={t("tables")}>
          <div className="flex min-w-0 flex-col gap-4">
            {tables.map((table) => {
              const key = tableRefKey(table.id);
              const fields = table.fields.filter(
                (field) => field.type === filter.type,
              );
              const mapped =
                filterMappingDimensions(filter, {
                  table: { ref: table.id },
                })[0] ?? "";
              return (
                <Field key={key} label={table.name}>
                  <Select
                    value={mapped}
                    options={[
                      { value: "", label: t("notUsed") },
                      // A mapped field the table no longer has, so it can go.
                      ...(mapped !== "" &&
                      !fields.some((field) => field.id === mapped)
                        ? [
                            {
                              value: mapped,
                              label: t("missingField", { name: mapped }),
                            },
                          ]
                        : []),
                      ...fields.map((field) => ({
                        value: field.id,
                        label: field.name,
                      })),
                    ]}
                    onValueChange={(value) =>
                      onChange({
                        mappings: [
                          ...withoutSource(
                            (mapping) =>
                              isModelFilterMapping(mapping) ||
                              tableRefKey(mapping.table) !== key,
                          ),
                          ...(value
                            ? [{ table: table.id, fieldId: value }]
                            : []),
                        ],
                      })
                    }
                  />
                </Field>
              );
            })}
          </div>
        </FieldGroup>
      ) : null}
      {orphans.map((mapping, at) => {
        const { source, field } = orphanText(mapping);
        const key = JSON.stringify(mapping);
        return (
          <div key={key} className="flex min-w-0 items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-[560] break-words text-ink">
                {t("orphaned", { source, field })}
              </span>
              <InlineMessage tone="muted">
                {t("orphanedHint", { source })}
              </InlineMessage>
            </div>
            <Button
              ref={(element) => {
                if (element) orphanButtons.current.set(key, element);
                else orphanButtons.current.delete(key);
              }}
              variant="ghost"
              size="small"
              aria-label={t("orphanedRemove", { source })}
              onClick={() => {
                onChange({
                  mappings: filter.mappings.filter(
                    (entry) => entry !== mapping,
                  ),
                });
                removed({ text: t("orphanedRemoved", { source }) });
                // The pressed button goes with its row.
                const next = orphans[at + 1] ?? orphans[at - 1];
                const target = next
                  ? orphanButtons.current.get(JSON.stringify(next))
                  : document.getElementById(labelId);
                target?.focus();
              }}
            >
              {t("remove")}
            </Button>
          </div>
        );
      })}
      <FilterValueInput
        workspaceId={workspaceId}
        filter={filter}
        label={t("defaultValue")}
        description={t("defaultValueHint")}
        valuesFrom={valuesFrom}
        value={filter.defaultValue}
        onChange={(value) =>
          onChange({ defaultValue: value ?? null }, filterValueStep(filter))
        }
      />
      <FilterValueInput
        workspaceId={workspaceId}
        filter={filter}
        label={t("fixedScope")}
        description={t("fixedScopeHint")}
        valuesFrom={valuesFrom}
        value={filter.fixedValue ?? null}
        onChange={(value) =>
          onChange({ fixedValue: value ?? null }, filterValueStep(filter))
        }
      />
      <div>
        <Button variant="ghost" tone="danger" icon="trash" onClick={onRemove}>
          {t("removeFilter")}
        </Button>
      </div>
    </InspectorSection>
  );
}
