"use client";

import { Button } from "@netrics/ui/components/button";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { TextLink } from "@netrics/ui/components/text-link";

import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import {
  measureFixedGrainDimensions,
  measureOptionsForBinding,
  tableRefKey,
  type DashboardDataFilter,
} from "@netrics/domain";

import { ConnectorMark } from "@/components/data-area/connector-mark";
import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import {
  findTable,
  optionsForTable,
  tableBindingFor,
  type BindableTable,
} from "@/lib/studio-tables";
import type { StudioConnection } from "@/lib/studio-widgets";

import {
  GroupByField,
  LimitField,
  MeasuresField,
  type MeasureAt,
} from "./measure-query";
import {
  bindingWithGrains,
  bindingWithStartingGrains,
  InteractionField,
  type ModelMeasureWidget,
} from "./measure-view";
import { FilterExclusions } from "./filter-exclusions";
import { dimensionFields, WidgetFilterField } from "./widget-filter";

type CatalogModel = PublishedModelCatalog["models"][number];

/*
 * Where a measure widget reads from and the model-bound widget's Data tab
 * (spec "Per type", the measure rows; web UI redesign, stage 5, Task 15).
 */

/** What a measure widget's fields read (from `WidgetPanelProps`). */
export type MeasureFieldsProps = {
  models: readonly CatalogModel[];
  /** Tables the widget may bind instead (#947). */
  tables: readonly BindableTable[];
  tablesFailed: boolean;
  /** Reads the tables again after a failure. */
  onRetryTables?: () => void;
  connections?: Readonly<Record<string, StudioConnection>>;
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
  /** Where the widget's held texts sit. */
  slideId: string | null;
  filterDraft?: string;
  onFilterDraftChange: (value: string | undefined) => void;
};

/**
 * A measure widget's options when its model changes: the new model's first
 * measure in a table where it needs a grouping, else a value; no order,
 * labels or own period of the old model (#768, #784), as exclusions go.
 */
export function optionsForModel<
  O extends Extract<DashboardWidget, { type: "measure" }>["options"],
>(
  options: O,
  next: { measures: { id: string; requiredDimensions?: string[] }[] },
): O {
  const required = next.measures[0]?.requiredDimensions ?? [];
  const { period: _period, ...rest } = options;
  return {
    ...measureOptionsForBinding(
      {
        measureIds: next.measures.slice(0, 1).map((measure) => measure.id),
        groupBy: required.slice(0, 3),
      },
      rest as O,
    ),
    view: required.length && required.length <= 3 ? "table" : "value",
  };
}

/** A source's value in the picker: `model:<id>` or `table:<ref>`. */
export function sourceValue(
  binding: { modelId: string } | { table: { ref: string } },
): string {
  return "modelId" in binding
    ? `model:${binding.modelId}`
    : `table:${tableRefKey(binding.table.ref)}`;
}

/** The patch that binds a measure widget to `next` (its own grouping). */
export function modelPatch(
  options: Extract<DashboardWidget, { type: "measure" }>["options"],
  next: CatalogModel,
) {
  const required = next.measures[0]?.requiredDimensions ?? [];
  return {
    // The new model's own grouping: nothing of the old one is kept, so a
    // timestamp in it starts per day where the measure allows one (#853;
    // a required dimension allows none).
    binding: bindingWithStartingGrains(
      {
        modelId: next.modelId,
        measureIds: next.measures.slice(0, 1).map((measure) => measure.id),
        groupBy: required.slice(0, 3),
        exclusions: [],
      },
      [],
      next,
    ),
    options: optionsForModel(options, next),
  };
}

/**
 * The edit that binds a measure widget to the table `next` (#947), with
 * the shared filter mappings an exact dataset and field match proposes
 * (ADR 0032 §4): one edit, so one undo step (#1016).
 */
export function tableEdit(
  widget: Extract<DashboardWidget, { type: "measure" }>,
  next: BindableTable,
  filters: DashboardDataFilter[],
  models: readonly CatalogModel[],
): StudioAction {
  const made = tableBindingFor(next, filters, models);
  return {
    type: "updateWidget",
    widgetId: widget.id,
    patch: {
      binding: made.binding,
      // No own period, nor its window or zone (#947 review).
      options: optionsForTable(widget.options),
    },
    ...(made.filters.some((filter, index) => filter !== filters[index])
      ? { dataFilters: made.filters }
      : {}),
  };
}

