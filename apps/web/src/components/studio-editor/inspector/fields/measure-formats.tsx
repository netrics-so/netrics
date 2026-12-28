"use client";

import { InspectorSection } from "@netrics/ui/components/inspector-section";

import type { DashboardWidget } from "@netrics/contracts";
import {
  fieldFits,
  tableMeasureIds,
  type DataType,
  type FieldFormat,
  type TableMeasureValue,
} from "@netrics/domain";

import { formatChoice } from "@/lib/field-format";
import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import { tableValueType } from "@/lib/studio-tables";

import type { UnfinishedTexts } from "../../session/unfinished-texts";
import { HeldFormatField } from "./held-format-field";

type MeasureOptions = Extract<DashboardWidget, { type: "measure" }>["options"];

/**
 * Who a table value is, for the code typed in its format: the value
 * object itself. The draft keeps it through removing another value, Undo
 * and Redo (its history holds the same objects), and an edit makes a new
 * one for the edited value only; two equal values ("Rows" counted twice)
 * are two objects. So a held code never moves to another value's box.
 */
export type ValueIdentity = string;

const identities = new WeakMap<object, string>();
let lastIdentity = 0;

/**
 * The identity of a table value (the same object, the same identity).
 * Anything that is not an object (no value at that place) has none: "".
 */
export function identityOf(value: unknown): ValueIdentity {
  if (typeof value !== "object" || value === null) return "";
  const key = value;
  let identity = identities.get(key);
  if (identity === undefined) {
    lastIdentity += 1;
    identity = String(lastIdentity);
    identities.set(key, identity);
  }
  return identity;
}

/** Where the value with `identity` is among `values`, or -1. */
export function valueIndex(
  values: readonly unknown[],
  identity: ValueIdentity,
): number {
  return values.findIndex(
    (value) => identities.get(value as object) === identity,
  );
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
    : `field:${widgetId}:format:value:${identity}`;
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
export function currencyShown(
  widget: unknown,
  measureId: string,
  /** Whether the catalog lists the model's measure (the box is drawn then). */
  modelLists?: (modelId: string, measureId: string) => boolean,
): boolean {
  const measure = widget as MeasureShape;
  if (measure.type !== "measure") return false;
  const modelId = (measure.binding as { modelId?: string } | undefined)
    ?.modelId;
  return (
    (measure.binding?.measureIds ?? []).includes(measureId) &&
    measure.options?.formats?.[measureId]?.kind === "currency" &&
    (!modelLists || (modelId !== undefined && modelLists(modelId, measureId)))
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
 * The held code of the value at `index` after that value was edited
 * (another field or aggregation; the edit is a new value object): the
 * box keeps it under the new value's identity and name while the edited
 * value still takes a currency. The old value's entry stays, dormant
 * while that value is not in the draft: an Undo brings the old value
 * back with the code typed for it, a Redo the new one with its own; no
 * other value's code moves. A save ends the history, and with it every
 * dormant entry (`use-studio-save.ts`).
 */
export function followEditedValue(
  registry: UnfinishedTexts | null,
  widgetId: string,
  before: unknown,
  after: unknown,
  /** The table: whether the edited value is still a number, its name. */
  table:
    | {
        name: string;
        fields: readonly { id: string; name: string; type: DataType }[];
      }
    | undefined,
  /** An issue's label for a value named `name` ("Fee: currency code"). */
  labelOf: (name: string) => string,
): void {
  if (!registry) return;
  const from = formatTextKey(widgetId, "", identityOf(before));
  const entry = registry.items.find((item) => item.key === from);
  if (!entry) return;
  const edited = after as TableMeasureValue;
  const field = table?.fields.find((entry) => entry.id === edited.fieldId);
  const type = tableValueType(edited.op, field?.type);
  if (type === undefined || !fieldFits("value", { type })) return;
  const identity = identityOf(after);
  // A value is named after its field, a row count after its table.
  const name =
    (edited.fieldId !== undefined && field?.name) || (table?.name ?? "");
  registry.set({
    ...entry,
    key: formatTextKey(widgetId, "", identity),
    label: labelOf(name),
    live: (widget) => valueCurrencyBox(widget, identity),
  });
}

/**
 * A measure widget's own number formats (#959, ADR 0032 §8; spec "Per type",
 * the measure rows): per measure it shows, a
 * `FormatField` over the one its measure or column has (the choice "As its
 * measure or column"). Model- and table-bound widgets alike. A partial currency
 * code is the Studio's unfinished text: Save refuses while it is held, its
 * issue leads to the box, and the box shows it again after a reselection.
 */
export function MeasureFormats({
  widgetId,
  slideId,
  options,
  measures,
  values,
  dispatch,
  modelLists,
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
  /**
   * Whether the catalog lists a model's measure now: a model-bound box is
   * drawn only then, and its held code counts only then.
   */
  modelLists?: (modelId: string, measureId: string) => boolean;
}) {
  const t = useT("data.dashboard"),
    fields = useT("studio.fields.measure"),
    data = useT("data");
  // A format is for numbers: a measure whose result is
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
        // A table value's code is kept by the value itself; a measure no
        // value stands for (a list read before the values changed) by
        // its id.
        const at = values ? tableMeasureIds(values).indexOf(measure.id) : -1;
        const identity = values && at >= 0 ? identityOf(values[at]) : undefined;
        const key = formatTextKey(widgetId, measure.id, identity);
        return (
          <HeldFormatField
            // Its position and its value: a value whose identity changes
            // (an edit, a removal, an Undo) gets a box of its own.
            key={`${measure.id}:${key}`}
            heldKey={key}
            at={{
              widgetId,
              slideId,
              tab: "style",
              fieldId: currencyBoxId(widgetId, measure.id),
              label: fields("currencyOf", { name: measure.name }),
              live:
                identity === undefined
                  ? (widget) => currencyShown(widget, measure.id, modelLists)
                  : (widget) => valueCurrencyBox(widget, identity),
            }}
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
            groupLabel={measure.name}
            onValueChange={(format) => change(measure.id, format)}
          />
        );
      })}
    </InspectorSection>
  );
}
