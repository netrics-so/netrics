"use client";
import type { DashboardWidget } from "@netrics/contracts";
import { fieldFits, type DataType, type FieldFormat } from "@netrics/domain";
import { FormatEditor, formatChoice } from "@/components/data/format-editor";
import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";

type MeasureOptions = Extract<DashboardWidget, { type: "measure" }>["options"];

/**
 * A measure widget's own number formats (#959, ADR 0032 §8): per measure it
 * shows, a format over the one its measure or column has (shown as the
 * choice "as its measure or column"). Model- and table-bound widgets alike.
 */
export function MeasureFormatFields({
  widgetId,
  options,
  measures,
  dispatch,
}: {
  widgetId: string;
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
    data = useT("data");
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
    <details className="measure-formats" open={!!options.formats}>
      <summary>{t("numberFormats")}</summary>
      <p className="help">{t("numberFormatsHelp")}</p>
      {numeric.map((measure) => (
        <FormatEditor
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
          onChange={(format) => change(measure.id, format)}
        />
      ))}
    </details>
  );
}