/**
 * Source (`Combobox`): the published models and, next to them, the
 * tables (#947: connector data with its connection, manual tables,
 * preparation outputs), grouped "Models" and "Tables", each with its
 * mark (`ConnectorMark`: a connection's connector, else the initials of
 * its name). A table over the query row budget is listed but cannot be
 * chosen, and says why; a source that is gone is named so.
 */
export function MeasureSourceField({
  current,
  models,
  tables,
  connections = {},
  tablesFailed,
  onRetryTables,
  modelsFailed,
  onRetryModels,
  usable,
  unusableLabel,
  unusableHelp,
  notLoadedLabel,
  onModel,
  onTable,
}: {
  current: { modelId: string } | { table: { ref: string } };
  models: readonly CatalogModel[];
  tables: readonly BindableTable[];
  connections?: Readonly<Record<string, StudioConnection>>;
  tablesFailed: boolean;
  onRetryTables?: () => void;
  /**
   * Whether listing the published models failed (Task 16, a rows
   * widget's source): said in the field's line, with Try again.
   */
  modelsFailed?: string | null;
  onRetryModels?: () => void;
  /**
   * Whether a source has what the widget needs (a rows widget: a field a
   * column can show, #948 review); others are listed, disabled, as
   * `unusableLabel` says, and `unusableHelp` says why. Absent: every one.
   */
  usable?: (
    source: { modelId: string } | { table: { ref: string } },
  ) => boolean;
  unusableLabel?: (name: string) => string;
  unusableHelp?: string;
  /**
   * The trigger's words for a source that is not listed because its list
   * failed ("Not loaded"): it is not called missing then.
   */
  notLoadedLabel?: string;
  onModel: (model: CatalogModel) => void;
  onTable: (table: BindableTable) => void;
}) {
  const t = useT("studio.fields.measure");
  const data = useT("data.dashboard");
  const value = sourceValue(current);
  const unfit = (source: { modelId: string } | { table: { ref: string } }) =>
    usable !== undefined && !usable(source);
  const tableOption = (table: BindableTable): ComboboxOption => {
    const connection = table.connectionId
      ? connections[table.connectionId]
      : undefined;
    const kind = connection
      ? connection.name
      : table.kind === "manual"
        ? t("manual")
        : table.kind === "prepared"
          ? t("prepared")
          : undefined;
    const unusable = unfit({ table: { ref: table.id } });
    return {
      value: `table:${tableRefKey(table.id)}`,
      label: unusable && unusableLabel ? unusableLabel(table.name) : table.name,
      group: t("tables"),
      leading: (
        <ConnectorMark
          name={connection?.connector?.name ?? connection?.name ?? table.name}
          logo={connection?.connector?.logo ?? null}
          tile
        />
      ),
      ...(table.rowLimitExceeded
        ? { disabled: true, description: t("tooManyRows") }
        : kind
          ? { description: kind }
          : {}),
      ...(unusable ? { disabled: true } : {}),
    };
  };
  const options: ComboboxOption[] = [
    ...models.map((model) => {
      const unusable = unfit({ modelId: model.modelId });
      return {
        value: `model:${model.modelId}`,
        label:
          unusable && unusableLabel
            ? unusableLabel(model.modelName)
            : model.modelName,
        group: t("models"),
        leading: <ConnectorMark name={model.modelName} tile />,
        ...(unusable ? { disabled: true } : {}),
      };
    }),
    // Connector data, manual tables, then preparations, each by name.
    ...(["source", "manual", "prepared"] as const).flatMap((kind) =>
      tables
        .filter((table) => table.kind === kind)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(tableOption),
    ),
  ];
  const help = [
    modelsFailed ?? null,
    tablesFailed ? data("table.tablesFailed") : null,
    tables.some((table) => table.rowLimitExceeded)
      ? data("table.tooManyRowsHelp")
      : null,
    unusableHelp &&
    (tables.some((table) => unfit({ table: { ref: table.id } })) ||
      models.some((model) => unfit({ modelId: model.modelId })))
      ? unusableHelp
      : null,
  ]
    .filter(Boolean)
    .join(" ");
  const retry = [
    ...(tablesFailed && onRetryTables ? [onRetryTables] : []),
    ...(modelsFailed && onRetryModels ? [onRetryModels] : []),
  ];
  return (
    <Field
      label={t("source")}
      {...(help ? { description: help } : {})}
      {...(retry.length
        ? {
            actions: (
              <Button
                size="small"
                variant="ghost"
                onClick={() => {
                  for (const again of retry) again();
                }}
              >
                {data("retry")}
              </Button>
            ),
          }
        : {})}
    >
      <Combobox
        value={value}
        options={options}
        searchLabel={t("sourceSearch")}
        emptyLabel={t("sourceEmpty")}
        unavailableLabel={
          notLoadedLabel &&
          ("modelId" in current ? Boolean(modelsFailed) : tablesFailed)
            ? notLoadedLabel
            : "modelId" in current
              ? data("missingModel")
              : data("table.missing")
        }
        onValueChange={(next) => {
          const [kind, ...rest] = next.split(":");
          const key = rest.join(":");
          if (next === value) return;
          if (kind === "model") {
            const model = models.find((entry) => entry.modelId === key);
            if (model && !unfit({ modelId: model.modelId })) onModel(model);
            return;
          }
          const table = findTable(tables, key);
          if (
            table &&
            !table.rowLimitExceeded &&
            !unfit({ table: { ref: table.id } })
          )
            onTable(table);
        }}
      />
    </Field>
  );
}

