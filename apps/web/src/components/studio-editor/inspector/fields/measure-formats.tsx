"use client";

import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { useSyncExternalStore } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import {
  fieldFits,
  tableMeasureIds,
  type DataType,
  type FieldFormat,
  type TableMeasureValue,
} from "@netrics/domain";

import {
  FormatField,
  formatChoice,
} from "@/components/data/fields/format-field";
import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import { tableValueType } from "@/lib/studio-tables";

import { useUnfinishedRegistry } from "../../context/studio-context";
import type {
  UnfinishedText,
  UnfinishedTexts,
} from "../../session/unfinished-texts";

type MeasureOptions = Extract<DashboardWidget, { type: "measure" }>["options"];

const noItems: readonly UnfinishedText[] = [];
const subscribeNone = () => () => undefined;

/**
 * Who a table value is, for the code typed in its format: its aggregation
 * and field, and which of the equal values it is (two "Rows" counts are
 * the first and the second). Stable through removing another value, Undo
 * and Redo, and the same whatever order its keys are written in.
 */
export type ValueIdentity = { sign: string; nth: number };

function signOf(value: unknown): string {
  const entry = value as { op?: string; fieldId?: string };
  return `${entry.op ?? ""}|${entry.fieldId ?? ""}`;
}

/** The identity of the value at `index` among `values`. */
export function valueIdentity(
  values: readonly unknown[],
  index: number,
): ValueIdentity {
  const sign = signOf(values[index]);
  const nth = values
    .slice(0, index)
    .filter((value) => signOf(value) === sign).length;
  return { sign, nth };
}

/** Where a value with `identity` is among `values`, or -1. */
export function valueIndex(
  values: readonly unknown[],
  identity: ValueIdentity,
): number {
  let seen = 0;
  for (const [index, value] of values.entries()) {
    if (signOf(value) !== identity.sign) continue;
    if (seen === identity.nth) return index;
    seen += 1;
  }
  return -1;
}

/**
 * The registry key of a measure format's partial currency code: by the
 * model's measure id, or for a table value by the value's identity, so the
 * code stays with the value it was typed for whatever position it has.
 */
export function formatTextKey(
  widgetId: string,
  measureId: string,
  identity?: ValueIdentity,
): string {
  return identity === undefined
    ? `field:${widgetId}:format:${measureId}`
    : `field:${widgetId}:format:value:${identity.sign}#${identity.nth}`;
}

/** The id of a measure format's currency box (an issue leads to it). */
export function currencyBoxId(widgetId: string, measureId: string): string {
  return `measure-currency-${widgetId}-${measureId}`;
}

type MeasureShape = {
  type?: string;
  id?: string;
  binding?: { measureIds?: readonly string[]; values?: readonly unknown[] };
  options?: { formats?: Record<string, { kind?: string }> };
};

/**
 * Whether a model-bound measure widget still shows the currency box of
 * `measureId`: it shows that measure and its own format is an amount of
 * money.
 */
export function currencyShown(widget: unknown, measureId: string): boolean {
  const measure = widget as MeasureShape;
  if (measure.type !== "measure") return false;
  return (
    (measure.binding?.measureIds ?? []).includes(measureId) &&
    measure.options?.formats?.[measureId]?.kind === "currency"
  );
}

/**
 * Where a table value's currency box is now: the position of the value
 * with `identity` among the widget's values (`v1`…), while it is there and
 * its format is an amount of money; false while it is not (removed,
 * changed, or its format another kind).
 */
export function valueCurrencyBox(
  widget: unknown,
  identity: ValueIdentity,
): string | false {
  const measure = widget as MeasureShape;
  const values = measure.binding?.values;
  if (measure.type !== "measure" || !values || !measure.id) return false;
  const at = valueIndex(values, identity);
  if (at < 0) return false;
  const id = tableMeasureIds(values)[at]!;
  return measure.options?.formats?.[id]?.kind === "currency"
    ? currencyBoxId(measure.id, id)
    : false;
}

/**
 * The held codes of a table-bound widget's values after the value at
 * `index` was edited (another field or aggregation). Its own code goes
 * with its box when the edited value still takes a currency, under the
 * value's new identity, else it is dropped with its issue; another value
 * whose identity the edit shifted (the second of two equal counts, when
 * the first became a sum) keeps its code too.
 */
