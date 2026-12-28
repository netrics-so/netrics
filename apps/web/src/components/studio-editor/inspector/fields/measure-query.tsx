"use client";

import { Checkbox } from "@netrics/ui/components/checkbox";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { NumberField } from "@netrics/ui/components/number-field";
import { RadioGroup } from "@netrics/ui/components/radio-group";
import { Select } from "@netrics/ui/components/select";
import { Fragment } from "react";

import type { PublishedModelCatalog } from "@netrics/contracts";
import {
  allowedTimeGrains,
  TIME_GRAINS,
  type TimeGrain,
} from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import { typedStep, type EditStep } from "@/lib/studio-document";

import { heldNumber, useHeld } from "../../session/use-held";
import { groupsBySeveral, type MeasureView } from "./measure-view";

type CatalogModel = PublishedModelCatalog["models"][number];

/*
 * What a measure widget asks of its source (spec "Per type", the measure rows;
 * web UI redesign, stage 5): its measures, what it is split or grouped by with
 * a time grain per date, how many rows, and the filter on its rows. Model- and
 * table-bound widgets share them.
 */

/** Where a held text sits: the widget, its slide, the tab. */
export type MeasureAt = { widgetId: string; slideId: string | null };

/**
 * Measures (`Combobox`): several in a table, one otherwise. A measure
 * with one value per date (a rolling window) is offered in the single
 * value view only once chosen, disabled with its reason.
 */
export function MeasuresField({
  model,
  view,
  chosen,
  onChange,
}: {
  model: CatalogModel | undefined;
  view: MeasureView;
  chosen: readonly string[];
  onChange: (measureIds: string[]) => void;
}) {
  const t = useT("studio.fields.measure");
  const data = useT("data.dashboard");
  const perDate = (measure: CatalogModel["measures"][number]) =>
    view !== "value" || chosen.includes(measure.id)
      ? []
      : (model?.dimensions.filter((dimension) =>
          measure.perDateDimensions?.includes(dimension.id),
        ) ?? []);
  const options = (model?.measures ?? []).map((measure) => {
    const dates = perDate(measure);
    return {
      value: measure.id,
      label: measure.name,
      ...(dates.length
        ? {
            disabled: true,
            description: data("perDateMeasure", {
              name: measure.name,
              dimensions: dates.map((dimension) => dimension.name).join(", "),
            }),
          }
        : {}),
    };
  });
  const words = {
    options,
    searchLabel: t("measureSearch"),
    emptyLabel: t("measureEmpty"),
  };
  return (
    <Field label={t("measures")}>
      {view === "table" ? (
        <Combobox
          {...words}
          multiple
          value={chosen}
          summary={(ids) => t("measuresChosen", { count: ids.length })}
          selectShownLabel={t("selectShown")}
          clearShownLabel={t("clearShown")}
          // In the model's order, as the table's columns are.
          onValueChange={(ids) =>
            onChange(
              (model?.measures ?? [])
                .map((measure) => measure.id)
                .filter((id) => ids.includes(id)),
            )
          }
        />
      ) : (
        <Combobox
          {...words}
          value={chosen[0] ?? null}
          onValueChange={(id) => onChange([id])}
        />
      )}
    </Field>
  );
}

/** "Each time" (or a date's own day) as a Select value (never ""). */
const NO_GRAIN = "none";

/**
 * What the widget is split by (a value) or grouped by (a table or chart).
 * Every view has it (#788): a value view with a grouping is its total
 * with a line per group (#784), and without one a single value. A table
 * and a value take several (`Checkbox`es), a chart one (`RadioGroup`).
 * A chosen date or timestamp has its time grain next to it (#838): each
 * value, or one group per day, week or month, only those the chosen
 * measures accept. Grouped ids the source no longer has (a table's
 * removed field, #947) are shown ticked, so they can be removed.
 */