/**
 * A model-bound measure widget's Data tab after its Type and Source: the
 * measures, the grouping with its time grains, "Maximum rows", the
 * filter, which shared filters apply, and what a click sets.
 */
export function ModelMeasureDataFields({
  widget,
  ...props
}: MeasureFieldsProps & { widget: ModelMeasureWidget }) {
  const data = useT("data.dashboard");
  const { models, filters, dispatch } = props;
  const model = models.find(
    (entry) => entry.modelId === widget.binding.modelId,
  );
  const at: MeasureAt = { widgetId: widget.id, slideId: props.slideId };
  const required = [
    ...new Set(
      model?.measures
        .filter((measure) => widget.binding.measureIds.includes(measure.id))
        .flatMap((measure) => measure.requiredDimensions ?? []) ?? [],
    ),
  ];
  // A binding that loses a measure or dimension drops the table order and
  // column labels it named (#768); a timestamp this adds to the grouping
  // starts per day (#853).
  const update = (patch: Partial<typeof widget.binding>) => {
    const binding = bindingWithGrains(
      bindingWithStartingGrains(
        { ...widget.binding, ...patch },
        widget.binding.groupBy,
        model,
        filters,
      ),
      model,
    );
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: {
        binding,
        options: measureOptionsForBinding(binding, widget.options),
      },
    });
  };
  const view = widget.options.view;
  return (
    <>
      <p className="m-0 text-[13px] leading-5 text-ink-muted">
        {data("publishedOnly")}{" "}
        <TextLink href={`/workspaces/${props.workspaceId}/data`}>
          {data("editModels")}
        </TextLink>
      </p>
      {required.length ? (
        <p className="m-0 text-[13px] leading-5 text-ink-muted">
          {data("requiresScope", {
            dimensions: required
              .map(
                (id) =>
                  model?.dimensions.find((dimension) => dimension.id === id)
                    ?.name ?? id,
              )
              .join(", "),
          })}
        </p>
      ) : null}
      <MeasuresField
        model={model}
        view={view}
        chosen={widget.binding.measureIds}
        onChange={(measureIds) => update({ measureIds })}
      />
      <GroupByField
        view={view}
        dimensions={model?.dimensions ?? []}
        groupBy={widget.binding.groupBy}
        grains={widget.binding.groupByGrain ?? {}}
        fixed={measureFixedGrainDimensions(
          model?.measures ?? [],
          widget.binding.measureIds,
        )}
        onChange={(groupBy) => update({ groupBy })}
        onGrainChange={(groupByGrain) => update({ groupByGrain })}
      />
      {/* A plain value has no rows; a split shows up to this many lines. */}
      {view !== "value" || widget.binding.groupBy.length ? (
        <LimitField
          at={at}
          value={widget.options.limit}
          onChange={(limit) =>
            dispatch({
              type: "updateWidget",
              widgetId: widget.id,
              patch: { options: { ...widget.options, limit } },
            })
          }
        />
      ) : null}
      <WidgetFilterField
        widgetId={widget.id}
        key={widget.binding.modelId}
        fields={dimensionFields(model)}
        published={widget.binding.filter}
        held={props.filterDraft}
        onHeld={props.onFilterDraftChange}
        onApply={(filter) => update({ filter })}
      />
      <FilterExclusions
        filters={filters}
        exclusions={widget.binding.exclusions}
        onChange={(exclusions) => update({ exclusions })}
      />
      <InteractionField widget={widget} filters={filters} update={update} />
    </>
  );
}
