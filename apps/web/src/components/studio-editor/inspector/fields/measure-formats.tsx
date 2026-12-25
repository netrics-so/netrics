"use client";

import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { useSyncExternalStore } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import { fieldFits, type DataType, type FieldFormat } from "@netrics/domain";

import {
  FormatField,
  formatChoice,
} from "@/components/data/fields/format-field";
import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";

import { useUnfinishedRegistry } from "../../context/studio-context";
import type { UnfinishedText } from "../../session/unfinished-texts";

type MeasureOptions = Extract<DashboardWidget, { type: "measure" }>["options"];

const noItems: readonly UnfinishedText[] = [];
const subscribeNone = () => () => undefined;

/** The registry key of a measure format's partial currency code. */
export function formatTextKey(widgetId: string, measureId: string): string {
  return `field:${widgetId}:format:${measureId}`;
}

/** The id of a measure format's currency box (an issue leads to it). */
export function currencyBoxId(widgetId: string, measureId: string): string {
  return `measure-currency-${widgetId}-${measureId}`;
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
        const key = formatTextKey(widgetId, measure.id);
        const held = items.find((item) => item.key === key)?.text;
        const boxId = currencyBoxId(widgetId, measure.id);
        return (
          <FormatField
            key={measure.id}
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
                });
            }}
          />
        );
      })}
    </InspectorSection>
  );
}
