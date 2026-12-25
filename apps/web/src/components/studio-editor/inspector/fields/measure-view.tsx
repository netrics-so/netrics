"use client";

import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { useId } from "react";

import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import {
  allowedTimeGrains,
  filterMappingDimensions,
  measureBindingGrains,
  measureFixedGrainDimensions,
  measureInteractionDimension,
  measureOptionsForBinding,
  type DashboardDataFilter,
  type MeasureQueryBinding,
  type ModelMeasureWidgetBinding,
  type TimeGrain,
} from "@netrics/domain";

import { useT } from "@/lib/i18n/client";

type CatalogModel = PublishedModelCatalog["models"][number];
type MeasureWidget = Extract<DashboardWidget, { type: "measure" }>;
export type MeasureView = MeasureWidget["options"]["view"];

/**
 * A measure widget bound to a published model. A table-bound widget
 * (#947) has fields of its own (`table-source.tsx`).
 */
export type ModelMeasureWidget = Omit<MeasureWidget, "binding"> & {
  binding: ModelMeasureWidgetBinding;
};

export function isModelMeasureWidget(
  widget: DashboardWidget,
): widget is ModelMeasureWidget {
  return widget.type === "measure" && "modelId" in widget.binding;
}

/*
 * A measure widget's view (spec "Per type", the measure rows; web UI
 * redesign, stage 5, Task 15): how a view switch keeps the grouping, the
 * measures, the time grains and "Maximum rows" (moved unchanged from
 * measure-fields.tsx), the View control, and what a click on a value sets
 * (#490).
 */

/** Rolling windows and day/week comparisons have one value per date, which
 * no filter reduces to one. An ordinary grain on a date can be fixed by the
 * widget filter, so it does not count. */
function perDateMeasure(model: CatalogModel | undefined, measureId: string) {
  return !!model?.measures.find((measure) => measure.id === measureId)
    ?.perDateDimensions?.length;
}

/** A new measure widget's "Maximum rows" (the options schema's default). */
const DEFAULT_MEASURE_LIMIT = 20;
/**
 * A line chart's "Maximum rows" when the view switches to it with the
 * default untouched: a year of days, so a daily series is not cut to its
 * last 20 points without anyone choosing that (#835).
 */
export const LINE_VIEW_LIMIT = 365;
/** The "Maximum rows" a view switch leaves; only an untouched default moves. */
export function limitForView(view: MeasureView, limit: number): number {
  if (view === "line" && limit === DEFAULT_MEASURE_LIMIT)
    return LINE_VIEW_LIMIT;
  if (view !== "line" && limit === LINE_VIEW_LIMIT)
    return DEFAULT_MEASURE_LIMIT;
  return limit;
}
/** Tables and value views group by several dimensions; charts by one. */
export const groupsBySeveral = (view: MeasureView) =>
  view === "table" || view === "value";
/**
 * The grouping a view switch leaves (#788): what the widget groups by
 * stays wherever the new view can show it. A value keeps it all (its total
 * with a line per group, #784), a table its first three, a chart its
 * first. Only a table or chart without any gets the model's first
 * dimension (a line chart's first date); a plain value stays plain.
 */
export function groupByForView(
  view: MeasureView,
  groupBy: string[],
  model: CatalogModel | undefined,
): string[] {
  if (view === "value") return groupBy;
  if (groupBy.length) return groupBy.slice(0, view === "table" ? 3 : 1);
  return (
    model?.dimensions
      .filter(
        (dimension) =>
          view !== "line" ||
          dimension.type === "date" ||
          dimension.type === "timestamp",
      )
      .slice(0, 1)
      .map((dimension) => dimension.id) ?? []
  );
}
/**
 * A binding with the time grains it can keep (#838): those of dimensions it
 * still groups by, that change their values ("day" on a date is none) and
 * that its measures allow, so adding a rolling measure resets a week or
 * month on its date instead of leaving a widget the server refuses.
 */
export function bindingWithGrains<B extends ModelMeasureWidgetBinding>(
  binding: B,
  model: CatalogModel | undefined,
): B {
  return measureBindingGrains(
    binding,
    model && {
      dimensions: model.dimensions,
      reset: measureFixedGrainDimensions(model.measures, binding.measureIds),
    },
  );
}
/**
 * A binding whose newly grouped timestamps start per day (#853). Grouped by
 * a timestamp as it is, a widget has a group per instant, which is rarely
 * what a table or chart is meant to show, so a timestamp Studio adds to the
 * grouping (ticked, chosen in a chart, or the dimension a view starts
 * with) gets "day"; "Each time" stays a choice. `previous` is what the
 * widget grouped by before: a dimension it already had keeps its grain or
 * its lack of one, as saved widgets and those made through the API do.
 *
 * Only where the widget stays one the server accepts: not on a dimension
 * the chosen measures are read per value of (`allowedTimeGrains`), and not
 * on the one a declared click-to-filter reads its value from, which cannot
 * be bucketed. A date is its own day and has no grain to start with.
 */