export function GroupByField({
  view,
  dimensions,
  groupBy,
  grains,
  fixed,
  unavailable = [],
  onChange,
  onGrainChange,
}: {
  view: MeasureView;
  dimensions: CatalogModel["dimensions"];
  unavailable?: readonly string[];
  groupBy: string[];
  grains: Record<string, TimeGrain>;
  /** The dimensions the chosen measures are read per value of. */
  fixed: ReadonlySet<string>;
  onChange: (groupBy: string[]) => void;
  onGrainChange: (grains: Record<string, TimeGrain>) => void;
}) {
  const t = useT("data.dashboard");
  const several = groupsBySeveral(view);
  const label = t(view === "value" ? "splitBy" : "groupBy");
  const offered = dimensions.filter(
    (dimension) =>
      view !== "line" ||
      dimension.type === "date" ||
      dimension.type === "timestamp",
  );
  const grain = (dimension: CatalogModel["dimensions"][number]) => {
    const temporal =
      dimension.type === "date" || dimension.type === "timestamp";
    if (!temporal || !groupBy.includes(dimension.id)) return null;
    // Only what the query accepts with the chosen measures (#838).
    const allowed = allowedTimeGrains(dimension, fixed);
    const limited = allowed.length < TIME_GRAINS.length;
    // A date is its own day: "day" and no grain are one choice.
    const value =
      dimension.type === "date" && grains[dimension.id] === "day"
        ? NO_GRAIN
        : (grains[dimension.id] ?? NO_GRAIN);
    return (
      <Field
        label={t("grain.label", { name: dimension.name })}
        {...(limited
          ? { description: t("grain.fixed", { name: dimension.name }) }
          : {})}
      >
        <Select
          value={value}
          options={[
            {
              value: NO_GRAIN,
              label: t(dimension.type === "date" ? "grain.day" : "grain.none"),
            },
            ...TIME_GRAINS.filter(
              (entry) => dimension.type !== "date" || entry !== "day",
            ).map((entry) => ({
              value: entry,
              label: t(`grain.${entry}`),
              disabled: !allowed.includes(entry),
            })),
          ]}
          onValueChange={(next) => {
            const { [dimension.id]: _previous, ...rest } = grains;
            onGrainChange(
              next === NO_GRAIN
                ? rest
                : { ...rest, [dimension.id]: next as TimeGrain },
            );
          }}
        />
      </Field>
    );
  };
  const help = view === "value" ? t("splitByHelp") : undefined;
  if (!several) {
    const chosen = offered.find((dimension) => groupBy.includes(dimension.id));
    return (
      <>
        <RadioGroup
          label={label}
          value={groupBy[0] ?? null}
          options={[
            ...offered.map((dimension) => ({
              value: dimension.id,
              label: dimension.name,
            })),
            ...unavailable.map((missing) => ({
              value: missing,
              label: t("table.missingField", { name: missing }),
              disabled: true,
            })),
          ]}
          onValueChange={(id) => onChange([id])}
        />
        {chosen ? grain(chosen) : null}
      </>
    );
  }
  return (
    <FieldGroup label={label} {...(help ? { description: help } : {})}>
      {offered.map((dimension) => (
        <Fragment key={dimension.id}>
          <Checkbox
            label={dimension.name}
            checked={groupBy.includes(dimension.id)}
            onCheckedChange={(checked) =>
              onChange(
                checked
                  ? [...groupBy, dimension.id]
                  : groupBy.filter((id) => id !== dimension.id),
              )
            }
          />
          {grain(dimension)}
        </Fragment>
      ))}
      {unavailable.map((missing) => (
        <Checkbox
          key={missing}
          label={t("table.missingField", { name: missing })}
          checked={groupBy.includes(missing)}
          onCheckedChange={() =>
            onChange(groupBy.filter((entry) => entry !== missing))
          }
        />
      ))}
    </FieldGroup>
  );
}

/**
 * Whether a measure widget shows "Maximum rows": a plain value has no
 * rows; a split value, a table and a chart do.
 */
export function limitShown(widget: unknown): boolean {
  const measure = widget as {
    type?: string;
    options?: { view?: string };
    binding?: { groupBy?: readonly string[] };
  };
  return (
    measure.type === "measure" &&
    (measure.options?.view !== "value" ||
      (measure.binding?.groupBy?.length ?? 0) > 0)
  );
}

/**
 * "Maximum rows" (`NumberField`, 1 to 1,000): a text it does not take is
 * held as unfinished (Save refuses), and survives a reselection.
 */
export function LimitField({
  at,
  value,
  onChange,
}: {
  at: MeasureAt;
  value: number;
  /** `step` "typing" for typed digits; none for a step (+, −, arrows). */
  onChange: (limit: number, step: EditStep | undefined) => void;
}) {
  const t = useT("studio.fields.measure");
  const data = useT("data.dashboard");
  const id = `measure-limit-${at.widgetId}`;
  const number = useHeld({
    key: `field:${at.widgetId}:limit`,
    value,
    at: {
      ...at,
      tab: "data",
      fieldId: id,
      label: data("limit"),
      live: limitShown,
    },
    parse: heldNumber(),
  });
  return (
    <Field label={data("limit")}>
      <NumberField
        id={id}
        value={value}
        min={1}
        max={1000}
        step={1}
        text={number.text}
        onTextChange={number.onTextChange}
        onValueChange={(next, how) => {
          if (next !== null) onChange(next, typedStep(how));
        }}
        labels={{ increment: t("increase"), decrement: t("decrease") }}
      />
    </Field>
  );
}