export function followEditedValue(
  registry: UnfinishedTexts | null,
  widgetId: string,
  before: readonly unknown[],
  after: readonly unknown[],
  index: number,
  /** The table's fields: whether the edited value is still a number. */
  fields: readonly { id: string; type: DataType }[] | undefined,
): void {
  if (!registry) return;
  const edited = after[index] as TableMeasureValue;
  const type = tableValueType(
    edited.op,
    fields?.find((field) => field.id === edited.fieldId)?.type,
  );
  const takesCurrency = type !== undefined && fieldFits("value", { type });
  const held = before.map((_, at) => {
    const key = formatTextKey(widgetId, "", valueIdentity(before, at));
    return registry.items.find((item) => item.key === key) ?? null;
  });
  held.forEach((entry) => {
    if (entry) registry.clear(entry.key);
  });
  held.forEach((entry, at) => {
    if (!entry || (at === index && !takesCurrency)) return;
    const identity = valueIdentity(after, at);
    registry.set({
      ...entry,
      key: formatTextKey(widgetId, "", identity),
      live: (widget) => valueCurrencyBox(widget, identity),
    });
  });
}

/**
 * A measure widget's own number formats (#959, ADR 0032 §8; spec "Per
 * type", the measure rows; web UI redesign, stage 5, Task 15): per
 * measure it shows, a `FormatField` over the one its measure or column
 * has (the choice "As its measure or column"). Model- and table-bound
 * widgets alike. A partial currency code is the Studio's unfinished
 * text: Save refuses while it is held, its issue leads to the box, and
 * the box shows it again after a reselection.
 */
export function MeasureFormats({
  widgetId,
  slideId,
  options,
  measures,
  values,
  dispatch,
}: {
  widgetId: string;
  slideId: string | null;
  options: MeasureOptions;
  /**
   * The widget's measures, with the type of their results and the format
   * each has before an override. Only numbers are offered a format.
   */
  measures: ReadonlyArray<{
    id: string;
    name: string;
    type?: string;
    format?: FieldFormat;
  }>;
  /** A table-bound widget's values (its measures are `v1`…). */
  values?: readonly unknown[];
  dispatch: (action: StudioAction) => void;
}) {
  const t = useT("data.dashboard"),
    fields = useT("studio.fields.measure"),
    data = useT("data");
  const registry = useUnfinishedRegistry();
  const items = useSyncExternalStore(
    registry?.subscribe ?? subscribeNone,
    () => registry?.items ?? noItems,
    () => noItems,
  );
  // A format is for numbers (review of #1019): a measure whose result is
  // a day, a text or unknown is offered none, unless it has one to remove.
  const numeric = measures.filter(
    (measure) =>
      (measure.type !== undefined &&
        fieldFits("value", { type: measure.type as DataType })) ||
      options.formats?.[measure.id] !== undefined,
  );
  if (!numeric.length) return null;
  const change = (id: string, format: FieldFormat | null) => {
    const { [id]: _previous, ...others } = options.formats ?? {};
    const formats = format ? { ...others, [id]: format } : others;
    const { formats: _formats, ...rest } = options;
    dispatch({
      type: "updateWidget",
      widgetId,
      patch: {
        options: {
          ...rest,
          ...(Object.keys(formats).length ? { formats } : {}),
        },
      },
    });
  };
  return (
    <InspectorSection
      title={fields("formats")}
      description={t("numberFormatsHelp")}
    >
      {numeric.map((measure) => {
        // A table value's code is kept by the value itself.
        const identity = values
          ? valueIdentity(values, tableMeasureIds(values).indexOf(measure.id))
          : undefined;
        const key = formatTextKey(widgetId, measure.id, identity);
        const held = items.find((item) => item.key === key)?.text;
        const boxId = currencyBoxId(widgetId, measure.id);
        return (
          <FormatField
            // A table value's box is its value's: a removed earlier value
            // or an Undo gives the position another box, with its own text.
            key={key}
            label={measure.name}
            value={options.formats?.[measure.id] ?? null}
            noneLabel={
              measure.format
                ? t("inheritedFormat", {
                    format: data(
                      `fieldFormat.kinds.${formatChoice(measure.format) || "number"}`,
                    ),
                  })
                : t("defaultFormat")
            }
            currencyId={boxId}
            groupLabel={measure.name}
            {...(held !== undefined ? { text: held } : {})}
            onChange={(format) => {
              // Another kind has no code: nothing is left unfinished.
              if (format?.kind !== "currency") registry?.clear(key);
              change(measure.id, format);
            }}
            onTextChange={(text, value) => {
              if (!registry) return;
              if (value !== null) registry.clear(key);
              else
                registry.set({
                  key,
                  widgetId,
                  slideId,
                  tab: "style",
                  fieldId: boxId,
                  text,
                  label: fields("currencyOf", { name: measure.name }),
                  live:
                    identity === undefined
                      ? (widget) => currencyShown(widget, measure.id)
                      : (widget) => valueCurrencyBox(widget, identity),
                });
            }}
          />
        );
      })}
    </InspectorSection>
  );
}