export function bindingWithStartingGrains<B extends ModelMeasureWidgetBinding>(
  binding: B,
  previous: readonly string[],
  model: CatalogModel | undefined,
  filters: readonly DashboardDataFilter[] = [],
): B {
  if (!model) return binding;
  const fixed = measureFixedGrainDimensions(model.measures, binding.measureIds);
  const interaction = filters.find(
    (filter) => filter.id === binding.interaction?.filterId,
  );
  const mappings = interaction
    ? filterMappingDimensions(interaction, binding)
    : [];
  const clicked = mappings.length === 1 ? mappings[0] : undefined;
  const starting = model.dimensions.filter(
    (dimension) =>
      dimension.type === "timestamp" &&
      binding.groupBy.includes(dimension.id) &&
      !previous.includes(dimension.id) &&
      !Object.hasOwn(binding.groupByGrain ?? {}, dimension.id) &&
      dimension.id !== clicked &&
      allowedTimeGrains(dimension, fixed).includes(STARTING_TIME_GRAIN),
  );
  if (!starting.length) return binding;
  return {
    ...binding,
    groupByGrain: {
      ...binding.groupByGrain,
      ...Object.fromEntries(
        starting.map((dimension) => [dimension.id, STARTING_TIME_GRAIN]),
      ),
    },
  };
}
const STARTING_TIME_GRAIN: TimeGrain = "day";
/** The measure the single-value view keeps: a chosen one with a single
 * value, else the model's first such, else the first chosen. */
export function valueViewMeasureId(
  model: CatalogModel | undefined,
  measureIds: string[],
): string {
  return (
    measureIds.find((measureId) => !perDateMeasure(model, measureId)) ??
    model?.measures.find((measure) => !perDateMeasure(model, measure.id))?.id ??
    measureIds[0]!
  );
}
/**
 * A measure widget switched to another view: the measures and grouping the
 * view can show (`groupByForView`), and the options that still name them.
 */
export function patchForView(
  widget: Pick<ModelMeasureWidget, "binding" | "options">,
  view: MeasureView,
  model: CatalogModel | undefined,
  filters: readonly DashboardDataFilter[] = [],
) {
  // A time grain stays with its dimension, like the grouping itself (#838);
  // a timestamp the view starts with is grouped per day (#853).
  const binding = bindingWithGrains(
    bindingWithStartingGrains(
      {
        ...widget.binding,
        measureIds:
          view === "table"
            ? widget.binding.measureIds
            : view === "value"
              ? [valueViewMeasureId(model, widget.binding.measureIds)]
              : widget.binding.measureIds.slice(0, 1),
        groupBy: groupByForView(view, widget.binding.groupBy, model),
      },
      widget.binding.groupBy,
      model,
      filters,
    ),
    model,
  );
  return {
    binding,
    options: measureOptionsForBinding(binding, {
      ...widget.options,
      view,
      limit: limitForView(view, widget.options.limit),
    }),
  };
}

/** The views in the control's order, each with its type's icon. */
const VIEWS = [
  { view: "value", icon: "widget-metric" },
  { view: "line", icon: "widget-line" },
  { view: "bar", icon: "widget-bar" },
  { view: "table", icon: "widget-table" },
] as const;

/**
 * View: Value, Line, Bars or Table (`SegmentedControl` with the types'
 * icons). `lineOff`: the line cannot be chosen (a table without a date or
 * timestamp field), said under the control.
 */
export function ViewField({
  view,
  lineOff = false,
  onView,
}: {
  view: MeasureView;
  lineOff?: boolean;
  onView: (view: MeasureView) => void;
}) {
  const t = useT("studio.fields.measure");
  const off = lineOff && view !== "line";
  return (
    <SegmentedControl
      label={t("view")}
      value={view}
      width="full"
      {...(off ? { description: t("lineNeedsDate") } : {})}
      options={VIEWS.map((entry) => ({
        value: entry.view,
        label: t(`views.${entry.view}`),
        icon: entry.icon,
        // Icon segments, named by their label and its tooltip: four
        // labelled segments do not fit the 304 px inspector.
        labelHidden: true,
        disabled: entry.view === "line" && off,
      }))}
      onValueChange={(next) => onView(next as MeasureView)}
    />
  );
}

/** "Nothing (not interactive)" as a Select value (never ""). */
const NONE = ":none";

/** Declares which shared filter a click on a category, point or row value
 * sets (#490). Lists only filters that apply; an invalid saved choice stays
 * visible (and is a dashboard problem) until the editor changes it. */
export function InteractionField({
  widget,
  filters,
  update,
}: {
  /** A table binding as its query reads it (`measureQueryBinding`, #947). */
  widget: Pick<ModelMeasureWidget, "title" | "options"> & {
    binding: MeasureQueryBinding;
  };
  filters: readonly DashboardDataFilter[];
  update: (patch: Pick<ModelMeasureWidgetBinding, "interaction">) => void;
}) {
  const t = useT("data.dashboard"),
    id = useId();
  const current = widget.binding.interaction?.filterId;
  const applicable = filters.filter((filter) => {
    try {
      measureInteractionDimension(
        [...filters],
        { ...widget.binding, interaction: { filterId: filter.id } },
        widget.options.view,
      );
      return true;
    } catch {
      return false;
    }
  });
  if (widget.options.view === "value" && current === undefined) return null;
  const invalid =
    current !== undefined &&
    !applicable.some((filter) => filter.id === current);
  const nameOf = (filterId: string) =>
    filters.find((filter) => filter.id === filterId)?.name ?? filterId;
  return (
    <Field
      label={t("interaction")}
      {...(invalid
        ? {
            error: t("interactionProblem", {
              name: widget.title ?? t("binding"),
              filter: nameOf(current!),
            }),
          }
        : {
            description:
              applicable.length || current !== undefined
                ? t("interactionHelp")
                : t("interactionUnavailable"),
          })}
    >
      <Select
        id={`${id}-interaction`}
        value={current ?? NONE}
        options={[
          { value: NONE, label: t("interactionNone") },
          ...(invalid ? [{ value: current!, label: nameOf(current!) }] : []),
          ...applicable.map((filter) => ({
            value: filter.id,
            label: filter.name,
          })),
        ]}
        onValueChange={(next) =>
          update({
            interaction: next === NONE ? undefined : { filterId: next },
          })
        }
      />
    </Field>
  );
}
